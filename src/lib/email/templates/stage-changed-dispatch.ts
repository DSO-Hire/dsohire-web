/**
 * dispatchStageChangedEmail() — shared helper for the
 * `candidate.stage_changed` template. Looks up candidate + auth email,
 * builds the fallback React component, and routes through
 * dispatchCandidateEmail (which respects the DSO's custom template when
 * one exists on Growth+).
 *
 * Called fire-and-forget from `moveApplicationStage` (single move via
 * detail surface / kanban DnD) and `moveOne` inside the bulk-actions
 * loop. Must NEVER throw — every code path swallows errors and logs.
 *
 * Suppression: the caller should skip calling this entirely when
 * `jobs.hide_stages_from_candidate=true` (already gated at the call site
 * for the inbox system message). The dispatcher also no-ops when the
 * candidate has turned the `candidate.stage_changed` preference off.
 */

import { candidateLink, resolveCandidateContact } from "@/lib/candidate/contact";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { dispatchCandidateEmail } from "./dispatch";
import { resolveCandidateReplyTo } from "@/lib/email/candidate-reply-to";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { StageChanged } from "@/emails/StageChanged";
import { ApplicationRejected } from "@/emails/ApplicationRejected";
import { greetingFirstName } from "@/lib/candidate/name";
import { alreadyToldJobFilled } from "@/lib/jobs/fill-notice";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export interface StageChangedDispatchInput {
  applicationId: string;
  candidateId: string;
  jobId: string;
  jobTitle: string;
  dsoId: string;
  /** Pre-resolved human-readable stage labels (e.g. "New", "Interview"). */
  fromStageLabel: string;
  toStageLabel: string;
  /**
   * Punch #6 — the destination stage KIND. When "rejected", the dispatch
   * swaps to the dedicated `candidate.application_rejected` template (a
   * respectful close-out) instead of the generic stage-mechanics email.
   * Optional so legacy call sites keep the old behavior.
   */
  toStageKind?: string;
}

/**
 * Look up candidate + auth email, build the StageChanged email, and fire
 * it via dispatchCandidateEmail. Returns void; all failure paths log and
 * swallow. The caller treats this strictly as fire-and-forget.
 */
export async function dispatchStageChangedEmail(
  input: StageChangedDispatchInput
): Promise<void> {
  try {
    const admin = createSupabaseServiceRoleClient();

    // Closing out someone we already told "this job is filled" would be a
    // second email saying the same thing.
    if (input.toStageKind === "rejected") {
      const [{ data: job }, { data: notice }] = await Promise.all([
        admin.from("jobs").select("status, filled_at").eq("id", input.jobId).maybeSingle(),
        admin
          .from("job_fill_notices")
          .select("filled_at, notified_at")
          .eq("application_id", input.applicationId)
          .order("filled_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (alreadyToldJobFilled(job, notice)) return;
    }

    // Pull candidate row — name parts + auth user id.
    const { data: cand, error: candErr } = await admin
      .from("candidates")
      .select("first_name, full_name")
      .eq("id", input.candidateId)
      .maybeSingle();

    if (candErr || !cand) {
      console.warn(
        "[dispatchStageChangedEmail] candidate lookup failed",
        { candidateId: input.candidateId, error: candErr }
      );
      return;
    }

    const contact = await resolveCandidateContact(admin, input.candidateId);
    if (!contact) {
      console.warn("[dispatchStageChangedEmail] candidate not reachable", {
        candidateId: input.candidateId,
      });
      return;
    }
    const recipientEmail = contact.email;

    const firstName = greetingFirstName({
      first_name: (cand as { first_name: string | null }).first_name,
      full_name: (cand as { full_name: string | null }).full_name,
    });
    const fullName =
      (cand as { full_name: string | null }).full_name ?? firstName;

    const jobUrl = `${SITE_URL}/jobs/${input.jobId}`;
    const applicationUrl = candidateLink(
      contact,
      `/candidate/applications/${input.applicationId}`
    );

    // DSO name for the fallback React component — affiliation-MASKED so a
    // candidate sees the practice name, never the corporate DSO. Raw
    // dsos.name here was an affiliation leak.
    let dsoName = "the hiring team";
    let displayIsCorporate = false;
    try {
      const displayed = await getDisplayedDsoName({
        jobId: input.jobId,
        viewer: { role: "candidate", applicationId: input.applicationId },
      });
      if (displayed.name) dsoName = displayed.name;
      displayIsCorporate = displayed.isCorporate;
    } catch (e) {
      console.warn("[stage-changed] dso name resolve failed", e);
    }

    const replyTo = await resolveCandidateReplyTo(input.dsoId, { masked: !displayIsCorporate });
    const isRejection = input.toStageKind === "rejected";

    const shared = {
      dsoId: input.dsoId,
      recipientUserId: contact.userId,
      recipientEmail,
      replyTo,
      displayDsoName: dsoName,
      displayIsCorporate,
      candidate: {
        first_name: firstName,
        full_name: fullName,
        email: recipientEmail,
      },
      job: {
        title: input.jobTitle,
        url: jobUrl,
      },
      relatedDsoId: input.dsoId,
      relatedCandidateId: input.candidateId,
    };

    if (isRejection) {
      // Dedicated close-out — no stage mechanics, no internal disposition
      // reason (employer-only by design).
      await dispatchCandidateEmail({
        ...shared,
        kind: "candidate.application_rejected",
        fallback: {
          subject: `An update on your application for ${input.jobTitle}`,
          react: ApplicationRejected({
            recipientName: firstName,
            jobTitle: input.jobTitle,
            dsoName,
            jobsUrl: `${SITE_URL}/jobs`,
          }),
        },
      });
      return;
    }

    await dispatchCandidateEmail({
      ...shared,
      kind: "candidate.stage_changed",
      extraContext: {
        stage: {
          from_label: input.fromStageLabel,
          to_label: input.toStageLabel,
        },
      },
      fallback: {
        subject: `Update on your application for ${input.jobTitle}`,
        react: StageChanged({
          recipientName: firstName,
          jobTitle: input.jobTitle,
          dsoName,
          fromStageLabel: input.fromStageLabel,
          toStageLabel: input.toStageLabel,
          applicationUrl,
        }),
      },
    });
  } catch (err) {
    console.error("[dispatchStageChangedEmail] unexpected error", err);
  }
}
