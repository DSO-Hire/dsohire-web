"use server";

/**
 * Step 1 of claiming a guest application: email a 6-digit code.
 * Step 2 is verifySignInCandidate, which links the guest row once the code
 * proves they own the address.
 *
 * This replaced a magic link that could never work: the link needs a secret
 * stored in the browser that asked for it, and the server had nowhere to
 * store one (fixed 2026-12-17).
 */

import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from "@/lib/supabase/server";
import { guestClaimState } from "@/lib/candidate/claim-guest";

export interface ClaimState {
  ok: boolean;
  email?: string;
  error?: string;
}

export async function sendClaimCode(_prev: ClaimState, formData: FormData): Promise<ClaimState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, email, error: "Please enter a valid email address." };
  }

  // A code can only go to an existing login, so a guest gets one here. It has
  // no password and can't be used until the code is entered.
  const admin = createSupabaseServiceRoleClient();
  const { data: guest } = await admin
    .from("candidates")
    .select("id, claim_expires_at")
    .eq("email", email)
    .eq("is_guest", true)
    .is("auth_user_id", null)
    .maybeSingle();
  // Same rule as the final attach step (claimGuestCandidateRow), so nobody
  // gets a code that then fails: open while they have an application.
  const claimable = guest
    ? await guestClaimState(admin, guest.id as string, (guest.claim_expires_at as string | null) ?? null)
    : false;
  if (guest && claimable) {
    const { error } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (error && !/already|registered|exists/i.test(error.message)) {
      console.error("[claim] could not prepare login", error.message);
      return { ok: false, email, error: "Something went wrong on our side. Please try again." };
    }
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  if (error && /rate|limit|too many|seconds/i.test(error.message)) {
    return {
      ok: false,
      email,
      error: "We just sent you a code. Check your inbox and spam folder, or try again in a minute.",
    };
  }
  // Any other error means no application or account uses this address. Say the
  // same thing either way so this page can't be used to look people up.
  if (error) console.warn("[claim] code not sent", error.message);
  return { ok: true, email };
}
