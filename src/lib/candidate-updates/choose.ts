/**
 * Checks and saves how an office wants rejected people to hear about it.
 * Server-only; callers have already checked the signed-in person may reject.
 */

import { loadHiddenNames } from "@/lib/jobs/hidden-names";
import { getActingMember, memberBlockError } from "@/lib/permissions/guard";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { rejectionChoiceProblem, type RejectionChoice } from "./rules";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface RejectTarget {
  applicationId: string;
  jobId: string;
  jobTitle: string;
  dsoId: string;
}

/** The applications this person can open (RLS), with their jobs. */
export async function loadRejectTargets(supabase: ServerClient, ids: string[]): Promise<RejectTarget[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from("applications")
    .select("id, jobs:jobs!job_id(id, title, dso_id)")
    .in("id", ids);
  if (error) throw new Error(error.message);
  type Job = { id: string; title: string; dso_id: string };
  return ((data ?? []) as unknown as Array<{ id: string; jobs: Job | Job[] | null }>).flatMap((r) => {
    const job = Array.isArray(r.jobs) ? r.jobs[0] : r.jobs;
    return job ? [{ applicationId: r.id, jobId: job.id, jobTitle: job.title, dsoId: job.dso_id }] : [];
  });
}

/**
 * Null when this person may reject everyone here. Always runs before
 * rejectionChoiceBlock: a candidate can open their own application, and that
 * check's answer can name a group the listing hides.
 */
export async function rejectPermissionBlock(
  supabase: ServerClient,
  targets: RejectTarget[],
): Promise<string | null> {
  for (const dsoId of new Set(targets.map((t) => t.dsoId))) {
    const block = memberBlockError(await getActingMember(supabase, { dsoId }), "apps.reject");
    if (block) return block;
  }
  return null;
}

/** Null when the choice can go ahead for all of them. Runs before any move. */
export async function rejectionChoiceBlock(
  targets: RejectTarget[],
  tell: RejectionChoice | null | undefined,
): Promise<string | null> {
  let hidden: string[] = [];
  if (tell?.choice === "email") {
    const jobs = new Map(targets.map((t) => [t.jobId, t.jobTitle]));
    try {
      hidden = (await Promise.all([...jobs].map(([id, title]) => loadHiddenNames({ id, title })))).flat();
    } catch (err) {
      console.error("[rejection] hidden names lookup failed", err);
      return "We couldn’t check the email against this listing’s privacy settings. Try again.";
    }
  }
  return rejectionChoiceProblem(tell, hidden);
}

/**
 * Saves the choice for people now in a rejected stage. Someone who has
 * already been told keeps that record: it can't be un-said.
 */
export async function saveRejectionChoice(
  targets: RejectTarget[],
  tell: RejectionChoice,
  userId: string | null,
): Promise<{ ok: boolean }> {
  if (targets.length === 0) return { ok: true };
  const admin = createSupabaseServiceRoleClient();
  const ids = targets.map((t) => t.applicationId);
  const now = new Date().toISOString();
  const values = {
    choice: tell.choice,
    message: tell.choice === "email" ? tell.message.trim() : null,
    send_at: tell.choice === "email" ? (tell.sendAt ?? now) : null,
    told_at: tell.choice === "self" ? now : null,
    claim: null,
    claimed_at: null,
    attempts: 0,
    created_by: userId,
  };
  const updated = await admin
    .from("candidate_notices")
    .update(values)
    .in("application_id", ids)
    .eq("kind", "rejection")
    .is("told_at", null);
  const added = await admin.from("candidate_notices").upsert(
    targets.map((t) => ({ application_id: t.applicationId, dso_id: t.dsoId, kind: "rejection", ...values })),
    { onConflict: "application_id,kind", ignoreDuplicates: true },
  );
  const error = updated.error ?? added.error;
  if (error) console.error("[rejection] choice not saved", error.message);
  return { ok: !error };
}
