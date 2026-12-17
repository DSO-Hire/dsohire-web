"use server";

/**
 * /employer/invite server actions.
 *
 *   sendInviteCode   — new to DSO Hire: emails a 6-digit code to the invited
 *                      address, creating a login for it if there isn't one.
 *   joinWithCode     — checks the code, then adds them to the team.
 *   acceptInvitation — already signed in: one click to join.
 *
 * Before 2026-12-17 the page sent new people to the normal employer sign-up,
 * which created a second company instead of joining them to the first.
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from "@/lib/supabase/server";
import { demoWriteBlockError } from "@/lib/demo/mode";
import { getMfaState } from "@/lib/auth/mfa";
import { readMfaTrustCookie } from "@/lib/auth/mfa-trust";
import { getOpenInvitation, joinTeam, splitName } from "@/lib/team/accept-invite";

export interface InviteCodeState {
  ok: boolean;
  error?: string;
  first?: string;
  last?: string;
}

const GONE = "This invitation can't be used any more. Ask your team to send a new one.";

export async function sendInviteCode(
  _prev: InviteCodeState,
  formData: FormData
): Promise<InviteCodeState> {
  const token = String(formData.get("token") ?? "").trim();
  const first = String(formData.get("first_name") ?? "").trim().slice(0, 80);
  const last = String(formData.get("last_name") ?? "").trim().slice(0, 80);
  if (!first || !last) {
    return { ok: false, first, last, error: "Please enter your first and last name." };
  }

  const admin = createSupabaseServiceRoleClient();
  const invitation = await getOpenInvitation(admin, token);
  if (!invitation) return { ok: false, first, last, error: GONE };

  // The code only ever goes to the invited address, never one typed here.
  const email = invitation.email.toLowerCase();
  const { error: createError } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: `${first} ${last}`, role_during_signup: "team_invite" },
  });
  if (createError && !/already|registered|exists/i.test(createError.message)) {
    console.error("[invite] could not prepare login", createError.message);
    return { ok: false, first, last, error: "Something went wrong on our side. Please try again." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) {
    console.warn("[invite] code not sent", error.message);
    return {
      ok: false,
      first,
      last,
      error: /rate|limit|too many|seconds/i.test(error.message)
        ? "We just sent you a code. Check your inbox and spam folder, or try again in a minute."
        : "We couldn't send the code. Please try again in a minute.",
    };
  }
  return { ok: true, first, last };
}

export async function joinWithCode(
  _prev: InviteCodeState,
  formData: FormData
): Promise<InviteCodeState> {
  const token = String(formData.get("token") ?? "").trim();
  const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
  const first = String(formData.get("first_name") ?? "").trim().slice(0, 80);
  const last = String(formData.get("last_name") ?? "").trim().slice(0, 80);
  if (!/^\d{6,10}$/.test(code)) {
    return { ok: false, first, last, error: "Enter the 6-digit code from your email." };
  }

  const admin = createSupabaseServiceRoleClient();
  const invitation = await getOpenInvitation(admin, token);
  if (!invitation) return { ok: false, first, last, error: GONE };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: invitation.email.toLowerCase(),
    token: code,
    type: "email",
  });
  if (error || !data.user) {
    return {
      ok: false,
      first,
      last,
      error: "That code didn't match or has expired. Check the email, or send a new code.",
    };
  }

  // An existing login with two-factor turned on still has to pass it. They
  // come back to this page signed in, with the one-click Accept button.
  const mfa = await getMfaState(supabase);
  if (mfa.isEnrolled && mfa.currentLevel !== "aal2") {
    const trusted = readMfaTrustCookie(await cookies(), {
      authUserId: data.user.id,
      verifiedFactorId: mfa.verifiedFactorId,
    });
    if (!trusted) {
      redirect(`/auth/mfa/challenge?next=${encodeURIComponent(`/employer/invite/${token}`)}`);
    }
  }

  const result = await joinTeam(admin, {
    invitation,
    userId: data.user.id,
    first: first || null,
    last: last || null,
  });
  if (result === "joined" || result === "already_member") redirect("/employer/dashboard");
  // Signed in now, so the page explains the "other team" case itself.
  if (result === "other_team") redirect(`/employer/invite/${token}`);
  return { ok: false, first, last, error: "We couldn't add you to the team. Please try again." };
}

export async function acceptInvitation(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "").trim();
  if (!token) redirect("/employer/sign-in");

  const supabase = await createSupabaseServerClient();
  const demoBlock = await demoWriteBlockError(supabase);
  if (demoBlock) redirect(`/employer/invite/${token}`);

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/employer/invite/${token}`);

  const admin = createSupabaseServiceRoleClient();
  const invitation = await getOpenInvitation(admin, token);
  // Expired, revoked or used: the page says which.
  if (!invitation) redirect(`/employer/invite/${token}`);

  const { first, last } = splitName(
    (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      ""
  );
  const result = await joinTeam(admin, { invitation, userId: user.id, first, last });
  if (result === "joined" || result === "already_member") redirect("/employer/dashboard");
  redirect(`/employer/invite/${token}${result === "failed" ? "?error=insert" : ""}`);
}
