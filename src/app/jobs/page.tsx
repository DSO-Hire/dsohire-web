/**
 * /jobs: the public job board.
 *
 * The server does the searching (search_jobs_public) and masks every row into
 * a BoardJob before it leaves; the client components apply filters instantly
 * and show the chosen role beside the list. The URL is the whole state, so
 * any filtered view can be shared, saved as an alert, or reached with Back.
 *
 *   board-controls.tsx  filters, tabs, sort, list/map
 *   board-list.tsx      the list and its live preview
 *   lib/jobs/board-*    URL building, pay wording, masking (unit tested)
 */

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Eyebrow } from "@/components/brand/eyebrow";
import { SiteShell } from "@/components/marketing/site-shell";
import { LeadHandoff } from "@/components/marketing/lead-handoff";
import { Button } from "@/components/ui/button";
import { JobsMap, type JobsMapLocation } from "@/components/jobs-map";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeStateInput } from "@/lib/us-states";
import { CORPORATE_FUNCTIONS } from "@/lib/corporate/functions";
import { geocodeCityState } from "@/lib/geocoding/mapbox";
import { htmlToPlainText } from "@/lib/html/sanitize-tiptap";
import {
  MIN_COMP_OPTIONS,
  parseMinComp,
  effectiveAnnualMax,
  type SavedSearchFilters,
} from "@/lib/jobs/saved-search-filters";
import {
  clearedFilters,
  DEFAULT_WITHIN,
  hasActiveFilters,
  jobsHref,
  type BoardFilters,
} from "@/lib/jobs/board-filters";
import {
  annualPayForSort,
  boardEmployer,
  boardPay,
  boardPlace,
  postedLabel,
  publicPracticeName,
  summarize,
  type BoardJob,
  type EmployerLocation,
} from "@/lib/jobs/board-view";
import { SaveSearchButton } from "./save-search-button";
import { BoardFilterBar, BoardProvider, BoardResults, BoardToolbar } from "./board-controls";
import { BoardList } from "./board-list";
import type { Metadata } from "next";

/** E7.4 — Allowed radius values for the Near-me filter. Anything else
 *  in the URL (?within=foo or ?within=999) gets dropped to null. */
const WITHIN_MILES_OPTIONS = [10, 25, 50, 100] as const;
type WithinMilesOption = (typeof WITHIN_MILES_OPTIONS)[number];

/** Parse a "City, ST" string into its parts. Returns null if the comma form
 *  isn't present or either side is empty. Strict on purpose — we don't want
 *  to pass a single token to Mapbox and get a fuzzy match back. */
function parseNearInput(
  raw: string | undefined | null
): { city: string; state: string } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const commaIdx = trimmed.indexOf(",");
  if (commaIdx === -1) return null;
  const city = trimmed.slice(0, commaIdx).trim();
  const state = trimmed.slice(commaIdx + 1).trim();
  if (!city || !state) return null;
  return { city, state };
}

export const metadata: Metadata = {
  alternates: { canonical: "/jobs" },
  title: "Browse Dental Jobs",
  description:
    "Browse jobs at multi-location dental groups (DSOs). Hygienist, associate dentist, office manager, and specialist roles posted directly on DSO Hire.",
};

// #77 (2026-06-12) — expanded practice-level roles in the public
// browser's labels + filter.
const ROLE_LABELS: Record<string, string> = {
  dentist: "Dentist",
  specialist: "Specialist Dentist",
  dental_hygienist: "Hygienist",
  dental_therapist: "Dental Therapist",
  dental_assistant: "Dental Assistant",
  sterilization_tech: "Sterilization Tech",
  lab_tech: "Dental Lab Tech",
  front_office: "Front Desk",
  treatment_coordinator: "Treatment Coordinator",
  financial_coordinator: "Financial / Insurance Coordinator",
  scheduling_coordinator: "Scheduling Coordinator",
  office_manager: "Office Manager",
  practice_administrator: "Practice Administrator",
  regional_manager: "Regional Manager",
  other: "Other",
};

// Display order for the /jobs Role filter dropdown — most-common roles first,
// "Other" intentionally omitted (DSOs posting "other" doesn't map to a useful
// candidate filter; those jobs still surface via keyword search).
// regional_manager kept while existing practice-side RM postings live;
// new RM roles post through the corporate wizard (Cam, 2026-06-12).
const ROLE_FILTER_ORDER: ReadonlyArray<keyof typeof ROLE_LABELS> = [
  "dentist",
  "specialist",
  "dental_hygienist",
  "dental_assistant",
  "dental_therapist",
  "front_office",
  "treatment_coordinator",
  "financial_coordinator",
  "scheduling_coordinator",
  "office_manager",
  "practice_administrator",
  "sterilization_tech",
  "lab_tech",
  "regional_manager",
];

