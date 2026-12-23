/** The real sender behind processCandidateUpdates(). Server-only. */

import { runAutomationsForEvent } from "@/lib/automations/engine";
import { evaluateConditions, type RuleCondition } from "@/lib/automations/types";
import type { StageKind } from "@/lib/applications/stages";
import { dispatchReviewedEmail } from "@/lib/email/templates/stage-changed-dispatch";
import { dispatchRejectionEmail } from "@/lib/email/templates/rejection-dispatch";
import { dispatchInboxSystemMessage } from "@/lib/inbox/dispatch-system";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import {
  processCandidateUpdates,
  type Deps,
  type MoveFacts,
  type NoticeRow,
  type QueueRow,
  type RunResult,
} from "./process";

type Admin = ReturnType<typeof createSupabaseServiceRoleClient>;
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

interface AppRow {
  id: string;
  candidate_id: string;
  stage_id: string;
  stage: { kind: StageKind } | Array<{ kind: StageKind }> | null;
  jobs: JobRow | JobRow[] | null;
}
interface JobRow {
  id: string;
  title: string;
  dso_id: string;
  status: string;
  hide_stages_from_candidate: boolean | null;
}

async function loadApp(admin: Admin, id: string) {
  const { data, error } = await admin
    .from("applications")
    .select(
      "id, candidate_id, stage_id, stage:dso_pipeline_stages!stage_id(kind), " +
        "jobs:jobs!job_id(id, title, dso_id, status, hide_stages_from_candidate)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const row = data as unknown as AppRow | null;
  const job = one(row?.jobs);
  const kind = one(row?.stage)?.kind;
  if (!row || !job || !kind) return null;
  return { row, job, kind };
}

function must<T extends { error: { message: string } | null }>(result: T): T {
  if (result.error) throw new Error(result.error.message);
  return result;
}

async function loadMove(admin: Admin, q: QueueRow): Promise<MoveFacts | null> {
  const app = await loadApp(admin, q.application_id);
  if (!app) return null;
  const [stages, visible, notice, movedTo] = await Promise.all([
    admin.from("dso_pipeline_stages").select("id, kind, label").in("id", [q.from_stage_id, q.to_stage_id]),
    admin.rpc("candidate_visible_kinds", { p_ids: [q.application_id] }),
    admin
      .from("candidate_notices")
      .select("told_at")
      .eq("application_id", q.application_id)
      .eq("kind", "reviewed")
      .maybeSingle(),
    admin.from("applications").select("id").eq("moved_from_application_id", q.application_id).limit(1),
  ]);
  const byId = new Map((must(stages).data ?? []).map((s) => [s.id, s]));
  const from = byId.get(q.from_stage_id);
  const to = byId.get(q.to_stage_id);
  if (!from || !to) return null;
  return {
    applicationId: q.application_id,
    candidateId: app.row.candidate_id,
    dsoId: app.job.dso_id,
    jobId: app.job.id,
    jobTitle: app.job.title,
    fromLabel: from.label,
    toLabel: to.label,
    move: {
      fromKind: from.kind as StageKind,
      toKind: to.kind as StageKind,
      currentStageId: app.row.stage_id,
      toStageId: q.to_stage_id,
      jobFilled: app.job.status === "filled",
      hideStages: Boolean(app.job.hide_stages_from_candidate),
      movedToAnotherJob: (must(movedTo).data ?? []).length > 0,
      visibleKind: (must(visible).data?.[0]?.kind ?? "open") as StageKind,
      alreadyToldReviewed: Boolean(must(notice).data?.told_at),
    },
  };
}

/** The built-in "being reviewed" rule: its switch and channels still apply. */
async function sendReviewed(admin: Admin, f: MoveFacts): Promise<boolean> {
  const { data } = must(
    await admin
      .from("automation_rules")
      .select("is_enabled, conditions, actions:automation_rule_actions(action_kind)")
      .eq("dso_id", f.dsoId)
      .eq("trigger_kind", "application.stage_changed")
      .eq("is_system", true)
      .limit(1)
      .maybeSingle(),
  );
  const rule = data as unknown as {
    is_enabled: boolean;
    conditions: RuleCondition[] | null;
    actions: Array<{ action_kind: string }> | null;
  } | null;
  if (!rule?.is_enabled) return true;
  const facts = { to_kind: f.move.toKind, from_kind: f.move.fromKind, job_id: f.jobId };
  if (!evaluateConditions(Array.isArray(rule.conditions) ? rule.conditions : [], facts)) return true;
  const channels = new Set((rule.actions ?? []).map((a) => a.action_kind));
  if (!channels.has("email_candidate") && !channels.has("inbox_system_message")) return true;

  // The email can fail and be retried, so it goes before the inbox message.
  if (channels.has("email_candidate") && !(await dispatchReviewedEmail(f))) return false;
  if (channels.has("inbox_system_message")) {
    await dispatchInboxSystemMessage({
      applicationId: f.applicationId,
      eventKind: "stage_changed",
      senderRole: "employer",
      body: `Your application for ${f.jobTitle} is being reviewed.`,
    });
  }
  must(
    await admin
      .from("candidate_notices")
      .upsert(
        { application_id: f.applicationId, dso_id: f.dsoId, kind: "reviewed", told_at: new Date().toISOString() },
        { onConflict: "application_id,kind" },
      ),
  );
  return true;
}

async function loadRejection(admin: Admin, n: NoticeRow) {
  const [app, current] = await Promise.all([
    loadApp(admin, n.application_id),
    // The office may have changed its mind since this row was claimed.
    admin.from("candidate_notices").select("choice, told_at, claim, message").eq("id", n.id).maybeSingle(),
  ]);
  const now = must(current).data;
  if (!app || app.kind !== "rejected" || !now?.message) return null;
  if (now.choice !== "email" || now.told_at || now.claim !== n.claim) return null;
  return {
    applicationId: n.application_id,
    candidateId: app.row.candidate_id,
    dsoId: app.job.dso_id,
    jobId: app.job.id,
    jobTitle: app.job.title,
    message: now.message,
  };
}

function realDeps(): Deps {
  const admin = createSupabaseServiceRoleClient();
  return {
    claimMoves: async () => must(await admin.rpc("claim_settled_moves", {})).data ?? [],
    claimRejections: async () => must(await admin.rpc("claim_due_rejections", {})).data ?? [],
    loadMove: (q) => loadMove(admin, q),
    sendReviewed: (f) => sendReviewed(admin, f),
    runOfficeRules: (f, q) =>
      runAutomationsForEvent(
        {
          trigger: "application.stage_changed",
          applicationId: f.applicationId,
          dsoId: f.dsoId,
          candidateId: f.candidateId,
          jobId: f.jobId,
          jobTitle: f.jobTitle,
          fromStageLabel: f.fromLabel,
          toStageLabel: f.toLabel,
          fromKind: f.move.fromKind,
          toKind: f.move.toKind,
          hideStagesFromCandidate: f.move.hideStages,
          // The same settled move always has the same key, so a retry can't
          // run an office's rule twice.
          triggerEventKey: `settled:${f.applicationId}:${q.from_stage_id}->${q.to_stage_id}:${q.due_at}`,
        },
        "settled",
      ),
    finishMove: async (q) => {
      // Only our claim: a move made while we were sending has its own turn.
      must(
        await admin
          .from("stage_settle_queue")
          .delete()
          .eq("application_id", q.application_id)
          .eq("claim", q.claim ?? ""),
      );
    },
    loadRejection: (n) => loadRejection(admin, n),
    sendRejection: async (f) => {
      const sent = await dispatchRejectionEmail(f);
      if (!sent.ok) return false;
      await dispatchInboxSystemMessage({
        applicationId: f.applicationId,
        eventKind: "stage_changed",
        senderRole: "employer",
        body: sent.message,
      });
      return true;
    },
    markTold: async (n) => {
      must(
        await admin
          .from("candidate_notices")
          .update({ told_at: new Date().toISOString() })
          .eq("id", n.id)
          .eq("claim", n.claim ?? ""),
      );
    },
  };
}

/** Never throws: the next sweep picks up whatever is left. */
export async function runCandidateUpdates(): Promise<RunResult | null> {
  try {
    return await processCandidateUpdates(realDeps());
  } catch (err) {
    console.error("[candidate-updates] run failed", err);
    return null;
  }
}
