"use server";

/**
 * /candidate/sign-in — two-step OTP flow.
 * Step 1: send 6-digit code. Step 2: verify code → session → redirect.
 *
 * `next` is honored after verification IF it's a candidate-safe path
 * (/candidate/* or /jobs/*) — otherwise we default to /candidate/dashboard.
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from "@/lib/supabase/server";
import { claimGuestCandidateRow } from "@/lib/candidate/claim-guest";
import { AFTER_WELCOME_COOKIE } from "@/lib/candidate/after-welcome";
import { getMfaState } from "@/lib/auth/mfa";
import { readMfaTrustCookie } from "@/lib/auth/mfa-trust";

// /candidate/* and /jobs/* pages, plus the bare /jobs list (with or without a
// query string) — the save-search CTA returns to /jobs?<filters>&save=1.
const NEXT_ALLOWLIST = /^\/(candidate\/|jobs(\/|\?|$))/;

export interface CandidateSignInState {
  ok: boolean;
  step: "email" | "verify";
  error?: string;
  message?: string;
  email?: string;
  next?: string;
}

export async function signInCandidate(
  _prev: CandidateSignInState,
  formData: FormData
): Promise<CandidateSignInState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const honeypot = String(formData.get("website") ?? "").trim();
  const nextRaw = String(formData.get("next") ?? "").trim();
  const next = NEXT_ALLOWLIST.test(nextRaw) ? nextRaw : "/candidate/dashboard";

  if (honeypot) {
    return { ok: true, step: "verify", email, next, message: "Sign-in code sent." };
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, step: "email", error: "Please enter a valid email address.", next };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });

  if (error) {
    const lower = (error.message ?? "").toLowerCase();
    if (lower.includes("rate") || lower.includes("limit") || lower.includes("too many")) {
      return {
        ok: false,
        step: "email",
        next,
        error:
          "Too many sign-in requests. Check your spam folder for a recent code, or wait a few minutes before trying again.",
      };
    }
    return {
      ok: false,
      step: "email",
      next,
      error:
        "We couldn't send a sign-in code. If you don't have an account yet, sign up instead.",
    };
  }

  return {
    ok: true,
    step: "verify",
    email,
    next,
    message: `We sent a 6-digit code to ${email}. Enter it below — it expires in 15 minutes.`,
  };
}

export async function verifySignInCandidate(
  _prev: CandidateSignInState,
  formData: FormData
): Promise<CandidateSignInState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const token = String(formData.get("token") ?? "").trim().replace(/\s+/g, "");
  const nextRaw = String(formData.get("next") ?? "").trim();
  const next = NEXT_ALLOWLIST.test(nextRaw) ? nextRaw : "/candidate/dashboard";

  if (!email || !token) {
    return { ok: false, step: "verify", email, next, error: "Enter the 6-digit code from your email." };
  }
  if (!/^\d{6,10}$/.test(token)) {
    return { ok: false, step: "verify", email, next, error: "That doesn't look like a valid code. Enter the digits from your email." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: "email",
  });

  if (error || !data.user) {
    const lower = (error?.message ?? "").toLowerCase();
    return {
      ok: false,
      step: "verify",
      email,
      next,
      error: lower.includes("expired")
        ? "That code expired. Click \"Send a new code\" to get a fresh one."
        : "That code didn't match. Check the email and try again, or request a new code.",
    };
  }

  // The code proves they own this address, so an application made with it as a
  // guest becomes theirs now. No-op for anyone who already has a profile.
  const { data: profile } = await supabase
    .from("candidates")
    .select("id")
    .eq("auth_user_id", data.user.id)
    .maybeSingle();
  if (!profile && data.user.email) {
    const claimed = await claimGuestCandidateRow(createSupabaseServiceRoleClient(), {
      authUserId: data.user.id,
      email: data.user.email,
    });
    // First visit passes through the privacy step; remember where they were
    // going so they land on their application afterwards.
    if (claimed && next.startsWith("/candidate/applications/")) {
      (await cookies()).set(AFTER_WELCOME_COOKIE, next, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/candidate",
        maxAge: 60 * 60,
      });
    }
  }

  // Step up to aal2 if 2FA is enrolled — unless trust-this-device is valid.
  const mfaState = await getMfaState(supabase);
  if (mfaState.isEnrolled && mfaState.currentLevel !== "aal2") {
    const cookieStore = await cookies();
    const trusted = readMfaTrustCookie(cookieStore, {
      authUserId: data.user.id,
      verifiedFactorId: mfaState.verifiedFactorId,
    });
    if (!trusted) {
      redirect(`/auth/mfa/challenge?next=${encodeURIComponent(next)}`);
    }
  }
  redirect(next);
}

/**
 * Password sign-in for candidates — alternative to OTP code.
 */
export async function signInWithPasswordCandidate(
  _prev: CandidateSignInState,
  formData: FormData
): Promise<CandidateSignInState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const honeypot = String(formData.get("website") ?? "").trim();
  const nextRaw = String(formData.get("next") ?? "").trim();
  const next = NEXT_ALLOWLIST.test(nextRaw) ? nextRaw : "/candidate/dashboard";

  if (honeypot) {
    return { ok: true, step: "email", email, next };
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, step: "email", next, error: "Please enter a valid email address." };
  }
  if (!password) {
    return { ok: false, step: "email", email, next, error: "Please enter your password." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    const lower = (error?.message ?? "").toLowerCase();
    if (lower.includes("invalid")) {
      return {
        ok: false,
        step: "email",
        email,
        next,
        error: "Email or password didn't match. Try again, or sign in with a code instead.",
      };
    }
    if (lower.includes("not confirmed")) {
      return {
        ok: false,
        step: "email",
        email,
        next,
        error: "Verify your email first — sign in with a code below to confirm, then use your password.",
      };
    }
    return {
      ok: false,
      step: "email",
      email,
      next,
      error: error?.message ?? "Sign-in failed. Try again or use a code instead.",
    };
  }

  // Step up to aal2 if 2FA is enrolled — unless trust-this-device is valid.
  const mfaState = await getMfaState(supabase);
  if (mfaState.isEnrolled && mfaState.currentLevel !== "aal2") {
    const cookieStore = await cookies();
    const trusted = readMfaTrustCookie(cookieStore, {
      authUserId: data.user.id,
      verifiedFactorId: mfaState.verifiedFactorId,
    });
    if (!trusted) {
      redirect(`/auth/mfa/challenge?next=${encodeURIComponent(next)}`);
    }
  }
  redirect(next);
}