const EMP_LABELS: Record<string, string> = {
  full_time: "Full time",
  part_time: "Part time",
  contract: "Temporary",
  prn: "PRN",
  locum: "Locum",
};

// Sort options for the public /jobs board. RPC returns by relevance/recency
// already, but candidates skim differently — give them control.
const JOBS_SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "fit", label: "Best fit" },
  { value: "oldest", label: "Oldest" },
  { value: "pay", label: "Highest pay" },
  { value: "title", label: "Title, A to Z" },
] as const;
type JobsSortKey = (typeof JOBS_SORT_OPTIONS)[number]["value"];

interface PageProps {
  searchParams: Promise<{
    q?: string;
    /** Multi-state: a repeated ?state= param arrives as string[]; a single
     *  selection arrives as string. Normalized to a code list below. */
    state?: string | string[];
    employment?: string;
    category?: string;
    view?: string;
    sort?: string;
    /** C1.10 — "Posted within": 24h | 7d | 14d | 30d. Anything else is ignored. */
    posted?: string;
    /** 5G.b — "practice" (location + regional) or "corporate". Defaults to "practice". */
    surface?: string;
    /** 5G.c follow-up — function slug filter, only honored on the Corporate tab. */
    function?: string;
    /** E7.4 — "Near": free-text "City, ST" input. Geocoded server-side. */
    near?: string;
    /** E7.4 — "Within": radius in miles. Must be one of WITHIN_MILES_OPTIONS. */
    within?: string;
    /** Comp filter — min annual pay, whitelisted "100k".."200k" values. */
    comp?: string;
    /** Save-search post-auth return flag: "1" auto-saves the current search. */
    save?: string;
    /** Phase D Day 2 — preview flag for the deck.gl heatmap overlay.
     *  Hidden behind ?heatmap=1 so production users keep the pin-only
     *  map until Day 4 wires this into the style picker. */
    heatmap?: string;
  }>;
}

/** Practice (location + regional) vs corporate roles, with the empty copy for each. */
type JobsSurface = BoardFilters["surface"];
const SURFACES: Record<
  JobsSurface,
  { label: string; scopes: readonly string[]; emptyHeading: string; emptyBody: string }
> = {
  practice: {
    label: "Practice roles",
    scopes: ["location", "regional"],
    emptyHeading: "No practice roles match yet.",
    emptyBody: "Try a wider area, another role, or a longer posting window.",
  },
  corporate: {
    label: "Corporate roles",
    scopes: ["corporate"],
    emptyHeading: "No corporate roles open right now.",
    emptyBody:
      "Leadership and support-center openings post here. Practice roles are on the other tab.",
  },
};

/** Map URL chip values to integer days for the RPC's posted_within_days arg. */
const POSTED_FILTER_OPTIONS = [
  { value: "24h", label: "Last 24h", days: 1 },
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "14d", label: "Last 14 days", days: 14 },
  { value: "30d", label: "Last 30 days", days: 30 },
] as const;
type PostedFilterValue = (typeof POSTED_FILTER_OPTIONS)[number]["value"];

