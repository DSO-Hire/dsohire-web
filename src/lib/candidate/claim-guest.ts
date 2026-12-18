/**
 * Guest-row claiming — Punch #5 (2026-07-10).
 *
 * A person who applied as a guest (candidates row with auth_user_id=null,
 * is_guest=true) and later creates a real account used to get a SECOND
 * candidates row: only the magic-link callback claimed guest rows, while
 * password sign-up and OAuth provisioning blind-inserted. Two rows for one
 * human defeats the (job_id, candidate_id) unique constraint at the human
 * level and splits their application history.
 *
 * claimGuestCandidateRow is the one shared primitive: given a verified-
 * ownership email (the caller is responsible for that guarantee — sign-in
 * still requires the OTP/password, so a squatter who claims a row can
 * never authenticate into it), promote a still-claimable guest row to the
 * new auth user. Returns the claimed row id, or null when there is no
 * claimable guest row (caller then inserts a fresh candidates row).
 */

import type { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

type ServiceRoleClient = ReturnType<typeof createSupabaseServiceRoleClient>;

/**
 * Can this guest still open (claim) their application? The 90-day window
 * keeps abandoned guest rows from being claimed forever, but it must never
 * strand someone mid-process: every email we send a guest (a message, an
 * interview, an offer) links to the claim page, so while they have an
 * application on file the link has to work. Ownership is proven by the
 * emailed code either way.
 */
export function guestStillClaimable(
  claimExpiresAt: string | null,
  hasApplication: boolean,
  now: Date = new Date(),
): boolean {
  if (hasApplication) return true;
  return !claimExpiresAt || new Date(claimExpiresAt) > now;
}

/** Load a guest's claim state by id: their window and whether they've applied. */
export async function guestClaimState(
  admin: ServiceRoleClient,
  candidateId: string,
  claimExpiresAt: string | null,
): Promise<boolean> {
  const { count } = await admin
    .from("applications")
    .select("id", { count: "exact", head: true })
    .eq("candidate_id", candidateId);
  return guestStillClaimable(claimExpiresAt, (count ?? 0) > 0);
}

export async function claimGuestCandidateRow(
  admin: ServiceRoleClient,
  opts: {
    authUserId: string;
    email: string;
    /** Sign-up form names — fresher than the guest-apply snapshot; only
     *  written when provided so OAuth (no form) keeps the guest names. */
    firstName?: string;
    lastName?: string;
  }
): Promise<string | null> {
  const { data: guestRow } = await admin
    .from("candidates")
    .select("id, claim_expires_at")
    // Exact match: in ilike, "_" in an address would match any character and
    // could hand over someone else's application. Guest emails are stored
    // lowercased.
    .eq("email", opts.email.trim().toLowerCase())
    .eq("is_guest", true)
    .is("auth_user_id", null)
    .maybeSingle();
  if (!guestRow) return null;

  const stillClaimable = await guestClaimState(
    admin,
    guestRow.id as string,
    guestRow.claim_expires_at as string | null,
  );
  if (!stillClaimable) return null;

  const { error } = await admin
    .from("candidates")
    .update({
      auth_user_id: opts.authUserId,
      is_guest: false,
      email: null, // post-claim, auth.users is the source of truth
      claim_expires_at: null,
      ...(opts.firstName ? { first_name: opts.firstName } : {}),
      ...(opts.lastName ? { last_name: opts.lastName } : {}),
    })
    .eq("id", guestRow.id as string);
  if (error) {
    console.warn("[claim-guest] guest claim failed", error);
    return null;
  }
  return guestRow.id as string;
}
