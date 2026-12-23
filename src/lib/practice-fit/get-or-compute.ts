/**
 * Cache-aware Practice Fit getter (Phase 5D v0).
 *
 * Reads `practice_fit_scores`. If the row is missing, has a stale
 * `input_hash`, or is older than 7 days, we recompute via the
 * structured-feature engine and upsert (service-role).
 *
 * Two surfaces:
 *   • getPracticeFit(candidateId, jobId) — single pair
 *   • getPracticeFitForJob(jobId, candidateIds[]) — bulk for kanban
 *
 * RLS handles read access; the compute path uses the service-role
 * client for writes since users never INSERT directly.
 *
 * Consent: this function does NOT short-circuit on
 * `candidates.practice_fit_consent`. The candidate sees their own
 * score regardless (it's their own data); the employer-side display
 * is gated by RLS — if consent is 'off', the SELECT returns 0 rows.
 * Callers can prefilter by consent if they want to skip the compute
 * cost entirely on the candidate's behalf, but the engine itself is
 * audience-agnostic.
 */

import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from "@/lib/supabase/server";
import { computePracticeFit, detectAdjustments, hashInputs } from "./compute";
import { scoreToBucket } from "./buckets";
import { applyResume, readResume } from "./from-resume";
import {
  parsePlacePoints,
  resolveDesiredLocationPoints,
} from "@/lib/geocoding/place-cache";
import type { FitInputs, FitResult } from "./types";
// Lane 6 (2026-06-12): detectJobPms / detectJobCerts moved VERBATIM to
// ./job-text-signals so the wizard's Matchability meter reads the same
// detection truth as this engine. Single source — edit there.
import { detectJobPms, detectJobCerts } from "./job-text-signals";
// #128 — same single-source rule as job-text-signals: the engine and
// the wizard read percentage-model membership from ONE module.
import { isPercentModel, type CompModel } from "@/lib/comp/model";

const STALE_AFTER_DAYS = 7;
/** Ids per request: keeps the query string well under URL limits. */
const READ_CHUNK = 100;
/** Candidates prepared at once. Only a market we've never mapped costs a call. */
const BUILD_CONCURRENCY = 10;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * One-pair getter. Reads RLS-scoped, recomputes if needed via service
 * role, returns the canonical FitResult shape.
 *
 * Returns `null` when:
 *   • the candidate or job doesn't exist
 *   • a non-recoverable error happens during compute
 *
 * Doesn't throw — callers should treat null as "no fit available."
 */
export async function getPracticeFit(
  candidateId: string,
  jobId: string,
  /**
   * Optional injected client. Defaults to the cookie-bound server client
   * (RLS-scoped to the signed-in candidate). Trusted server contexts that
   * run WITHOUT a session — e.g. the B.2 weekly-digest cron — pass the
   * service-role client so the candidate-private reads (candidates,
   * practice_fit_scores) aren't nulled out by RLS.
   */
  injectedClient?: SupabaseServerClient
): Promise<FitResult | null> {
  if (!candidateId || !jobId) return null;
  const supabase = injectedClient ?? (await createSupabaseServerClient());

  // Read-through cache. RLS scopes which rows the user can see.
  const { data: existing } = await supabase
    .from("practice_fit_scores")
    .select("score, bucket, basis, dimensions, top_factors, input_hash, computed_at")
    .eq("candidate_id", candidateId)
    .eq("job_id", jobId)
    .maybeSingle();

  // Pull inputs for hash comparison — even on a cache hit we need to
  // compare the candidate / job / dso current state against the
  // stored hash.
  const loaded = await loadInputs(supabase, candidateId, jobId);
  if (!loaded) return null;
  // Their choice to keep PracticeFit private holds for every viewer but them.
  // Row security hides the stored score, but this path would recompute it.
  if (loaded.consentOff && !injectedClient) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || user.id !== loaded.ownerId) return null;
  }
  const inputs = loaded.inputs;

  const currentHash = hashInputs(inputs);

  if (existing && isFresh(existing.computed_at as string)) {
    const storedHash = (existing as Record<string, unknown>).input_hash as string;
    if (storedHash === currentHash) {
      return rowToResult(existing as Record<string, unknown>);
    }
  }

  // Cache miss / stale / hash drift — recompute.
  const result = computePracticeFit(inputs);
  if (result === null) {
    // v1.1 — role filter rejected the pair. Delete any stale row so a
    // legacy v0 score doesn't keep showing on a now-filtered pair.
    await deleteScore(candidateId, jobId);
    return null;
  }
  await upsertScore(candidateId, jobId, result);
  return result;
}

