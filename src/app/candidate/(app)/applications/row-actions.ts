"use server";

/**
 * Per-row actions on /candidate/applications (Phase 4.4 row actions).
 *
 * Three actions:
 *   • withdrawApplication   — sets status='withdrawn' + withdrawn_at,
 *                              writes optional reason chips + textarea
 *                              to application_withdraw_reasons (private
 *                              to candidate — employer never sees).
 *                              Posts a system status_event so the
 *                              employer's kanban + activity timeline
 *                              shows "Candidate withdrew."
 *   • updateSelfReportedStatus — sets self_reported_status. The
 *                              employer-truth `status` column is
 *                              untouched. Candidate sees their
 *                              self-reported tag everywhere; employer
 *                              sees their own truth.
 *   • toggleHideApplication — toggles applications.hidden_at. Hidden
 *                              applications still exist for the
 *                              employer; they're just suppressed from
 *                              the candidate's All / Active / Interview
 *                              / Offer / Closed tabs and surface
 *                              under Hidden.
 *
 * The 30-day re-apply cooldown is enforced in /jobs/[id]/apply/actions.ts
 * (the apply action), not here — that's where the cooldown matters.
 */

import { after } from "next/server";
import { notifyApplicationWithdrawn } from "@/lib/applications/notify-withdrawn";
import { revalidatePath } from "next/cache";
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from "@/lib/supabase/server";
import { dispatchInboxSystemMessage } from "@/lib/inbox/dispatch-system";
import type { SelfReportedStatus } from "./row-actions-data";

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
// Withdraw
//
// Reason-chip catalog lives in `./row-actions-data.ts` so the client
// can import it without the "use server" overhead. Don't co-locate
// constants with server actions in this file.
// ─────────────────────────────────────────────────────────────────────

export async function withdrawApplication(input: {
  applicationId: string;
  reasonChips: string[];
  reasonText?: string;
}): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  // 1. Move it to the DSO's withdrawn stage and stamp withdrawn_at. The
  // database function checks that the application is theirs, and runs in
  // their session so the history says the candidate did it.
  const { data: outcome, error: withdrawError } = await ctx.supabase.rpc(
    "withdraw_my_application",
    { p_application_id: input.applicationId }
  );
  if (withdrawError) {
    console.error("[withdrawApplication] failed", withdrawError);
    return { ok: false, error: "Couldn't withdraw the application." };
  }
  if (outcome === "not_found") {
    return { ok: false, error: "Application not found." };
  }
  if (outcome === "already_withdrawn") {
    return { ok: false, error: "This application is already withdrawn." };
  }
  if (outcome !== "ok") {
    console.error("[withdrawApplication] unexpected outcome", outcome);
    return { ok: false, error: "Couldn't withdraw the application." };
  }

  // 2. Persist the candidate's reasons (private — employer never sees).
  // Upsert in case the candidate withdrew, un-withdrew somehow, and
  // re-withdrew.
  const filteredChips = input.reasonChips
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
  const { error: reasonError } = await ctx.supabase
    .from("application_withdraw_reasons")
    .upsert(
      {
        application_id: input.applicationId,
        reason_chips: filteredChips,
        reason_text: input.reasonText?.trim() || null,
      },
      { onConflict: "application_id" }
    );
  if (reasonError) {
    // The status flip is the main thing — log + continue rather than fail.
    console.warn("[withdrawApplication] reason write failed", reasonError);
  }

  // Drop a system message into the employer's inbox thread so their
  // pipeline view picks up the withdrawal in-app, not just on the
  // kanban board (Phase 4.8 email-supplement vision). senderRole
  // 'candidate' so the employer's unread-count picks it up.
  after(() => dispatchInboxSystemMessage({
    applicationId: input.applicationId,
    eventKind: "application_withdrawn",
    senderRole: "candidate",
    body: "The candidate withdrew their application.",
  }));
  after(() => notifyApplicationWithdrawn(input.applicationId));

  revalidatePath("/candidate/applications");
  revalidatePath(`/candidate/applications/${input.applicationId}`);
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────
// Self-reported status
//
// Type + option list live in `./row-actions-data.ts` (re-exported above)
// so the client menu can read the labels directly.
// ─────────────────────────────────────────────────────────────────────

export async function updateSelfReportedStatus(input: {
  applicationId: string;
  status: SelfReportedStatus | null;
}): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  // Service role, limited to the signed-in candidate's own row: candidates
  // have no write access to the applications table itself.
  const { data: updated, error } = await createSupabaseServiceRoleClient()
    .from("applications")
    .update({ self_reported_status: input.status })
    .eq("id", input.applicationId)
    .eq("candidate_id", ctx.candidateId)
    .select("id");

  if (error || !updated?.length) {
    console.error("[updateSelfReportedStatus] failed", error);
    return { ok: false, error: "Couldn't update your self-reported status." };
  }

  revalidatePath("/candidate/applications");
  revalidatePath(`/candidate/applications/${input.applicationId}`);
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────
// Hide / unhide
// ─────────────────────────────────────────────────────────────────────

export async function toggleHideApplication(input: {
  applicationId: string;
  hide: boolean;
}): Promise<Result> {
  const ctx = await getCandidateContext();
  if (!ctx.ok) return ctx;

  const { data: updated, error } = await createSupabaseServiceRoleClient()
    .from("applications")
    .update({ hidden_at: input.hide ? new Date().toISOString() : null })
    .eq("id", input.applicationId)
    .eq("candidate_id", ctx.candidateId)
    .select("id");

  if (error || !updated?.length) {
    console.error("[toggleHideApplication] failed", error);
    return {
      ok: false,
      error: input.hide
        ? "Couldn't hide that application."
        : "Couldn't restore that application.",
    };
  }

  revalidatePath("/candidate/applications");
  return { ok: true };
}
