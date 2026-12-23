"use server";

/**
 * How a rejected person hears about it. The office decides every time: we
 * email the words it approved, it tells them itself, or it decides later.
 */

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { recordAuditEvent } from "@/lib/audit/record";
import { loadRejectTargets, rejectionChoiceBlock, saveRejectionChoice } from "@/lib/candidate-updates/choose";
import {
  DEFAULT_REJECTION_MESSAGE,
  fillTokens,
  templateToText,
  type RejectionChoice,
} from "@/lib/candidate-updates/rules";
import { runCandidateUpdates } from "@/lib/candidate-updates/run";
import { greetingFirstName } from "@/lib/candidate/name";
import { demoWriteBlockError } from "@/lib/demo/mode";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { loadCustomTemplate } from "@/lib/email/templates/loader";
import { alreadyToldJobFilled } from "@/lib/jobs/fill-notice";
import { getActingMember, isDemoViewerMember, memberBlockError } from "@/lib/permissions/guard";
import { createSupabaseServerClient, createSupabaseServiceRoleClient } from "@/lib/supabase/server";

const CAP = 200;

export interface RejectPreview {
  subject: string;
  message: string;
  /** "Thank you, Maria" for one person; null for a group. */
  greeting: string | null;
  /** People already told the job was filled. */
  toldFilled: number;
}

export async function getRejectPreview(
  applicationIds: string[],
): Promise<{ ok: true; preview: RejectPreview } | { ok: false; error: string }> {
  const failed = { ok: false as const, error: "We couldn’t load the email. Close this and try again." };
  const ids = (Array.isArray(applicationIds) ? applicationIds : []).slice(0, CAP);
  try {
    const supabase = await createSupabaseServerClient();
    const targets = await loadRejectTargets(supabase, ids);
    const first = targets[0];
    if (!first) return failed;
    // Demo visitors may look; saving is refused.
    const member = await getActingMember(supabase, { dsoId: first.dsoId });
    const block = isDemoViewerMember(member) ? null : memberBlockError(member, "apps.reject");
    if (block) return { ok: false, error: block };

    const jobIds = [...new Set(targets.map((t) => t.jobId))];
    const solo = targets.length === 1;
    const allowed = targets.map((t) => t.applicationId);
    const admin = createSupabaseServiceRoleClient();
    const [custom, shown, person, jobs, notices] = await Promise.all([
      loadCustomTemplate(first.dsoId, "candidate.application_rejected"),
      getDisplayedDsoName({ jobId: first.jobId, viewer: { role: "candidate", applicationId: first.applicationId } }),
      solo
        ? supabase.from("applications").select("candidates(first_name, full_name)").eq("id", first.applicationId).maybeSingle()
        : null,
      supabase.from("jobs").select("id, status, filled_at").in("id", jobIds),
      admin.from("job_fill_notices").select("application_id, job_id, filled_at, notified_at").in("application_id", allowed),
    ]);
    type Name = { first_name: string | null; full_name: string | null };
    const raw = (person?.data as unknown as { candidates: Name | Name[] | null } | null)?.candidates ?? null;
    const name = Array.isArray(raw) ? raw[0] : raw;
    const firstName = name ? greetingFirstName(name) : null;

    // Fill in what is the same for everyone. The rest stays as a marked blank
    // and is filled per person when it goes out.
    const values: Record<string, string> = {};
    if (jobIds.length === 1) {
      values["job.title"] = first.jobTitle;
      values["dso.name"] = shown.name || "the hiring team";
    }
    if (firstName) values["candidate.first_name"] = firstName;
    if (name?.full_name) values["candidate.full_name"] = name.full_name;

    const jobById = new Map((jobs.data ?? []).map((j) => [j.id, j]));
    const toldFilled = new Set(
      (notices.data ?? [])
        .filter((n) => alreadyToldJobFilled(jobById.get(n.job_id) ?? null, n))
        .map((n) => n.application_id),
    ).size;

    return {
      ok: true,
      preview: {
        subject: fillTokens(custom?.subject ?? "An update on your application for {{job.title}}", values),
        message: fillTokens(custom ? templateToText(custom.body_html) : DEFAULT_REJECTION_MESSAGE, values),
        greeting: firstName ? (firstName === "there" ? "Thank you for applying" : `Thank you, ${firstName}`) : null,
        toldFilled,
      },
    };
  } catch (err) {
    console.error("[rejection] preview failed", err);
    return failed;
  }
}

/** For people already rejected: settle a "Not told yet", or cancel a send. */
export async function setRejectionChoice(
  applicationIds: string[],
  tell: RejectionChoice,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const demoBlock = await demoWriteBlockError(supabase);
  if (demoBlock) return { ok: false, error: demoBlock };
  const retry = { ok: false as const, error: "That didn’t save. Try again." };
  if (!Array.isArray(applicationIds) || applicationIds.length === 0 || applicationIds.length > CAP) return retry;

  try {
    const targets = await loadRejectTargets(supabase, applicationIds);
    const first = targets[0];
    if (!first || targets.some((t) => t.dsoId !== first.dsoId)) return retry;
    const member = await getActingMember(supabase, { dsoId: first.dsoId });
    const block = memberBlockError(member, "apps.reject") ?? (await rejectionChoiceBlock(targets, tell));
    if (block) return { ok: false, error: block };

    // Only people who are still rejected; a teammate may have moved someone.
    const { data: stages, error } = await supabase
      .from("applications")
      .select("id, stage:dso_pipeline_stages!stage_id!inner(kind)")
      .in("id", targets.map((t) => t.applicationId))
      .eq("stage.kind", "rejected");
    if (error) return retry;
    const still = new Set((stages ?? []).map((s) => s.id));
    const people = targets.filter((t) => still.has(t.applicationId));
    if (people.length === 0) {
      return { ok: false, error: "This person is no longer in a rejected stage. Refresh to see where they are." };
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!(await saveRejectionChoice(people, tell, user?.id ?? null)).ok) return retry;

    const said =
      tell.choice === "self" ? "marked as told by the office"
      : tell.choice === "later" ? "set to decide later"
      : tell.sendAt ? "scheduled a not-selected email" : "sent a not-selected email";
    after(async () => {
      if (tell.choice === "email" && !tell.sendAt) await runCandidateUpdates();
      if (!user) return;
      for (const t of people) {
        await recordAuditEvent({
          dsoId: t.dsoId,
          actorUserId: user.id,
          eventKind: "application.stage_moved",
          targetTable: "applications",
          targetId: t.applicationId,
          summary: `Rejected applicant for ${t.jobTitle}: ${said}`,
          metadata: { application_id: t.applicationId, rejection_choice: tell.choice },
        });
      }
    });
    for (const t of people) revalidatePath(`/employer/applications/${t.applicationId}`);
    return { ok: true };
  } catch (err) {
    console.error("[rejection] choice failed", err);
    return retry;
  }
}
