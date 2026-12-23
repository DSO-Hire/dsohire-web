/**
 * Emails to a candidate about their own application's progress. The two
 * senders here share one recipient lookup:
 *
 *   dispatchReviewedEmail()     the one-time "being reviewed" note
 *   dispatchStageChangedEmail() an office's own "email the candidate" rule
 *
 * Both run only after a move has settled (src/lib/candidate-updates). They
 * never throw; false means it didn't go out and is worth another try. A
 * candidate who turned this email off counts as sent.
 */

import { candidateLink, resolveCandidateContact } from "@/lib/candidate/contact";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { dispatchCandidateEmail } from "./dispatch";
import { resolveCandidateReplyTo } from "@/lib/email/candidate-reply-to";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { StageChanged } from "@/emails/StageChanged";
import { ApplicationReviewed } from "@/emails/candidate/ApplicationReviewed";
import { greetingFirstName } from "@/lib/candidate/name";
import { CANDIDATE_KIND_LABELS } from "@/lib/applications/stages";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export interface ApplicationRef {
  applicationId: string;
  candidateId: string;
  jobId: string;
  jobTitle: string;
  dsoId: string;
}

export interface StageChangedDispatchInput extends ApplicationRef {
  /** Pre-resolved human-readable stage labels (e.g. "New", "Interview"). */
  fromStageLabel: string;
  toStageLabel: string;
}

/** Who to write to and how the office is named to them. Null: unreachable. */
export async function loadCandidateRecipient(input: ApplicationRef) {
  const admin = createSupabaseServiceRoleClient();
  const { data: cand, error } = await admin
    .from("candidates")
    .select("first_name, full_name")
    .eq("id", input.candidateId)
    .maybeSingle();
  const contact = cand ? await resolveCandidateContact(admin, input.candidateId) : null;
  if (!cand || !contact) {
    console.warn("[candidate-email] candidate not reachable", {
      applicationId: input.applicationId,
      error: error?.message,
    });
    return null;
  }
  const firstName = greetingFirstName(cand);

  // The masked name: a candidate sees the practice, never a corporate name
  // the listing hides. Neutral if the lookup fails.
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
    console.warn("[candidate-email] dso name resolve failed", e);
  }

  return {
    firstName,
    fullName: cand.full_name ?? firstName,
    dsoName,
    contact,
    applicationUrl: candidateLink(contact, `/candidate/applications/${input.applicationId}`),
    shared: {
      dsoId: input.dsoId,
      recipientUserId: contact.userId,
      recipientEmail: contact.email,
      replyTo: await resolveCandidateReplyTo(input.dsoId, { masked: !displayIsCorporate }),
      displayDsoName: dsoName,
      displayIsCorporate,
      candidate: { first_name: firstName, full_name: cand.full_name ?? firstName, email: contact.email },
      job: { title: input.jobTitle, url: `${SITE_URL}/jobs/${input.jobId}` },
      relatedDsoId: input.dsoId,
      relatedCandidateId: input.candidateId,
    },
  };
}

export async function dispatchReviewedEmail(input: ApplicationRef): Promise<boolean> {
  try {
    const to = await loadCandidateRecipient(input);
    if (!to) return false;
    const result = await dispatchCandidateEmail({
      ...to.shared,
      kind: "candidate.stage_changed",
      // An office's own template gets the words the candidate sees on their
      // page, never private stage names.
      extraContext: {
        stage: { from_label: CANDIDATE_KIND_LABELS.open, to_label: CANDIDATE_KIND_LABELS.screen },
      },
      fallback: {
        subject: `Your application for ${input.jobTitle} is being reviewed`,
        react: ApplicationReviewed({
          recipientName: to.firstName,
          jobTitle: input.jobTitle,
          practiceName: to.dsoName,
          applicationUrl: to.applicationUrl,
        }),
      },
    });
    return result.ok;
  } catch (err) {
    console.error("[dispatchReviewedEmail] unexpected error", err);
    return false;
  }
}

export async function dispatchStageChangedEmail(
  input: StageChangedDispatchInput
): Promise<boolean> {
  try {
    const to = await loadCandidateRecipient(input);
    if (!to) return false;
    const result = await dispatchCandidateEmail({
      ...to.shared,
      kind: "candidate.stage_changed",
      extraContext: {
        stage: { from_label: input.fromStageLabel, to_label: input.toStageLabel },
      },
      fallback: {
        subject: `Update on your application for ${input.jobTitle}`,
        react: StageChanged({
          recipientName: to.firstName,
          jobTitle: input.jobTitle,
          dsoName: to.dsoName,
          fromStageLabel: input.fromStageLabel,
          toStageLabel: input.toStageLabel,
          applicationUrl: to.applicationUrl,
        }),
      },
    });
    return result.ok;
  } catch (err) {
    console.error("[dispatchStageChangedEmail] unexpected error", err);
    return false;
  }
}
