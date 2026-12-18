"use server";

/**
 * Privacy & Visibility server actions (Phase 4.3.d).
 *
 * Five distinct surfaces:
 *   • updateVisibility            — cv_visibility (3-state) + resume + contact
 *   • setHideFromCurrentEmployer  — bulk-flip auto_blocklisted on every
 *                                     work_history row marked is_current
 *   • updatePracticeFitConsent    — 3-state opt-in
 *   • addBlockedEmployer / removeBlockedEmployer — DSO block list
 *   • searchDsosForBlock          — typeahead lookup, max 20 results
 *
 * Block list cap of 100 enforced here (per locked R4). UI also enforces
 * client-side; this is the authoritative gate.
 */

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

const BLOCK_LIST_CAP = 100;

type Result =
  | { ok: true }
  | { ok: false; error: string };

async function getCandidateContext() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Please sign in." };

  const { data: candidate } = await supabase
    .from("candidates")
    .select("id")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!candidate) {
    return { ok: false as const, error: "Candidate record missing." };
  }
  return {
    ok: true as const,
    supabase,
    candidateId: candidate.id as string,
  };
}

// ─────────────────────────────────────────────────────────────────────
// Visibility — cv_visibility + resume + contact
// ─────────────────────────────────────────────────────────────────────

export interface VisibilityInput {
  cv_visibility: "hidden" | "recruiters_only" | "open_to_work";
  resume_visibility:
    | "public"
    | "verified_dso_only"
    | "after_apply"
    | "hidden";
  contact_info_visibility: "always" | "after_apply";
}

export async function updateVisibility(
  input: VisibilityInput
): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  const { error } = await ctx.supabase
    .from("candidates")
    .update({
      cv_visibility: input.cv_visibility,
      resume_visibility: input.resume_visibility,
      contact_info_visibility: input.contact_info_visibility,
      // #92 (Day 28) — the candidate has now explicitly reviewed their
      // privacy choices, so the onboarding visibility/matching steps can
      // legitimately complete (vs. pre-checking them from a default).
      privacy_choices_reviewed_at: new Date().toISOString(),
    })
    .eq("id", ctx.candidateId);

  if (error) {
    console.error("[settings/privacy] updateVisibility", error);
    return { ok: false, error: "Couldn't save visibility settings." };
  }
  revalidatePath("/candidate/settings/privacy");
  revalidatePath("/candidate/profile");
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────
// Hide from current employer — master toggle
//
// Bulk-updates `auto_blocklisted` on every work_history row where
// is_current = true. The per-row flag is the source of truth for
// downstream filters; this just exposes a global on/off in the UI.
// ─────────────────────────────────────────────────────────────────────

export async function setHideFromCurrentEmployer(
  enabled: boolean
): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  const { error } = await ctx.supabase
    .from("candidate_work_history")
    .update({ auto_blocklisted: enabled })
    .eq("candidate_id", ctx.candidateId)
    .eq("is_current", true);

  if (error) {
    console.error("[settings/privacy] setHideFromCurrentEmployer", error);
    return { ok: false, error: "Couldn't update employer blocking." };
  }
  revalidatePath("/candidate/settings/privacy");
  revalidatePath("/candidate/profile");
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────
// Practice Fit consent
// ─────────────────────────────────────────────────────────────────────

export async function updatePracticeFitConsent(
  consent: "off" | "results_only" | "full"
): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  const { error } = await ctx.supabase
    .from("candidates")
    .update({
      practice_fit_consent: consent,
      // #92 (Day 28) — explicit review → onboarding matching step can complete.
      privacy_choices_reviewed_at: new Date().toISOString(),
    })
    .eq("id", ctx.candidateId);

  if (error) {
    console.error("[settings/privacy] updatePracticeFitConsent", error);
    return { ok: false, error: "Couldn't save Practice Fit consent." };
  }
  revalidatePath("/candidate/settings/privacy");
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────
// Anonymous browsing mode
// ─────────────────────────────────────────────────────────────────────

export async function updateAnonymousMode(enabled: boolean): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  const { error } = await ctx.supabase
    .from("candidates")
    .update({ anonymous_mode: enabled })
    .eq("id", ctx.candidateId);

  if (error) {
    console.error("[settings/privacy] updateAnonymousMode", error);
    return { ok: false, error: "Couldn't update anonymous browsing." };
  }
  revalidatePath("/candidate/settings/privacy");
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────
// Block list
// ─────────────────────────────────────────────────────────────────────

export interface BlockedEmployer {
  id: string;
  dso_id: string;
  dso_name: string;
  dso_slug: string | null;
  reason_optional: string | null;
  created_at: string;
}

