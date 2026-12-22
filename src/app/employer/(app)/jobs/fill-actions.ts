"use server";

/**
 * Marking a job filled. Its own action (setJobStatus refuses "filled") so
 * every route goes through the same confirm dialog, and applicants only hear
 * about it when the customer leaves that on.
 */

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { recordAuditEvent } from "@/lib/audit/record";
import type { StageKind } from "@/lib/applications/stages";
import { demoWriteBlockError } from "@/lib/demo/mode";
import { textNamesParent } from "@/lib/distribution/privacy";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { scheduleFounderAlertFlush } from "@/lib/founder-alerts/flush";
import {
  defaultFillMessage,
  fillMessageProblem,
  isFillSource,
  isOpenKind,
} from "@/lib/jobs/fill-notice";
import { sendFillNotices } from "@/lib/jobs/send-fill-notices";
import { getActingMember, isDemoViewerMember, memberBlockError } from "@/lib/permissions/guard";
import { scheduleJobIndexingSync } from "@/lib/seo/job-indexing";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface FillPerson {
  applicationId: string;
  name: string;
  stage: string;
  kind: StageKind;
}

export interface FillPreview {
  jobTitle: string;
  openings: number;
  people: FillPerson[];
  defaultMessage: string;
}

export interface FillJobInput {
  jobId: string;
  source: string | null;
  /** Who to tell, each with the exact text they get. Empty = tell nobody. */
  notices: Array<{ applicationId: string; message: string }>;
}

interface JobRow {
  id: string;
  title: string;
  dso_id: string;
  status: string;
  openings: number | null;
}

async function loadJob(
  supabase: ServerClient,
  jobId: string,
): Promise<{ ok: true; job: JobRow } | { ok: false; error: string }> {
  const { data } = await supabase
    .from("jobs")
    .select("id, title, dso_id, status, openings")
    .eq("id", jobId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!data) return { ok: false, error: "We couldn't find that job. Refresh and try again." };
  const job = data as unknown as JobRow;
  // Demo visitors may open the dialog; fillJob refuses their save up front.
  const member = await getActingMember(supabase, { dsoId: job.dso_id });
  const block = isDemoViewerMember(member) ? null : memberBlockError(member, "jobs.publish");
  return block ? { ok: false, error: block } : { ok: true, job };
}

/** Everyone still in the running, read as the signed-in teammate (RLS). */
async function loadPeople(supabase: ServerClient, jobId: string): Promise<FillPerson[] | null> {
  const { data, error } = await supabase
    .from("applications")
    .select("id, created_at, candidates(full_name), stage:dso_pipeline_stages!stage_id(kind, label)")
    .eq("job_id", jobId)
    .order("created_at", { ascending: true });
  if (error) {
    console.error("[fill-job] applicants failed to load", error.message);
    return null;
  }
  const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
  const rows = (data ?? []) as unknown as Array<{
    id: string;
    candidates: { full_name: string | null } | Array<{ full_name: string | null }> | null;
    stage: { kind: StageKind; label: string } | Array<{ kind: StageKind; label: string }> | null;
  }>;
  return rows
    .map((r) => {
      const stage = one(r.stage);
      return {
        applicationId: r.id,
        name: one(r.candidates)?.full_name?.trim() || "Applicant",
        stage: stage?.label ?? "New",
        kind: stage?.kind ?? "open",
      };
    })
    .filter((p) => isOpenKind(p.kind))
    // Offers first: that's who the customer most needs to look at.
    .sort((a, b) => Number(b.kind === "offer") - Number(a.kind === "offer"));
}

/**
 * Group and practice names this listing keeps from candidates. A name already
 * in the job's own title is public, so it doesn't block the message.
 */
async function loadHiddenNames(job: JobRow): Promise<string[]> {
  const [shown, { data, error }] = await Promise.all([
    getDisplayedDsoName({ jobId: job.id, viewer: { role: "public" } }),
    createSupabaseServiceRoleClient()
      .from("job_locations")
      .select("location:dso_locations(name, anonymize_name)")
      .eq("job_id", job.id),
  ]);
  if (error) throw new Error(error.message);
  const practices = (data ?? []) as unknown as Array<{
    location: { name: string; anonymize_name: boolean | null } | null;
  }>;
  return [
    ...(shown.isCorporate ? [] : [shown.dsoName]),
    ...practices.flatMap((p) => (p.location?.anonymize_name ? [p.location.name] : [])),
  ].filter((name) => !textNamesParent(name, job.title));
}