/**
 * Cached-narrative read for SSR (2026-07-17 cost-conscious summary).
 * Returns the stored AI match notes for a pair WITHOUT any freshness
 * or hash validation — the client still fires the narrative action on
 * expand, which hash-checks and regenerates only on drift (token-free
 * on a hit). Serving the possibly-slightly-stale cached text instantly
 * is the point: zero latency, zero tokens on the common path.
 *
 * RLS-scoped: returns nulls when the viewer can't see the row.
 */
export async function getCachedPracticeFitNarrative(
  candidateId: string,
  jobId: string
): Promise<{ employer: string | null; candidate: string | null }> {
  const none = { employer: null, candidate: null };
  if (!candidateId || !jobId) return none;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("practice_fit_scores")
    .select("narrative_employer, narrative_candidate")
    .eq("candidate_id", candidateId)
    .eq("job_id", jobId)
    .maybeSingle();
  if (!data) return none;
  return {
    employer: (data.narrative_employer as string | null) ?? null,
    candidate: (data.narrative_candidate as string | null) ?? null,
  };
}

/**
 * Bulk getter — for the kanban / applications list where one job has
 * N candidates. Returns a Map keyed by candidate_id.
 *
 * Read pulls all rows in one query; only stale / missing pairs go
 * through compute + upsert.
 */
export async function getPracticeFitForJob(
  jobId: string,
  candidateIds: string[]
): Promise<Map<string, FitResult>> {
  const out = new Map<string, FitResult>();
  if (!jobId || candidateIds.length === 0) return out;

  const supabase = await createSupabaseServerClient();

  const { data: rows } = await supabase
    .from("practice_fit_scores")
    .select(
      "candidate_id, score, bucket, basis, dimensions, top_factors, input_hash, computed_at"
    )
    .eq("job_id", jobId)
    .in("candidate_id", candidateIds);

  const byCandidate = new Map<string, Record<string, unknown>>();
  for (const r of (rows ?? []) as Array<Record<string, unknown>>) {
    byCandidate.set(r.candidate_id as string, r);
  }

  // Pull job + dso once.
  const jobAndDso = await loadJobAndDso(supabase, jobId);
  if (!jobAndDso) return out;

  const { data: appRows } = await supabase
    .from("applications")
    .select("candidate_id, resume_parse, resume_parse_status, resume_fit")
    .eq("job_id", jobId)
    .in("candidate_id", candidateIds);
  const appByCandidate = new Map(
    ((appRows ?? []) as unknown as (ApplicationResume & { candidate_id: string })[]).map((a) => [
      a.candidate_id,
      a,
    ])
  );

  // Everything below is batched: this runs over a job's applicants AND the
  // talent pool (Smart Picks), so one request per person made the page crawl.
  const candidateRows = await loadCandidateRows(supabase, candidateIds);
  const loadedByCandidate = new Map<string, LoadedCandidate>();
  for (const ids of chunk(candidateIds, BUILD_CONCURRENCY)) {
    await Promise.all(
      ids.map(async (id) => {
        const row = candidateRows.get(id);
        if (!row) return;
        loadedByCandidate.set(
          id,
          await buildCandidateInputs(id, row, appByCandidate.get(id) ?? null)
        );
      })
    );
  }

  const toStore: Array<{ candidateId: string; result: FitResult }> = [];
  const toDelete: string[] = [];
  for (const candidateId of candidateIds) {
    const cached = byCandidate.get(candidateId);
    const loaded = loadedByCandidate.get(candidateId);
    // Only employer surfaces use the bulk getter, so a private score stays private.
    if (!loaded || loaded.consentOff) continue;

    const inputs: FitInputs = {
      candidate: loaded.candidate,
      job: jobAndDso.job,
      dso: jobAndDso.dso,
    };

    if (cached && isFresh(cached.computed_at as string)) {
      if ((cached.input_hash as string) === hashInputs(inputs)) {
        out.set(candidateId, rowToResult(cached));
        continue;
      }
    }

    const result = computePracticeFit(inputs);
    if (result === null) {
      // Role-filtered — make sure no stale row hangs around; skip
      // adding to the result map (caller treats as "no fit").
      toDelete.push(candidateId);
      continue;
    }
    toStore.push({ candidateId, result });
    out.set(candidateId, result);
  }

  await Promise.all([deleteScores(toDelete, jobId), upsertScores(toStore, jobId)]);

  return out;
}