export default async function PublicJobsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const supabase = await createSupabaseServerClient();

  // Multi-state filter: the URL may carry a repeated ?state= (string[]) or a
  // single ?state= (string). Normalize to a deduped list of canonical codes.
  const selectedStates = Array.from(
    new Set(
      (Array.isArray(sp.state) ? sp.state : sp.state ? [sp.state] : [])
        .map((s) => normalizeStateInput(s))
        .filter((s): s is string => Boolean(s))
    )
  );
  const sortKey: JobsSortKey =
    (JOBS_SORT_OPTIONS.find((o) => o.value === sp.sort)?.value as
      | JobsSortKey
      | undefined) ?? "newest";

  // C1.10 — resolve the posted-within chip into the integer days the
  // RPC accepts. Anything unrecognized falls through to null (no filter).
  const postedFilterValue: PostedFilterValue | null =
    (POSTED_FILTER_OPTIONS.find((o) => o.value === sp.posted)?.value as
      | PostedFilterValue
      | undefined) ?? null;
  const postedWithinDays =
    POSTED_FILTER_OPTIONS.find((o) => o.value === postedFilterValue)?.days ??
    null;

  // E7.4 — radius filter. Parse "City, ST" + within-miles, geocode to lat/lng.
  // Geocode is async + cached at the edge (24h revalidate) so re-renders for
  // the same locality are cheap. If parsing or geocoding fails, the filter is
  // silently a no-op (we don't surface an error to the candidate — the page
  // just renders un-radius-filtered jobs, which is the right fallback).
  const nearParsed = parseNearInput(sp.near);
  const withinMilesParsed: WithinMilesOption | null = (() => {
    const n = Number(sp.within);
    return (WITHIN_MILES_OPTIONS as readonly number[]).includes(n)
      ? (n as WithinMilesOption)
      : null;
  })();
  const radiusActive = nearParsed !== null && withinMilesParsed !== null;
  const nearGeo = radiusActive
    ? await geocodeCityState(nearParsed!.city, nearParsed!.state)
    : null;

  // Comp filter — whitelisted thresholds only; anything else in the URL is
  // treated as "Any" (no filter).
  const minCompAmount = parseMinComp(sp.comp);
  const minCompValue =
    minCompAmount !== null
      ? MIN_COMP_OPTIONS.find((o) => o.amount === minCompAmount)!.value
      : null;

  // RPC args. Radius args are only spread in when an active geocoded
  // radius filter is in play — keeps the named-args call backward-compatible
  // with the pre-E7.4 RPC signature so a deploy ahead of the migration
  // doesn't hide every job on /jobs (PostgREST rejects unknown named args
  // outright, so always-including the new params would break the entire
  // page until the DB schema catches up).
  const rpcArgs: Record<string, unknown> = {
    query_text: sp.q || null,
    states_filter: selectedStates.length ? selectedStates : null,
    employment_filter: sp.employment || null,
    category_filter: sp.category || null,
    posted_within_days: postedWithinDays,
  };
  if (nearGeo && withinMilesParsed !== null) {
    rpcArgs.near_lat = nearGeo.lat;
    rpcArgs.near_lng = nearGeo.lng;
    rpcArgs.within_miles = withinMilesParsed;
  }
  // Same deploy-ahead-of-migration guard as the radius args: only include
  // min_comp when the filter is active.
  if (minCompAmount !== null) {
    rpcArgs.min_comp = minCompAmount;
  }
  // When the comp filter is active, a parallel no-comp call feeds the
  // "N roles hidden — no published pay range" note: jobs with no
  // est_annual_max can't match a pay floor, and they shouldn't vanish
  // without a trace.
  const [{ data: rawJobs }, noCompResult] = await Promise.all([
    supabase.rpc(
      "search_jobs_public",
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rpcArgs as any
    ),
    minCompAmount !== null
      ? supabase.rpc(
          "search_jobs_public",
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          { ...rpcArgs, min_comp: null } as any
        )
      : Promise.resolve(null),
  ]);

  // Apply candidate-side sort. RPC returns a relevance-blended order; for
  // anything other than the default we re-sort the slice in memory. Always
  // bound first so the comparator runs over a small set. Cap raised from
  // 60 to 150 on 2026-05-19 after a single 48-job seed wave (Bridgeway
  // national) buried older Prairie Village jobs at ranks 73-82. 150 is
  // safe for current scale (Supabase + Vercel costs essentially flat at
  // this size); proper pagination is the right move once we hit hundreds
  // of paying DSOs producing real volume.
  const allJobs = sortJobsList(
    ((rawJobs ?? []) as JobRow[]).slice(0, 150),
    sortKey
  );

  // 5G.b — split into Practice (scope ∈ location, regional) vs Corporate
  // (scope = corporate) buckets. Surface counts always reflect the
  // CURRENT filter state so a candidate widening filters sees the count
  // bump on both tabs.
  const activeSurface: JobsSurface =
    sp.surface === "corporate" ? "corporate" : "practice";
  const surface = SURFACES[activeSurface];
  const practiceScopes = new Set<string>(SURFACES.practice.scopes);
  const corporateScopes = new Set<string>(SURFACES.corporate.scopes);
  const practiceJobs = allJobs.filter((j) =>
    practiceScopes.has((j.scope as string) ?? "location")
  );
  const corporateJobs = allJobs.filter((j) =>
    corporateScopes.has((j.scope as string) ?? "location")
  );

  // 5G.c follow-up — function filter only honored on the Corporate tab.
  // Bogus slugs fall through to null (no filter applied).
  const activeFunctionSlug =
    activeSurface === "corporate" && sp.function && CORPORATE_FUNCTIONS.find((f) => f.slug === sp.function)
      ? (sp.function as string)
      : null;
  const filteredCorporateJobs = activeFunctionSlug
    ? corporateJobs.filter(
        (j) => (j.corporate_function as string | null) === activeFunctionSlug
      )
    : corporateJobs;

  const jobs =
    activeSurface === "corporate" ? filteredCorporateJobs : practiceJobs;

  // Comp filter honesty note: count roles on the ACTIVE surface that the
  // pay floor hid solely because they carry NO comp signal at all — no
  // est_annual atoms AND no visible published range to annualize
  // (effectiveAnnualMax mirrors the SQL predicate). Roles whose effective
  // comp is below the floor are legitimately filtered and aren't counted.
  let hiddenNoCompCount = 0;
  if (minCompAmount !== null && noCompResult?.data) {
    const scopes =
      activeSurface === "corporate" ? corporateScopes : practiceScopes;
    hiddenNoCompCount = (noCompResult.data as JobRow[]).filter((j) => {
      if (effectiveAnnualMax(j) !== null) return false;
      if (!scopes.has((j.scope as string) ?? "location")) return false;
      if (
        activeSurface === "corporate" &&
        activeFunctionSlug &&
        (j.corporate_function as string | null) !== activeFunctionSlug
      )
        return false;
      return true;
    }).length;
  }
  const practiceCount = practiceJobs.length;
  // Corporate tab count chip in the surface tabs reflects the UNFILTERED
  // corporate pool so the function-filter doesn't make the tab look
  // empty when the user just hasn't picked a function yet.
  const corporateCount = corporateJobs.length;

  // Map view is Practice-only — corporate jobs may have 0 anchor
  // locations and the map is meaningless without coords. Force list view
  // when on the Corporate tab even if ?view=map is in the URL.
  const allowMap = activeSurface === "practice";

  // Pull DSO names + locations for the cards in one batch
  const dsoIds = Array.from(new Set(jobs.map((j) => j.dso_id)));
  const jobIds = jobs.map((j) => j.id);

  const [{ data: dsos }, { data: jobLocationRows }] = await Promise.all([
    dsoIds.length > 0
      ? supabase.from("dsos").select("id, name, slug").in("id", dsoIds)
      : Promise.resolve({ data: [] }),
    jobIds.length > 0
      ? supabase
          .from("job_locations")
          .select(
            "job_id, location:dso_locations(id, name, city, state, latitude, longitude, public_dso_affiliation, anonymize_name)"
          )
          .in("job_id", jobIds)
      : Promise.resolve({ data: [] }),
  ]);

  const dsoMap = new Map(
    ((dsos ?? []) as Array<{ id: string; name: string; slug: string }>).map(
      (d) => [d.id, d]
    )
  );

  // Build the per-job location list (used by the list-view cards)
  const locationMap = new Map<
    string,
    Array<{ city: string | null; state: string | null }>
  >();
  // And the deduped locations list (used by the map view)
  const dedupedLocations = new Map<string, JobsMapLocation>();

  // For affiliation display: track each job's set of linked locations
  // along with their public_dso_affiliation flags. Used below to
  // compute the displayed employer name per job (most-private inherits
  // per Q3 + practice-name fallback for single-location private jobs).
  const jobAffiliationLocations = new Map<string, EmployerLocation[]>();

  for (const row of (jobLocationRows ?? []) as unknown as Array<{
    job_id: string;
    location: {
      id: string;
      name: string;
      city: string | null;
      state: string | null;
      latitude: number | null;
      longitude: number | null;
      public_dso_affiliation: boolean;
      anonymize_name: boolean | null;
    } | null;
  }>) {
    if (!row.location) continue;

    // Affiliation lookup: every linked location, regardless of geocoded
    // status (used for the most-private-inherits check).
    const affList = jobAffiliationLocations.get(row.job_id) ?? [];
    affList.push({
      name: row.location.name,
      city: row.location.city,
      isPublic: row.location.public_dso_affiliation,
      anonymize: row.location.anonymize_name === true,
    });
    jobAffiliationLocations.set(row.job_id, affList);

    // List-view: just city/state
    const cityList = locationMap.get(row.job_id) ?? [];
    cityList.push({ city: row.location.city, state: row.location.state });
    locationMap.set(row.job_id, cityList);

    // Map-view: only locations with geocoded coords
    if (row.location.latitude !== null && row.location.longitude !== null) {
      const job = jobs.find((j) => j.id === row.job_id);
      if (!job) continue;
      const dso = dsoMap.get(job.dso_id);
      const existing = dedupedLocations.get(row.location.id);
      if (existing) {
        existing.jobs.push({
          id: job.id,
          title: job.title,
          employment_type: job.employment_type,
          role_category: job.role_category,
          dso_id: job.dso_id,
          dso_name: dso?.name ?? "DSO",
        });
      } else {
        dedupedLocations.set(row.location.id, {
          id: row.location.id,
          name: publicPracticeName({
            name: row.location.name,
            city: row.location.city,
            anonymize: row.location.anonymize_name === true,
          }),
          city: row.location.city,
          state: row.location.state,
          latitude: row.location.latitude,
          longitude: row.location.longitude,
          jobs: [
            {
              id: job.id,
              title: job.title,
              employment_type: job.employment_type,
              role_category: job.role_category,
              dso_id: job.dso_id,
              dso_name: dso?.name ?? "DSO",
            },
          ],
        });
      }
    }
  }

  const mapLocations = Array.from(dedupedLocations.values());
  // 5G.b — map view forced off when on the Corporate tab.
  const showMap = sp.view === "map" && allowMap;
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? null;

  // Who each job says it is from, masked by the affiliation rules.
  const employerByJob = new Map(
    jobs.map((job) => [
      job.id,
      boardEmployer(dsoMap.get(job.dso_id)?.name ?? "Dental group", jobAffiliationLocations.get(job.id) ?? []),
    ])
  );
  // The map payload reaches the browser too: same name, and no group id when
  // the group is private.
  for (const loc of mapLocations) {
    for (const j of loc.jobs) {
      const employer = employerByJob.get(j.id);
      j.dso_name = employer?.name ?? "Dental group";
      if (!employer?.isGroup) j.dso_id = "";
    }
  }

  // Already-applied set (Cam 2026-05-08 PM) — when a candidate is
  // signed in, mark cards for jobs they've already submitted to so
  // they don't redundantly apply. Anonymous viewers get no badge.
  const appliedJobIds = new Set<string>();
  let viewerIsCandidate = false;
  const {
    data: { user: viewer },
  } = await supabase.auth.getUser();
  {
    if (viewer && jobs.length > 0) {
      const { data: cand } = await supabase
        .from("candidates")
        .select("id")
        .eq("auth_user_id", viewer.id)
        .maybeSingle();
      if (cand) {
        viewerIsCandidate = true;
        const candidateId = (cand as { id: string }).id;
        const { data: appliedRows } = await supabase
          .from("my_applications")
          .select("job_id")
          .eq("candidate_id", candidateId)
          .in("job_id", jobIds);
        for (const r of (appliedRows ?? []) as Array<{ job_id: string }>) {
          appliedJobIds.add(r.job_id);
        }
      }
    }
  }

  const filters: BoardFilters = {
    q: sp.q?.trim() ?? "",
    states: selectedStates,
    employment: sp.employment && EMP_LABELS[sp.employment] ? sp.employment : "",
    category: sp.category && ROLE_LABELS[sp.category] ? sp.category : "",
    posted: postedFilterValue ?? "",
    comp: minCompValue ?? "",
    near: nearParsed && withinMilesParsed !== null ? `${nearParsed.city}, ${nearParsed.state}` : "",
    within: withinMilesParsed !== null ? String(withinMilesParsed) : DEFAULT_WITHIN,
    surface: activeSurface,
    fn: activeFunctionSlug ?? "",
    sort: sortKey,
    view: showMap ? "map" : "list",
  };
  const filtersActive = hasActiveFilters(filters);
  const boardEmpty = allJobs.length === 0 && !filtersActive;

  const now = new Date();
  const boardJobs: BoardJob[] = jobs.map((job) => ({
    id: job.id,
    title: job.title,
    role: ROLE_LABELS[job.role_category] ?? "",
    employment: EMP_LABELS[job.employment_type] ?? "",
    employer: employerByJob.get(job.id)?.name ?? "Dental group",
    place: boardPlace(locationMap.get(job.id) ?? []),
    pay: boardPay(job),
    posted: postedLabel(job.posted_at, now),
    isNew:
      job.posted_at !== null &&
      now.getTime() - new Date(job.posted_at).getTime() < 3 * 86_400_000,
    days: job.schedule_days ?? [],
    evenings: job.schedule_evenings === true,
    weekends: job.schedule_weekends === true,
    benefits: job.benefits ?? [],
    summary: summarize(htmlToPlainText(job.description ?? "")),
    applied: appliedJobIds.has(job.id),
  }));

  // Flat, human-readable snapshot of the active filters, saved with a
  // job-alert signup so the alert can match what they were looking for.
  const jobAlertContext: Record<string, string> = {
    surface: activeSurface,
    ...(filters.q ? { query: filters.q } : {}),
    ...(selectedStates.length ? { states: selectedStates.join(", ") } : {}),
    ...(filters.category ? { role: ROLE_LABELS[filters.category] } : {}),
    ...(filters.employment ? { employment: EMP_LABELS[filters.employment] } : {}),
    ...(filters.posted ? { posted: filters.posted } : {}),
    ...(filters.comp ? { min_pay: filters.comp } : {}),
    ...(filters.fn ? { corporate_function: filters.fn } : {}),
    ...(filters.near ? { near: filters.near, within_miles: filters.within } : {}),
  };

  // Save-search: serialize the CURRENT filter state into the shape
  // candidate_saved_searches stores (lib/jobs/saved-search-filters.ts).
  // Radius is stored pre-geocoded so the alert dispatcher never needs
  // a Mapbox call.
  const savedSearchFilters: SavedSearchFilters = {
    ...(filters.q ? { q: filters.q } : {}),
    ...(selectedStates.length ? { states: selectedStates } : {}),
    ...(filters.employment ? { employment: filters.employment } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(postedWithinDays ? { posted_within_days: postedWithinDays } : {}),
    ...(minCompAmount !== null ? { min_comp: minCompAmount } : {}),
    ...(activeSurface === "corporate" ? { surface: "corporate" as const } : {}),
    ...(activeFunctionSlug ? { corporate_function: activeFunctionSlug } : {}),
    ...(nearGeo && withinMilesParsed !== null
      ? {
          near_label: filters.near,
          near_lat: nearGeo.lat,
          near_lng: nearGeo.lng,
          within_miles: withinMilesParsed,
        }
      : {}),
  };
  // Signed-out path: through sign-up, carrying ?next= back to this exact
  // search with save=1 so the save completes right after auth.
  const saveSearchSignUpHref = `/candidate/sign-up?next=${encodeURIComponent(
    jobsHref({ ...filters, view: "list" }, [["save", "1"]])
  )}`;

  return (
    <SiteShell>
      <section className="mx-auto max-w-[1240px] px-6 pt-28 sm:px-14 sm:pt-32">
        <h1 className="text-4xl font-extrabold leading-[1.02] tracking-[-0.045em] text-ink sm:text-6xl">
          Find your next dental role.
        </h1>
        <p className="mt-4 max-w-[46rem] text-base leading-relaxed text-slate-body sm:text-lg">
          Posted by the dental groups hiring. You apply straight to them.{" "}
          <Link
            href="/companies"
            className="font-semibold text-heritage-deep underline decoration-heritage/40 underline-offset-4 transition-colors hover:text-ink"
          >
            See who&apos;s hiring
          </Link>
        </p>
      </section>

      <section className="mx-auto max-w-[1240px] px-6 pb-24 pt-8 sm:px-14">
        {boardEmpty ? (
          <EmptyBoardEarlyAccess />
        ) : (
          <BoardProvider filters={filters}>
            <BoardFilterBar
              roles={ROLE_FILTER_ORDER.map((v) => ({ value: v, label: ROLE_LABELS[v] }))}
              employment={Object.entries(EMP_LABELS).map(([value, label]) => ({ value, label }))}
              pay={MIN_COMP_OPTIONS.map((o) => ({ value: o.value, label: `${o.label} a year` }))}
              posted={POSTED_FILTER_OPTIONS.map(({ value, label }) => ({ value, label }))}
              functions={CORPORATE_FUNCTIONS.map((f) => ({ value: f.slug, label: f.label }))}
              distances={WITHIN_MILES_OPTIONS.map((m) => ({ value: String(m), label: `${m} miles` }))}
              placeNotFound={radiusActive && nearGeo === null}
            />
            <div className="mt-8">
              <BoardToolbar
                tabs={[
                  { value: "practice", label: SURFACES.practice.label, count: practiceCount },
                  { value: "corporate", label: SURFACES.corporate.label, count: corporateCount },
                ]}
                sorts={JOBS_SORT_OPTIONS}
                showSort={!showMap && jobs.length > 1}
                showViews={allowMap && jobs.length > 0}
              >
                <SaveSearchButton
                  filters={savedSearchFilters}
                  viewerIsCandidate={viewerIsCandidate}
                  signUpHref={saveSearchSignUpHref}
                  autoSave={sp.save === "1"}
                />
              </BoardToolbar>
            </div>
            <h2 className="sr-only" aria-live="polite">
              {jobs.length === 1 ? "1 open role" : `${jobs.length} open roles`}
            </h2>

            {/* Roles with no published pay can't match a pay floor. Say so
                instead of letting them vanish. */}
            {minCompAmount !== null && hiddenNoCompCount > 0 && (
              <p className="pt-4 text-xs text-slate-body">
                {hiddenNoCompCount === 1
                  ? "1 more role doesn't publish its pay, so it's hidden."
                  : `${hiddenNoCompCount} more roles don't publish their pay, so they're hidden.`}
              </p>
            )}
            {sortKey === "fit" && <FitNote candidate={viewerIsCandidate} />}

            <BoardResults>
              {jobs.length === 0 ? (
                filtersActive ? (
                  <NoFilterMatches
                    heading={surface.emptyHeading}
                    body={surface.emptyBody}
                    clearHref={jobsHref(clearedFilters(filters))}
                    alertContext={jobAlertContext}
                  />
                ) : (
                  <div className="max-w-[60ch] py-14">
                    <h3 className="text-xl font-extrabold tracking-[-0.02em] text-ink">
                      {surface.emptyHeading}
                    </h3>
                    <p className="mt-2 text-base leading-relaxed text-slate-body">
                      {surface.emptyBody}
                    </p>
                  </div>
                )
              ) : showMap ? (
                <div className="pt-6">
                  <JobsMap
                    locations={mapLocations}
                    mapboxToken={mapboxToken}
                    heatmapEnabled={sp.heatmap === "1"}
                  />
                </div>
              ) : (
                <BoardList jobs={boardJobs} viewerId={viewer?.id ?? null} />
              )}
            </BoardResults>
          </BoardProvider>
        )}
      </section>
    </SiteShell>
  );
}

