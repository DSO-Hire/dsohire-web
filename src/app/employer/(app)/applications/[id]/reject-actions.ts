"use server";

/**
 * Closed-state transitions with a recruiter-supplied reason — single-row
 * counterparts to the bulk-reject + bulk-archive actions in
 * `/employer/jobs/[id]/applications/bulk-actions.ts`.
 *
 * Flow:
 *   1. `moveApplicationStage(id, 'rejected' | 'withdrawn')` — fires the
 *      AFTER-UPDATE trigger which seeds an application_status_events row
 *      with note=null. The trigger lives in
 *      20260504000005_fix_status_event_actor_type.sql and derives actor_type
 *      from auth.uid() (so an employer-driven withdraw is now correctly
 *      logged as 'employer').
 *   2. If reason is non-empty, `attachStatusEventNote` (shared helper) finds
 *      the most-recent status event for this id matching the destination
 *      status and patches its `note` column via the service-role client —
 *      RLS denies client-side INSERT/UPDATE on application_status_events.
 *
 * On a successful move + failed note patch we still report ok:true. The
 * status transition is the source of truth; an audit-trail blip should
 * never roll the move back.
 */

import { moveApplicationStage } from "./actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { demoWriteBlockError } from "@/lib/demo/mode";
import { attachStatusEventNote } from "@/lib/applications/status-event-notes";
import type { StageKind } from "@/lib/applications/stages";
import { validateDisposition } from "@/lib/applications/disposition-reasons";
import { after } from "next/server";
import { loadRejectTargets, rejectPermissionBlock, rejectionChoiceBlock, saveRejectionChoice } from "@/lib/candidate-updates/choose";
import type { RejectionChoice } from "@/lib/candidate-updates/rules";
import { runCandidateUpdates } from "@/lib/candidate-updates/run";

export type RejectActionResult =
  /** `notSaved`: they are rejected, but how to tell them didn't save. */
  | { ok: true; notSaved?: boolean }
  | { ok: false; error: string };

const NOTE_MAX = 1000;

async function moveAndAttachNote(
  applicationId: string,
  toKind: Extract<StageKind, "rejected" | "withdrawn">,
  reason: string,
  dispositionCode: string | null
): Promise<RejectActionResult> {
  const trimmed = (reason ?? "").trim().slice(0, NOTE_MAX);
  const code = (dispositionCode ?? "").trim() || null;

  // #8 — disposition is required on rejections (ATS standard). Validate
  // BEFORE moving the stage so a missing/invalid code never leaves the
  // candidate in a closed state without a documented reason.
  const invalid = validateDisposition(toKind, code, trimmed);
  if (invalid) {
    return { ok: false, error: invalid };
  }

  const move = await moveApplicationStage(applicationId, { kind: toKind });
  if (!move.ok) {
    return { ok: false, error: move.error };
  }

  if (trimmed || code) {
    await attachStatusEventNote({
      applicationIds: [applicationId],
      toKind,
      note: trimmed,
      dispositionCode: code,
    });
  }

  return { ok: true };
}

export async function rejectWithReason(
  applicationId: string,
  reason: string,
  dispositionCode: string | null,
  tell: RejectionChoice
): Promise<RejectActionResult> {
  // Demo Mode: read-only sessions cannot write.
  const supabase = await createSupabaseServerClient();
  const demoBlock = await demoWriteBlockError(supabase);
  if (demoBlock) return { ok: false, error: demoBlock };

  // Check the email before moving anyone, so a refusal changes nothing.
  let targets;
  try {
    targets = await loadRejectTargets(supabase, [applicationId]);
  } catch {
    return { ok: false, error: "We couldn’t load this application. Try again." };
  }
  if (targets.length === 0) return { ok: false, error: "Application not found." };
  const block =
    (await rejectPermissionBlock(supabase, targets)) ?? (await rejectionChoiceBlock(targets, tell));
  if (block) return { ok: false, error: block };

  const moved = await moveAndAttachNote(applicationId, "rejected", reason, dispositionCode);
  if (!moved.ok) return moved;

  const { data: { user } } = await supabase.auth.getUser();
  const saved = await saveRejectionChoice(targets, tell, user?.id ?? null);
  if (saved.ok && tell.choice === "email" && !tell.sendAt) after(runCandidateUpdates);
  return { ok: true, notSaved: !saved.ok };
}

export async function withdrawWithReason(
  applicationId: string,
  reason: string,
  dispositionCode?: string | null
): Promise<RejectActionResult> {
  // Demo Mode: read-only sessions cannot write.
  const supabase = await createSupabaseServerClient();
  const demoBlock = await demoWriteBlockError(supabase);
  if (demoBlock) return { ok: false, error: demoBlock };

  return moveAndAttachNote(applicationId, "withdrawn", reason, dispositionCode ?? null);
}