export async function getFillPreview(
  jobId: string,
): Promise<{ ok: true; preview: FillPreview } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const loaded = await loadJob(supabase, jobId);
  if (!loaded.ok) return loaded;
  const people = await loadPeople(supabase, jobId);
  if (!people) return { ok: false, error: "We couldn't load this job's applicants. Try again." };
  return {
    ok: true,
    preview: {
      jobTitle: loaded.job.title,
      openings: loaded.job.openings ?? 1,
      people,
      defaultMessage: defaultFillMessage(loaded.job.title),
    },
  };
}

export async function fillJob(
  input: FillJobInput,
): Promise<{ ok: true; notified: number; warning?: string } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const demoBlock = await demoWriteBlockError(supabase);
  if (demoBlock) return { ok: false, error: demoBlock };

  const loaded = await loadJob(supabase, input.jobId);
  if (!loaded.ok) return loaded;
  const { job } = loaded;
  if (job.status === "filled") return { ok: false, error: "This job is already marked filled." };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in required." };

  // Only people on this job who are still in the running, whatever was posted.
  const wanted = new Map(input.notices.map((n) => [n.applicationId, n.message.trim()]));
  let recipients: Array<{ applicationId: string; message: string }> = [];
  if (wanted.size > 0) {
    const people = await loadPeople(supabase, job.id);
    if (!people) return { ok: false, error: "We couldn't load this job's applicants. Try again." };
    recipients = people
      .filter((p) => wanted.has(p.applicationId))
      .map((p) => ({ applicationId: p.applicationId, message: wanted.get(p.applicationId)! }));

    let hiddenNames: string[];
    try {
      hiddenNames = await loadHiddenNames(job);
    } catch (err) {
      console.error("[fill-job] hidden name lookup failed", err);
      return { ok: false, error: "Something went wrong on our side. Nothing was changed. Try again." };
    }
    for (const r of recipients) {
      const problem = fillMessageProblem(r.message, hiddenNames);
      if (problem) return { ok: false, error: problem };
    }
  }

  // The status guard makes a double click a no-op: only one call gets the row.
  const filledAt = new Date().toISOString();
  const { data: updated, error } = await supabase
    .from("jobs")
    .update({
      status: "filled",
      filled_at: filledAt,
      filled_source: isFillSource(input.source) ? input.source : null,
      auto_paused_reason: null,
    })
    .eq("id", job.id)
    .neq("status", "filled")
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!updated?.length) {
    return { ok: false, error: "This job couldn't be updated. Refresh and try again." };
  }

  scheduleJobIndexingSync(job.id, { wasLive: job.status === "active" });
  scheduleFounderAlertFlush();
  void recordAuditEvent({
    dsoId: job.dso_id,
    actorUserId: user.id,
    eventKind: "job.status_changed",
    targetTable: "jobs",
    targetId: job.id,
    summary: `Marked as filled "${job.title}"`,
    metadata: {
      job_id: job.id,
      title: job.title,
      from_status: job.status,
      to_status: "filled",
      applicants_told: recipients.length,
    },
  });

  let notified = 0;
  if (recipients.length > 0) {
    const { data: rows, error: noticeErr } = await createSupabaseServiceRoleClient()
      .from("job_fill_notices")
      .insert(
        recipients.map((r) => ({
          application_id: r.applicationId,
          job_id: job.id,
          dso_id: job.dso_id,
          filled_at: filledAt,
          message: r.message,
          sent_by: user.id,
        })),
      )
      .select("id");
    revalidateJob(job.id);
    if (noticeErr || !rows) {
      console.error("[fill-job] notices not saved", noticeErr?.message);
      return {
        ok: true,
        notified: 0,
        warning: "We couldn't message the applicants. You can message them from the board.",
      };
    }
    notified = rows.length;
    after(() =>
      sendFillNotices({
        jobId: job.id,
        jobTitle: job.title,
        dsoId: job.dso_id,
        noticeIds: rows.map((r) => r.id as string),
      }),
    );
  }
  revalidateJob(job.id);
  return { ok: true, notified };
}

function revalidateJob(jobId: string) {
  revalidatePath(`/employer/jobs/${jobId}`);
  revalidatePath("/employer/jobs");
}