function FitNote({ candidate }: { candidate: boolean }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 bg-card px-6 py-5">
      <p className="max-w-[60ch] text-sm leading-relaxed text-slate-body">
        {candidate
          ? "PracticeFit ranks every role against your profile. Your full ranked board is in your dashboard."
          : "PracticeFit ranks roles against how you like to work: schedule, pay, location and experience. It's free with a candidate account."}
      </p>
      <Button asChild variant="heritage">
        <Link href={candidate ? "/candidate/jobs" : "/candidate/sign-up"}>
          {candidate ? "Open my ranked board" : "Sign up free"}
        </Link>
      </Button>
    </div>
  );
}

interface JobRow {
  id: string;
  dso_id: string;
  title: string;
  slug: string;
  employment_type: string;
  role_category: string;
  compensation_min: number | null;
  compensation_max: number | null;
  compensation_period: string | null;
  compensation_visible: boolean;
  /** Good-faith expected annual earnings (comp-model atoms) — nullable. */
  est_annual_min: number | null;
  est_annual_max: number | null;
  compensation_type: string | null;
  posted_at: string | null;
  description: string | null;
  benefits: string[] | null;
  schedule_days: string[] | null;
  schedule_evenings: boolean | null;
  schedule_weekends: boolean | null;
  /** 5G.b — drives Practice vs Corporate surface filter. */
  scope: "location" | "regional" | "corporate";
  /** 5G.c — corporate function slug, null on non-corporate jobs. */
  corporate_function: string | null;
}

