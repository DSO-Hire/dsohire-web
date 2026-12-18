/**
 * Candidate anonymous-but-discoverable mode (2026-06-04).
 *
 * A candidate can stay searchable/fit-rankable while hiding their name + photo
 * from employers who DISCOVER them (Talent Pool browse, candidate detail reached
 * from browse). Identity reveals once they apply to one of that DSO's jobs — at
 * that point they've chosen to reveal, and the application surfaces show the real
 * name as usual. So the rule everywhere is:
 *
 *     masked = candidate.anonymous_mode && !appliedToThisDso
 *
 * These helpers are the single source of truth for the masked label + the
 * "applied to this DSO" check, so every discovery surface stays consistent.
 */

import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface AnonymizableCandidate {
  current_title?: string | null;
  desired_roles?: string[] | null;
  current_location_city?: string | null;
  current_location_state?: string | null;
}

/**
 * PostgREST returns a to-one embed (e.g. `candidates(...)` selected from a
 * child row like dso_talent_pool_entries) as EITHER a single object OR a
 * one-element array, depending on how it resolves the FK. An array-only
 * `embed?.[0]` access silently yields `undefined` when PostgREST hands back an
 * object — which drops the candidate entirely and renders every saved/applied
 * prospect as the "Candidate" fallback with no name, title, or photo. Normalize
 * to the single row (or undefined) so the masking decision runs on real data.
 */
export function embeddedRow<T>(v: T | T[] | null | undefined): T | undefined {
  if (v == null) return undefined;
  return Array.isArray(v) ? v[0] : v;
}

/**
 * The generic display name shown in place of a masked candidate's real name,
 * e.g. "Dental Office Manager in Denver". Falls back gracefully when role or
 * location is missing ("Dental professional in KS" / "Dental professional").
 */
export function anonymousDisplayLabel(c: AnonymizableCandidate): string {
  const role =
    (c.current_title && c.current_title.trim()) ||
    (c.desired_roles && c.desired_roles.find((r) => r && r.trim())) ||
    "Dental professional";
  const place =
    (c.current_location_city && c.current_location_city.trim()) ||
    (c.current_location_state && c.current_location_state.trim()) ||
    null;
  return place ? `${role} in ${place}` : role;
}

/**
 * Of the given candidate ids, which have applied to one of this DSO's jobs?
 * Those candidates are de-masked (they chose to reveal by applying). Two flat
 * queries (DSO jobs → applications) under the caller's RLS context.
 */
export async function getDsoAppliedCandidateIds(
  supabase: ServerClient,
  dsoId: string,
  candidateIds: string[]
): Promise<Set<string>> {
  const out = new Set<string>();
  if (candidateIds.length === 0) return out;

  const { data: jobRows } = await supabase
    .from("jobs")
    .select("id")
    .eq("dso_id", dsoId);
  const jobIds = ((jobRows ?? []) as Array<{ id: string }>).map((j) => j.id);
  if (jobIds.length === 0) return out;

  const { data: appRows } = await supabase
    .from("applications")
    .select("candidate_id")
    .in("job_id", jobIds)
    .in("candidate_id", candidateIds);
  for (const r of (appRows ?? []) as Array<{ candidate_id: string }>) {
    out.add(r.candidate_id);
  }
  return out;
}

/* ───────── What an employer sees of a candidate ─────────
 * ONE rule for the employer's candidate page AND the candidate's own
 * "see what employers see" preview, so the preview can never promise more
 * privacy than the employer page delivers, or show less than it shows.
 */

export interface EmployerViewInput extends AnonymizableCandidate {
  full_name: string | null;
  headline: string | null;
  summary: string | null;
  avatar_url: string | null;
  linkedin_url: string | null;
  resume_url: string | null;
  anonymous_mode: boolean | null;
  contact_info_visibility?: string | null;
  resume_visibility?: string | null;
}

export interface EmployerView {
  /** Name and photo are hidden (anonymous mode, not applied here). */
  masked: boolean;
  full_name: string;
  headline: string | null;
  summary: string | null;
  avatar_url: string | null;
  linkedin_url: string | null;
  /** Kept only as a flag that a resume is on file; never a link. */
  resume_url: string | null;
}

/**
 * What `applied` (has this candidate applied to the viewing DSO?) unlocks:
 * an application is the candidate choosing to be seen, so everything shows.
 * Before that:
 *  - anonymous mode hides name, photo and their own free text (headline and
 *    summary often name the current office);
 *  - contact links (LinkedIn) show only if contact info is set to "always";
 *  - the resume shows as "on file" only if set to public or verified DSOs.
 */
export function employerViewOf(c: EmployerViewInput, applied: boolean): EmployerView {
  if (applied) {
    return {
      masked: false,
      full_name: c.full_name ?? "Candidate",
      headline: c.headline,
      summary: c.summary,
      avatar_url: c.avatar_url,
      linkedin_url: c.linkedin_url,
      resume_url: c.resume_url,
    };
  }
  const masked = Boolean(c.anonymous_mode);
  const contactOpen = c.contact_info_visibility === "always";
  const resumeOpen = c.resume_visibility === "public" || c.resume_visibility === "verified_dso_only";
  return {
    masked,
    full_name: masked ? anonymousDisplayLabel(c) : (c.full_name ?? "Candidate"),
    headline: masked ? null : c.headline,
    summary: masked ? null : c.summary,
    avatar_url: masked ? null : c.avatar_url,
    linkedin_url: !masked && contactOpen ? c.linkedin_url : null,
    resume_url: !masked && resumeOpen ? c.resume_url : null,
  };
}