/**
 * Cached-only bulk getter (#91 perf pass, P0-A).
 *
 * Reads `practice_fit_scores` and returns ONLY fresh cached rows — never
 * loads candidate/job inputs, never recomputes, never writes. One query,
 * no matter how many candidates. The recompute variant above does a
 * per-candidate input load even on cache hits (to compare input hashes),
 * which is O(candidates) sequential roundtrips — fine for a job page with
 * one job, catastrophic for the dashboard's cross-job roll-up.
 *
 * Trade-off, accepted for display-only dashboard panels: a row whose
 * inputs drifted since compute is served as-is until it recomputes
 * elsewhere (job page / pipeline view / weekly digest cron / the 7-day
 * staleness window). Candidates with no fresh row are simply absent from
 * the map — callers already treat missing as "no fit available."
 */
export async function getPracticeFitForJobCachedOnly(
  jobId: string,
  candidateIds: string[]
): Promise<Map<string, FitResult>> {
  const out = new Map<string, FitResult>();
  if (!jobId || candidateIds.length === 0) return out;

  const supabase = await createSupabaseServerClient();
  const { data: rows } = await supabase
    .from("practice_fit_scores")
    .select(
      "candidate_id, score, bucket, basis, dimensions, top_factors, input_hash, computed_at"
    )
    .eq("job_id", jobId)
    .in("candidate_id", candidateIds);

  for (const r of (rows ?? []) as Array<Record<string, unknown>>) {
    if (!isFresh(r.computed_at as string)) continue;
    out.set(r.candidate_id as string, rowToResult(r));
  }
  return out;
}

/* ──────────────────────────────────────────────────────────────
 * Input loaders
 * ─────────────────────────────────────────────────────────── */