export async function addBlockedEmployer(
  /** "dso:<id>", "loc:<practice id>" (from search), or a bare DSO id. */
  pick: string,
  reason?: string,
  /** The name the candidate picked in search (practice or DSO), shown in their list. */
  label?: string
): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  // Resolve the pick to the DSO to block. A practice pick is looked up here,
  // server-side, so the browser never learns which DSO owns it.
  let dsoId = pick.startsWith("dso:") ? pick.slice(4) : pick;
  if (pick.startsWith("loc:")) {
    const { data: loc } = await createSupabaseServiceRoleClient()
      .from("dso_locations")
      .select("dso_id")
      .eq("id", pick.slice(4))
      .maybeSingle();
    if (!loc?.dso_id) return { ok: false, error: "Couldn't find that office." };
    dsoId = loc.dso_id as string;
  }

  // Cap enforcement.
  const { count } = await ctx.supabase
    .from("candidate_blocked_employers")
    .select("*", { count: "exact", head: true })
    .eq("candidate_id", ctx.candidateId);

  if ((count ?? 0) >= BLOCK_LIST_CAP) {
    return {
      ok: false,
      error: `Block list is at the ${BLOCK_LIST_CAP}-DSO cap. Remove one to add another.`,
    };
  }

  const { error } = await ctx.supabase
    .from("candidate_blocked_employers")
    .insert({
      candidate_id: ctx.candidateId,
      dso_id: dsoId,
      reason_optional: reason?.trim() || null,
      blocked_label: label?.trim().slice(0, 200) || null,
    });

  if (error) {
    // Unique-constraint violation = already blocked. Treat as success.
    if (error.code === "23505") {
      return { ok: true };
    }
    console.error("[settings/privacy] addBlockedEmployer", error);
    return { ok: false, error: "Couldn't add that DSO to your block list." };
  }
  revalidatePath("/candidate/settings/privacy");
  return { ok: true };
}

export async function removeBlockedEmployer(id: string): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  const { error } = await ctx.supabase
    .from("candidate_blocked_employers")
    .delete()
    .eq("id", id)
    .eq("candidate_id", ctx.candidateId);

  if (error) {
    console.error("[settings/privacy] removeBlockedEmployer", error);
    return { ok: false, error: "Couldn't remove that DSO from your block list." };
  }
  revalidatePath("/candidate/settings/privacy");
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────
// Typeahead search of DSOs for the block-list adder
// ─────────────────────────────────────────────────────────────────────

export interface DsoSearchResult {
  /**
   * Opaque pick token: "dso:<id>" or "loc:<practice id>". A practice result
   * never carries its DSO's id to the browser, so two results can't be
   * compared to work out a private affiliation. addBlockedEmployer resolves it.
   */
  id: string;
  /** What the candidate sees and picks: a DSO name or a practice name. */
  name: string;
  /** One quiet line under the name: place, and the group only when public. */
  detail: string | null;
  kind: "dso" | "practice";
}

/**
 * Find an employer to block by DSO name OR practice name. A practice that
 * hides its DSO affiliation is shown by its own name only, never with the
 * parent's (blocking it still blocks the whole DSO). Practices that hide even
 * their own name are left out: listing them would confirm they use DSO Hire.
 * Their staff are covered by "Hide my profile from my current employer",
 * which matches on every practice name.
 */
export async function searchDsosForBlock(
  query: string
): Promise<{ ok: true; results: DsoSearchResult[] } | { ok: false; error: string }> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return { ok: false, error: ctx.error };

  const trimmed = query.trim().replace(/[%_,()]/g, " ").trim();
  if (trimmed.length < 2) {
    return { ok: true, results: [] };
  }

  const admin = createSupabaseServiceRoleClient();
  const [dsoRes, locRes] = await Promise.all([
    admin
      .from("dsos")
      .select("id, name, headquarters_city, headquarters_state, practice_count")
      .ilike("name", `%${trimmed}%`)
      .eq("status", "active")
      .order("name")
      .limit(12),
    admin
      .from("dso_locations")
      .select("id, dso_id, name, city, state, public_dso_affiliation, anonymize_name, dsos!inner(name, status)")
      .ilike("name", `%${trimmed}%`)
      .eq("anonymize_name", false)
      .eq("dsos.status", "active")
      .order("name")
      .limit(12),
  ]);

  if (dsoRes.error || locRes.error) {
    console.error("[settings/privacy] searchDsosForBlock", dsoRes.error ?? locRes.error);
    return { ok: false, error: "Couldn't search employers." };
  }

  const place = (city: string | null, state: string | null) =>
    [city, state].filter(Boolean).join(", ") || null;

  const dsoResults: DsoSearchResult[] = ((dsoRes.data ?? []) as Array<{
    id: string;
    name: string;
    headquarters_city: string | null;
    headquarters_state: string | null;
    practice_count: number | null;
  }>).map((d) => ({
    id: `dso:${d.id}`,
    name: d.name,
    detail:
      [place(d.headquarters_city, d.headquarters_state), d.practice_count ? `${d.practice_count} practices` : null]
        .filter(Boolean)
        .join(" · ") || null,
    kind: "dso",
  }));

  const seen = new Set(
    ((dsoRes.data ?? []) as Array<{ id: string; name: string }>).map((d) => `${d.id}|${d.name.toLowerCase()}`)
  );
  const practiceResults: DsoSearchResult[] = [];
  for (const l of (locRes.data ?? []) as unknown as Array<{
    id: string;
    dso_id: string;
    name: string;
    city: string | null;
    state: string | null;
    public_dso_affiliation: boolean;
    dsos: { name: string } | Array<{ name: string }> | null;
  }>) {
    const key = `${l.dso_id}|${l.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const parent = Array.isArray(l.dsos) ? l.dsos[0]?.name : l.dsos?.name;
    practiceResults.push({
      id: `loc:${l.id}`,
      name: l.name,
      detail:
        [place(l.city, l.state), l.public_dso_affiliation && parent ? `Part of ${parent}` : null]
          .filter(Boolean)
          .join(" · ") || null,
      kind: "practice",
    });
  }

  return { ok: true, results: [...dsoResults, ...practiceResults].slice(0, 20) };
}