/** Board-level empty state: nothing posted yet, no filters narrowing it. */
function EmptyBoardEarlyAccess() {
  return (
    <div className="border border-[var(--rule)] bg-cream max-w-[880px] mx-auto">
      <div className="border-l-4 border-heritage p-8 sm:p-12">
        <Eyebrow className="text-heritage-deep mb-3">Newly launched</Eyebrow>
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-[-0.8px] leading-tight text-ink mb-3">
          New dental roles are being added.
        </h2>
        <p className="text-base text-slate-body leading-relaxed max-w-[600px] mb-8">
          DSO Hire just opened its doors, and dental groups are onboarding now.
          Leave your email or cell and we&apos;ll tell you when roles open.
          Every posting here comes straight from the group that&apos;s hiring.
        </p>
        <div className="max-w-[560px]">
          <LeadHandoff
            kind="job_alert"
            audience="candidate"
            context={{ trigger: "empty_board" }}
            label="Email or cell for job alerts"
            placeholder="you@email.com or cell"
            cta="Notify me"
            fine="One message when roles open. No spam, unsubscribe anytime."
            success="You're on the list. We'll send one message when roles open, and nothing else."
          />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-[var(--rule)] border-t border-[var(--rule)]">
        <Link
          href="/practicefit"
          className="group flex items-center justify-between gap-4 bg-card px-8 py-6 hover:bg-cream transition-colors"
        >
          <span>
            <span className="block text-sm font-bold text-ink">
              Take the PracticeFit assessment while you wait
            </span>
            <span className="block text-xs text-slate-meta mt-1">
              Five minutes. Your fit score is ready when roles post.
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-heritage transition-transform group-hover:translate-x-0.5" />
        </Link>
        <Link
          href="/resume-templates"
          className="group flex items-center justify-between gap-4 bg-card px-8 py-6 hover:bg-cream transition-colors"
        >
          <span>
            <span className="block text-sm font-bold text-ink">
              Get your resume ready
            </span>
            <span className="block text-xs text-slate-meta mt-1">
              Free dental resume templates by role.
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-heritage transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}

/** Filtered-to-zero state: clear filters, or get alerted for this search. */
function NoFilterMatches({
  heading,
  body,
  clearHref,
  alertContext,
}: {
  heading: string;
  body: string;
  clearHref: string;
  alertContext: Record<string, string>;
}) {
  return (
    <div className="max-w-[720px] py-14">
      <h3 className="mb-2 text-xl font-extrabold tracking-[-0.02em] text-ink">
        {heading}
      </h3>
      <p className="mb-5 text-base leading-relaxed text-slate-body">{body}</p>
      <Button asChild variant="outline" size="sm">
        <Link href={clearHref}>Clear filters</Link>
      </Button>
      <div className="mt-8 pt-8 border-t border-[var(--rule)]">
        <LeadHandoff
          kind="job_alert"
          audience="candidate"
          context={{ trigger: "no_filter_matches", ...alertContext }}
          label="Get an alert when a role like this opens"
          placeholder="you@email.com or cell"
          cta="Notify me"
          fine="We'll only message you about roles that match this search. No spam."
          success="Saved. We'll send one message when a role matching this search opens."
        />
      </div>
    </div>
  );
}

/**
 * Sort the public jobs list by candidate-selectable key.
 *
 * "newest" mirrors the RPC's default ordering (no-op fallback by posted_at
 * desc with null-safe tie-break). "pay" compares roles by
 * yearly value (hourly x 2080), with hidden pay sorted last — both
 * groups stay internally newest-first so the UX still reads as
 * recency-aware. "title" is straightforward locale-sensitive A→Z.
 */
function sortJobsList(rows: JobRow[], sortKey: JobsSortKey): JobRow[] {
  const sorted = [...rows];
  if (sortKey === "newest") {
    sorted.sort((a, b) => {
      const ta = a.posted_at ? new Date(a.posted_at).getTime() : 0;
      const tb = b.posted_at ? new Date(b.posted_at).getTime() : 0;
      return tb - ta;
    });
  } else if (sortKey === "oldest") {
    sorted.sort((a, b) => {
      const ta = a.posted_at ? new Date(a.posted_at).getTime() : Infinity;
      const tb = b.posted_at ? new Date(b.posted_at).getTime() : Infinity;
      return ta - tb;
    });
  } else if (sortKey === "pay") {
    sorted.sort((a, b) => {
      const pa = annualPayForSort(a);
      const pb = annualPayForSort(b);
      if (pb !== pa) return pb - pa;
      const ta = a.posted_at ? new Date(a.posted_at).getTime() : 0;
      const tb = b.posted_at ? new Date(b.posted_at).getTime() : 0;
      return tb - ta;
    });
  } else if (sortKey === "title") {
    sorted.sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
    );
  }
  return sorted;
}