async function loadInputs(
  supabase: SupabaseServerClient,
  candidateId: string,
  jobId: string
): Promise<{ inputs: FitInputs; consentOff: boolean; ownerId: string | null } | null> {
  // Runs for either side: the office reads the applications table, the
  // candidate reads their own view of it. Whichever isn't theirs is empty.
  const readApplication = (from: "applications" | "my_applications") =>
    supabase
      .from(from)
      .select("resume_parse, resume_parse_status, resume_fit")
      .eq("candidate_id", candidateId)
      .eq("job_id", jobId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
  const [office, own] = await Promise.all([
    readApplication("applications"),
    readApplication("my_applications"),
  ]);
  const application = office.data ?? own.data;
  const [loaded, jobAndDso] = await Promise.all([
    loadCandidateInputs(supabase, candidateId, application as ApplicationResume | null),
    loadJobAndDso(supabase, jobId),
  ]);
  if (!loaded || !jobAndDso) return null;
  return {
    inputs: { candidate: loaded.candidate, job: jobAndDso.job, dso: jobAndDso.dso },
    consentOff: loaded.consentOff,
    ownerId: loaded.ownerId,
  };
}

interface ApplicationResume {
  resume_parse: unknown;
  resume_parse_status: string | null;
  /**
   * True once the applicant has seen the notice that we read their resume for
   * a fit summary and didn't opt out. Null for applications sent before the
   * notice existed, which are never scored from the resume.
   */
  resume_fit: boolean | null;
}

interface LoadedCandidate {
  candidate: FitInputs["candidate"];
  consentOff: boolean;
  ownerId: string | null;
}

const CANDIDATE_INPUT_COLUMNS =
  "id, desired_roles, current_title, desired_specialty, license_states, desired_locations, desired_location_points, pms_systems, skills, schedule_preferences, min_salary, salary_unit, temp_or_perm, dso_size_preference, years_experience, years_experience_dental, work_pace, autonomy_pref, mentorship_pref, patient_facing_energy, practice_feel, ce_growth_importance, work_life_priority, comp_priority, comp_priorities, benefit_priorities, patient_population_pref, seniority_level, org_scale_experience, domain_background, domain_years, mgmt_span, pl_scope, work_mode_pref, travel_tolerance, assessment_completed_at, dsofit_assessment_completed_at, practice_fit_consent, auth_user_id, candidate_certifications(kind)" as const;

async function loadCandidateInputs(
  supabase: SupabaseServerClient,
  candidateId: string,
  application: ApplicationResume | null
): Promise<LoadedCandidate | null> {
  const { data: c } = await supabase
    .from("candidates")
    .select(CANDIDATE_INPUT_COLUMNS)
    .eq("id", candidateId)
    .maybeSingle();
  if (!c) return null;
  return buildCandidateInputs(candidateId, c as unknown as Record<string, unknown>, application);
}

/** Many candidate rows in one request per READ_CHUNK, keyed by id. */
async function loadCandidateRows(
  supabase: SupabaseServerClient,
  candidateIds: string[]
): Promise<Map<string, Record<string, unknown>>> {
  const chunks = await Promise.all(
    chunk(candidateIds, READ_CHUNK).map((ids) =>
      supabase.from("candidates").select(CANDIDATE_INPUT_COLUMNS).in("id", ids)
    )
  );
  const out = new Map<string, Record<string, unknown>>();
  for (const { data, error } of chunks) {
    if (error) console.error("[practice-fit] candidate batch load failed:", error);
    for (const row of (data ?? []) as unknown as Array<Record<string, unknown>>) {
      out.set(row.id as string, row);
    }
  }
  return out;
}

async function buildCandidateInputs(
  candidateId: string,
  r: Record<string, unknown>,
  application: ApplicationResume | null
): Promise<LoadedCandidate> {
  // Phase A.2 — resolve the candidate's desired markets to centroids,
  // reusing stored points and geocoding only new ones. Persist back when
  // the set changed so we geocode each market at most once.
  const desiredLocations = ((r.desired_locations as string[] | null) ?? []) as string[];
  const { points, changed } = await resolveDesiredLocationPoints(
    desiredLocations,
    parsePlacePoints(r.desired_location_points)
  );
  if (changed) {
    const admin = createSupabaseServiceRoleClient();
    const { error } = await admin
      .from("candidates")
      .update({
        // Inline literals (not the PlacePoint interface) so the value is
        // assignable to the jsonb column's Json type.
        desired_location_points: points.map((p) => ({
          label: p.label,
          lat: p.lat,
          lng: p.lng,
        })),
      })
      .eq("id", candidateId);
    if (error) {
      console.error("[practice-fit] desired_location_points persist failed:", error);
    }
  }

  const profile: FitInputs["candidate"] = {
    basis:
      r.assessment_completed_at || r.dsofit_assessment_completed_at ? "assessment" : "profile",
    applied: application !== null,
    resume_factors: [],
    resume_role_title: null,
    desired_roles: ((r.desired_roles as string[] | null) ?? []) as string[],
    current_title: (r.current_title as string | null) ?? null,
    desired_specialty: ((r.desired_specialty as string[] | null) ?? []) as string[],
    license_states: ((r.license_states as string[] | null) ?? []) as string[],
    desired_locations: desiredLocations,
    desired_location_points: points.map((p) => ({ lat: p.lat, lng: p.lng })),
    pms_systems: ((r.pms_systems as string[] | null) ?? []) as string[],
    certifications: (
      (r.candidate_certifications as Array<{ kind: string | null }> | null) ??
      []
    )
      .map((c) => c.kind)
      .filter((k): k is string => Boolean(k)),
    skills: ((r.skills as string[] | null) ?? []) as string[],
    schedule_preferences:
      (r.schedule_preferences as FitInputs["candidate"]["schedule_preferences"]) ??
      {},
    min_salary: (r.min_salary as number | null) ?? null,
    salary_unit:
      (r.salary_unit as FitInputs["candidate"]["salary_unit"]) ?? null,
    temp_or_perm:
      (r.temp_or_perm as FitInputs["candidate"]["temp_or_perm"]) ?? null,
    dso_size_preference:
      (r.dso_size_preference as FitInputs["candidate"]["dso_size_preference"]) ??
      null,
    // Mirror the profile/completeness fallback: PracticeFit must read the
    // same value the candidate sees on their profile, or a candidate with the
    // legacy `years_experience` populated (but `years_experience_dental` null)
    // gets "100% complete, 9 years" on the profile yet an "Add experience"
    // PracticeFit nag — the contradiction Cam hit on Sarah's dashboard.
    years_experience_dental:
      (r.years_experience_dental as number | null) ??
      (r.years_experience as number | null) ??
      null,
    // v3 Phase B.1 — assessment culture signals (null until they take it).
    work_pace: (r.work_pace as string | null) ?? null,
    autonomy_pref: (r.autonomy_pref as string | null) ?? null,
    mentorship_pref: (r.mentorship_pref as string | null) ?? null,
    patient_facing_energy: (r.patient_facing_energy as number | null) ?? null,
    practice_feel: (r.practice_feel as string | null) ?? null,
    ce_growth_importance: (r.ce_growth_importance as number | null) ?? null,
    work_life_priority: (r.work_life_priority as number | null) ?? null,
    comp_priority: (r.comp_priority as string | null) ?? null,
    comp_priorities: ((r.comp_priorities as string[] | null) ?? []) as string[],
    // v3.1 — benefits the candidate prioritized (null until they take v3.1).
    benefit_priorities: ((r.benefit_priorities as string[] | null) ?? []) as string[],
    // v3.1 — patient populations the candidate enjoys (null until v3.1 taken).
    patient_population_pref: ((r.patient_population_pref as string[] | null) ?? []) as string[],
    // #52 DSOFit corporate signals — columns arrive with the DSOFit assessment
    // migration; null until then so the dims stay excluded (no live movement).
    seniority_level: (r.seniority_level as string | null) ?? null,
    org_scale_experience: (r.org_scale_experience as string | null) ?? null,
    domain_background: (r.domain_background as string | null) ?? null,
    domain_years: (r.domain_years as number | null) ?? null,
    mgmt_span: (r.mgmt_span as string | null) ?? null,
    pl_scope: (r.pl_scope as string | null) ?? null,
    work_mode_pref: (r.work_mode_pref as string | null) ?? null,
    travel_tolerance: (r.travel_tolerance as string | null) ?? null,
  };
  const done = (candidate: FitInputs["candidate"]) => ({
    candidate,
    consentOff: r.practice_fit_consent === "off",
    ownerId: (r.auth_user_id as string | null) ?? null,
  });

  // No assessment: let the resume they applied with fill the blanks.
  if (
    profile.basis === "assessment" ||
    !application?.resume_fit ||
    application.resume_parse_status !== "ok"
  ) {
    return done(profile);
  }
  const facts = readResume(application.resume_parse, new Date().toISOString().slice(0, 10));
  if (!facts) return done(profile);
  const merged = applyResume(profile, facts);
  if (merged.desired_locations.length > 0 && profile.desired_locations.length === 0) {
    const { points: home } = await resolveDesiredLocationPoints(merged.desired_locations, []);
    if (home.length > 0) {
      merged.desired_location_points = home.map((p) => ({ lat: p.lat, lng: p.lng }));
    } else {
      // Couldn't place their town on a map. Matching the name alone would
      // read "Round Rock" as far from "Georgetown", so leave distance out.
      merged.desired_locations = [];
      if (merged.license_states.length === 0) {
        merged.resume_factors = merged.resume_factors.filter((k) => k !== "location");
      }
    }
  }
  return done(merged);
}

/* ──────────────────────────────────────────────────────────────
 * #52 DSOFit — map the corporate wizard's stored columns into the engine's
 * job-signal vocab. Null when the source value is absent / unrecognized (the
 * dim is then excluded — never a guess). Only meaningful for corporate-track
 * jobs; the track applicability gate excludes these dims on clinical/admin.
 * ─────────────────────────────────────────────────────────── */
function mapSeniorityTarget(a: string | null): string | null {
  switch (a) {
    case "ic": return "ic";
    case "manager": return "manager";
    case "senior_manager": return "manager";
    case "director": return "director";
    case "vp": return "vp";
    case "svp": return "vp";
    case "c_suite": return "c_suite";
    default: return null;
  }
}
function mapWorkMode(w: string | null): string | null {
  switch (w) {
    case "onsite": return "onsite";
    case "remote": return "remote";
    case "hybrid": return "hybrid";
    case "blended": return "hybrid";
    default: return null;
  }
}
function mapTravel(t: string | null): string | null {
  switch (t) {
    case "none":
    case "under_10": return "none";
    case "10_to_25":
    case "25_to_50": return "occasional";
    case "50_plus": return "frequent";
    default: return null;
  }
}
function mapDomainPreference(i: string | null): string | null {
  switch (i) {
    case "dso_required": return "dental_preferred";
    case "healthcare_adjacent": return "healthcare_ok";
    case "agnostic": return "agnostic";
    default: return null;
  }
}
function mapLeadershipRequired(
  direct: string | null,
  indirect: string | null,
  authority: string | null
): string | null {
  if (indirect === "50_plus" || authority === "c_suite" || authority === "svp") return "multi_site";
  if (direct === "10_plus" || indirect === "10_49" || authority === "vp") return "dept";
  if (direct === "1_3" || direct === "4_9" || indirect === "1_9") return "team";
  if (
    direct === "zero" &&
    (indirect === "zero" || indirect == null) &&
    (authority === "ic" || authority === "manager" || authority == null)
  )
    return "none";
  return null;
}
function mapOrgScaleNeed(locationCount: number): string | null {
  if (locationCount <= 1) return null; // single-practice → multi-site not meaningful
  if (locationCount <= 9) return "small";
  if (locationCount <= 49) return "mid";
  if (locationCount <= 99) return "large";
  return "enterprise";
}

async function loadJobAndDso(
  supabase: SupabaseServerClient,
  jobId: string
): Promise<{ job: FitInputs["job"]; dso: FitInputs["dso"] } | null> {
  const { data: j } = await supabase
    .from("jobs")
    .select(
      `id, dso_id, role_category, corporate_function, employment_type, title, requirements, description,
       required_license_types, required_certifications,
       authority_level, work_mode, travel_expectation, direct_reports_band, indirect_reports_band,
       industry_experience, domain_preference,
       compensation_min, compensation_max, compensation_period,
       compensation_type, comp_model, est_annual_min, est_annual_max,
       benefits,
       specialty, min_years_experience,
       schedule_days, schedule_evenings, schedule_weekends,
       job_locations(location:dso_locations(city, state, latitude, longitude)),
       job_skills(skill)`
    )
    .eq("id", jobId)
    .maybeSingle();
  if (!j) return null;
  const r = j as Record<string, unknown>;
  const dsoId = r.dso_id as string;

  const locationsJoin = (r.job_locations ?? []) as Array<{
    location: {
      city: string | null;
      state: string | null;
      latitude: number | null;
      longitude: number | null;
    } | null;
  }>;
  const locations = locationsJoin
    .map((row) => row.location)
    .filter((l): l is NonNullable<typeof l> => l !== null);

  const skillsJoin = (r.job_skills ?? []) as Array<{ skill: string | null }>;
  const skills = skillsJoin
    .map((s) => s.skill)
    .filter((s): s is string => Boolean(s));

  // DSO location count for the size dimension.
  const { count: locationCount } = await supabase
    .from("dso_locations")
    .select("id", { count: "exact", head: true })
    .eq("dso_id", dsoId);

  // v3 Phase B.1 — the practice-profile culture mirror.
  const { data: dsoRow } = await supabase
    .from("dsos")
    .select(
      "practice_pace, autonomy_level, mentorship_offered, practice_feel, ce_support, work_life_balance, patient_populations"
    )
    .eq("id", dsoId)
    .maybeSingle();
  const d = (dsoRow ?? {}) as Record<string, unknown>;

  return {
    job: {
      role_category: (r.role_category as string) ?? "other",
      corporate_function: (r.corporate_function as string | null) ?? null,
      employment_type: (r.employment_type as string) ?? "full_time",
      // #128 — ENGINE RULE (memo §6): percentage comp models score the
      // comp dim off est_annual_min/max ONLY — the engine never scores
      // a percentage. Mapped through the EXISTING min/max path so no
      // scoring logic changes (and no MODEL_VERSION bump: legacy jobs'
      // inputs are byte-identical; structured jobs are new inputs).
      // Percentage model WITHOUT an est. range = "doe" → dim excluded,
      // exactly like a discussed-at-offer posting. The deal structure
      // itself (rates, bases, policies) is display-only by design.
      ...(isPercentModel(r.comp_model as CompModel | null)
        ? {
            compensation_type: (r.est_annual_min != null ||
            r.est_annual_max != null
              ? "range"
              : "doe") as FitInputs["job"]["compensation_type"],
            compensation_min: (r.est_annual_min as number | null) ?? null,
            compensation_max: (r.est_annual_max as number | null) ?? null,
            compensation_period:
              "yearly" as FitInputs["job"]["compensation_period"],
          }
        : {
            compensation_type:
              (r.compensation_type as FitInputs["job"]["compensation_type"]) ??
              "range",
            compensation_min: (r.compensation_min as number | null) ?? null,
            compensation_max: (r.compensation_max as number | null) ?? null,
            compensation_period:
              (r.compensation_period as FitInputs["job"]["compensation_period"]) ??
              null,
          }),
      locations,
      skills,
      // Phase A.3 — PMS need detected from the posting text.
      pms_required: detectJobPms(
        r.title as string | null,
        r.requirements as string | null,
        r.description as string | null
      ),
      // Punch #3 (2026-07-10) — structured requirements win over text
      // detection when the posting sets them. certs_required is a hashed
      // input, so jobs that adopt the structured field self-invalidate
      // their cached scores; legacy jobs keep byte-identical inputs (no
      // MODEL_VERSION bump needed — same posture as #128 comp mapping).
      certs_required:
        ((r.required_certifications as string[] | null) ?? []).length > 0
          ? (r.required_certifications as string[])
          : detectJobCerts(
              r.title as string | null,
              r.requirements as string | null,
              r.description as string | null
            ),
      specialty: ((r.specialty as string[] | null) ?? []) as string[],
      // v3.1 — benefits the posting lists (feeds the benefits dim).
      benefits: ((r.benefits as string[] | null) ?? []) as string[],
      min_years_experience:
        (r.min_years_experience as number | null) ?? null,
      schedule_days: ((r.schedule_days as string[] | null) ?? []) as string[],
      schedule_evenings: Boolean(r.schedule_evenings),
      schedule_weekends: Boolean(r.schedule_weekends),
      // #52 DSOFit — corporate role targets, MAPPED from the corporate wizard's
      // existing columns into the engine's signal vocab. (Only score for
      // corporate-track jobs; the track applicability gate excludes them on
      // clinical/admin regardless, so unconditional mapping is safe.)
      seniority_target: mapSeniorityTarget(r.authority_level as string | null),
      org_scale_need: mapOrgScaleNeed(locationCount ?? 0),
      // Prefer an explicit per-job override; else derive from industry_experience.
      domain_preference:
        ((r.domain_preference as string | null) ?? null) ||
        mapDomainPreference(r.industry_experience as string | null),
      leadership_required: mapLeadershipRequired(
        r.direct_reports_band as string | null,
        r.indirect_reports_band as string | null,
        r.authority_level as string | null
      ),
      work_mode: mapWorkMode(r.work_mode as string | null),
      travel_required: mapTravel(r.travel_expectation as string | null),
    },
    dso: {
      location_count: locationCount ?? 0,
      // v3 Phase B.1 — practice-profile culture signals (null until filled).
      practice_pace: (d.practice_pace as string | null) ?? null,
      autonomy_level: (d.autonomy_level as string | null) ?? null,
      mentorship_offered: (d.mentorship_offered as string | null) ?? null,
      practice_feel: (d.practice_feel as string | null) ?? null,
      ce_support: (d.ce_support as number | null) ?? null,
      work_life_balance: (d.work_life_balance as number | null) ?? null,
      // v3.1 — populations the practice serves (empty until profile filled).
      patient_populations: ((d.patient_populations as string[] | null) ?? []) as string[],
    },
  };
}

/* ──────────────────────────────────────────────────────────────
 * Cache write
 * ─────────────────────────────────────────────────────────── */

async function upsertScore(
  candidateId: string,
  jobId: string,
  result: FitResult
): Promise<void> {
  await upsertScores([{ candidateId, result }], jobId);
}

async function upsertScores(
  scores: Array<{ candidateId: string; result: FitResult }>,
  jobId: string
): Promise<void> {
  if (scores.length === 0) return;
  const admin = createSupabaseServiceRoleClient();
  const computedAt = new Date().toISOString();
  const { error } = await admin.from("practice_fit_scores").upsert(
    scores.map(({ candidateId, result }) => ({
      candidate_id: candidateId,
      job_id: jobId,
      score: result.score,
      bucket: result.bucket,
      basis: result.basis,
      dimensions: result.dimensions,
      top_factors: result.top_factors,
      input_hash: result.input_hash,
      computed_at: computedAt,
    })),
    { onConflict: "candidate_id,job_id" }
  );
  if (error) {
    console.error("[practice-fit] upsert failed:", error);
  }
}

/**
 * v1.1 — delete a stale score row when the role filter newly rejects
 * a pair that previously had a v0 score. Idempotent (no-op if the row
 * doesn't exist), so safe to call on every filtered compute.
 */
async function deleteScore(
  candidateId: string,
  jobId: string
): Promise<void> {
  await deleteScores([candidateId], jobId);
}

async function deleteScores(candidateIds: string[], jobId: string): Promise<void> {
  if (candidateIds.length === 0) return;
  const admin = createSupabaseServiceRoleClient();
  const results = await Promise.all(
    chunk(candidateIds, READ_CHUNK).map((ids) =>
      admin
        .from("practice_fit_scores")
        .delete()
        .eq("job_id", jobId)
        .in("candidate_id", ids)
    )
  );
  for (const { error } of results) {
    if (error) console.error("[practice-fit] delete failed:", error);
  }
}

/* ──────────────────────────────────────────────────────────────
 * Helpers
 * ─────────────────────────────────────────────────────────── */

function isFresh(computedAtIso: string): boolean {
  const computed = new Date(computedAtIso).getTime();
  const ageMs = Date.now() - computed;
  return ageMs < STALE_AFTER_DAYS * 24 * 60 * 60 * 1000;
}

function rowToResult(row: Record<string, unknown>): FitResult {
  const dims = row.dimensions as FitResult["dimensions"];
  // Derive coverage from the stored dimensions rather than persisting
  // it as a separate column. The dims JSON already carries the per-
  // dim weight + scored flag we need.
  let scored_weight = 0;
  let total_weight = 0;
  let scored_count = 0;
  let total_count = 0;
  for (const d of Object.values(dims)) {
    // Skip dims that don't apply to this job's track (clinical dims on a
    // corporate req, etc.) so the cache-read denominator matches the
    // fresh-compute one. `applicable === false` only on rows stored after
    // the v7 stamp; older rows lack the flag and count as applicable
    // (back-compat) until they recompute under the new MODEL_VERSION.
    if (d.applicable === false) continue;
    total_weight += d.weight;
    total_count += 1;
    if (d.scored) {
      scored_weight += d.weight;
      scored_count += 1;
    }
  }
  return {
    score: row.score as number,
    bucket: scoreToBucket(row.score as number),
    // #49/DSOFit — derive the product from the stored dims (the corporate
    // function-fit scorer labels role_fit "Function"; clinical/admin use
    // "Role"), matching how coverage is derived rather than persisted.
    product:
      dims.role_fit?.label === "Function" ? "dsofit" : "practicefit",
    dimensions: dims,
    // Stored score is already capped/boosted — re-derive the reasons only
    // (don't re-apply, or we'd double-cap/boost).
    adjustments: detectAdjustments(dims, (row.basis as FitResult["basis"]) ?? null),
    top_factors: row.top_factors as FitResult["top_factors"],
    coverage: { scored_weight, total_weight, scored_count, total_count },
    input_hash: row.input_hash as string,
    basis: (row.basis as FitResult["basis"]) ?? null,
  };
}
