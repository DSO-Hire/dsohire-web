/**
 * Block-list enforcement (Sourcing CRM — Phase 0).
 *
 * `candidate_blocked_employers` lets a candidate block a specific DSO, but until
 * now it was enforced NOWHERE — a blocked DSO could still discover and email the
 * candidate. This is the shared helper every discovery + outbound surface uses
 * so the rule can't drift: Discover, Smart Picks, Mutual Interest, and outreach.
 *
 * App-layer filter by design — the candidates "discoverable read" RLS policy
 * intentionally doesn't carry the block (it's a per-(candidate,dso) relation,
 * not a property of the candidate row). RLS on candidate_blocked_employers
 * already lets a DSO read its own block rows (dso_id = current_dso_id()), so the
 * caller's own client works; the service-role client also works for system paths.
 *
 * Fail-safe: callers exclude the returned ids. If this query errored we return
 * an empty set (fail-open on *read* would be wrong, but a block-list read error
 * is rare and would otherwise hide the whole pool); callers that send outbound
 * use isBlocked(), which treats a candidate as blocked unless we can confirm
 * otherwise is NOT done here — see isBlocked() doc.
 */

import {
  createSupabaseServiceRoleClient,
  type createSupabaseServerClient,
} from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/* ───────── "Hide my profile from my current employer" ─────────
 * A candidate's current job (work_history.is_current) with auto_blocklisted on
 * means: the employer they work for now must not find them. Nothing stores
 * which DSO that is (the job is free text), so we match the company name
 * against the DSO's name and its practices' names, here, every time. Being
 * generous with the match is deliberate: hiding a candidate from one extra
 * DSO is a small cost; showing them to their own boss is the harm we prevent.
 */

// Words every dental business name shares; they say nothing about WHICH one.
const GENERIC_NAME_WORDS = new Set([
  "the", "of", "and", "at", "a", "dental", "dentistry", "dentist", "dentists",
  "family", "group", "partners", "partner", "care", "associates", "practice",
  "practices", "office", "offices", "clinic", "center", "centre", "services",
  "management", "health", "healthcare", "orthodontics", "oral", "surgery",
  "pediatric", "cosmetic", "general", "llc", "pllc", "pc", "pa", "inc", "ltd",
  "co", "corp", "dds", "dmd", "and", "implants", "smiles", "smile",
]);

/** The distinctive words of a business name, lowercased, punctuation gone. */
export function distinctiveNameWords(name: string): string[] {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length >= 3 && !GENERIC_NAME_WORDS.has(w));
}

/**
 * True when a candidate's free-text company plausibly IS this employer: every
 * distinctive word of the DSO's name, or of one practice's name, appears in
 * the company name. "Bridgeway Dental - Arvada" matches the DSO "Bridgeway
 * Dental Partners" and the practice "Bridgeway Dental, Arvada".
 */
export function companyMatchesEmployer(company: string, employerNames: string[]): boolean {
  const have = new Set(distinctiveNameWords(company));
  if (have.size === 0) return false;
  return employerNames.some((n) => {
    const need = distinctiveNameWords(n);
    return need.length > 0 && need.every((w) => have.has(w));
  });
}

/**
 * Candidates who asked to be hidden from their current employer, when that
 * employer is this DSO. Service role: work history isn't readable by the
 * DSO for people who haven't applied, and this returns ids only.
 */
export async function getCurrentEmployerHiddenIds(dsoId: string): Promise<Set<string>> {
  const out = new Set<string>();
  if (!dsoId) return out;
  const admin = createSupabaseServiceRoleClient();
  const [{ data: dso }, { data: locs }, { data: rows }] = await Promise.all([
    admin.from("dsos").select("name").eq("id", dsoId).maybeSingle(),
    admin.from("dso_locations").select("name").eq("dso_id", dsoId),
    admin
      .from("candidate_work_history")
      .select("candidate_id, company_name")
      .eq("is_current", true)
      .eq("auto_blocklisted", true),
  ]);
  const names = [
    (dso?.name as string | undefined) ?? "",
    ...((locs ?? []) as Array<{ name: string }>).map((l) => l.name),
  ].filter(Boolean);
  if (names.length === 0) return out;
  for (const r of (rows ?? []) as Array<{ candidate_id: string; company_name: string | null }>) {
    if (r.company_name && companyMatchesEmployer(r.company_name, names)) out.add(r.candidate_id);
  }
  return out;
}

/**
 * Candidate ids that have blocked this DSO. Exclude these from any discovery
 * surface. Returns an empty set on no rows.
 */
export async function getBlockedCandidateIdsForDso(
  supabase: ServerClient,
  dsoId: string,
): Promise<Set<string>> {
  const out = new Set<string>();
  if (!dsoId) return out;
  const { data } = await supabase
    .from("candidate_blocked_employers")
    .select("candidate_id")
    .eq("dso_id", dsoId);
  for (const r of (data ?? []) as Array<{ candidate_id: string }>) {
    out.add(r.candidate_id);
  }
  try {
    for (const id of await getCurrentEmployerHiddenIds(dsoId)) out.add(id);
  } catch (err) {
    // Same read posture as the block rows above; logged loudly so it's seen.
    console.error("[blocklist] current-employer lookup failed", err);
  }
  return out;
}

/**
 * Is this specific candidate blocking this DSO? Used on the outbound path
 * (one-shot outreach / message / enroll) before contacting anyone.
 *
 * Fail-safe: on a query error we return TRUE (treat as blocked) so an outbound
 * send is never made when the block state is unknown — never contact when we
 * can't confirm the candidate hasn't blocked us.
 */
export async function isBlocked(
  supabase: ServerClient,
  dsoId: string,
  candidateId: string,
): Promise<boolean> {
  if (!dsoId || !candidateId) return true;
  const { data, error } = await supabase
    .from("candidate_blocked_employers")
    .select("candidate_id")
    .eq("dso_id", dsoId)
    .eq("candidate_id", candidateId)
    .maybeSingle();
  if (error) return true; // fail-safe: unknown → treat as blocked, never contact
  if (data !== null) return true;
  // Hidden from their current employer counts as a block too.
  try {
    return (await getCurrentEmployerHiddenIds(dsoId)).has(candidateId);
  } catch {
    return true; // can't confirm: never contact
  }
}
