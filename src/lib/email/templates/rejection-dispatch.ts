/**
 * The rejection email an office chose to send, in the words it approved.
 * Nothing calls this on a stage move: only the sender in
 * src/lib/candidate-updates, for a row the office created in the reject box.
 */

import { ApplicationRejected } from "@/emails/ApplicationRejected";
import { fillTokens } from "@/lib/candidate-updates/rules";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { loadCustomTemplate } from "./loader";
import { loadCandidateRecipient, type ApplicationRef } from "./stage-changed-dispatch";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

/** Returns the filled-in text too, so the inbox copy says the same thing. */
export async function dispatchRejectionEmail(
  input: ApplicationRef & { message: string },
): Promise<{ ok: true; message: string } | { ok: false }> {
  try {
    const to = await loadCandidateRecipient(input);
    if (!to) return { ok: false };
    const values = {
      "candidate.first_name": to.firstName,
      "candidate.full_name": to.fullName,
      "job.title": input.jobTitle,
      "dso.name": to.dsoName,
    };
    const message = fillTokens(input.message, values);
    // Only the subject comes from a saved template; the office saw and
    // approved the body in the box.
    const custom = await loadCustomTemplate(input.dsoId, "candidate.application_rejected");
    const result = await dispatchNotification({
      userId: to.contact.userId,
      eventKind: "candidate.application_rejected",
      relatedDsoId: input.dsoId,
      relatedCandidateId: input.candidateId,
      email: {
        to: to.contact.email,
        subject: custom
          ? fillTokens(custom.subject, values)
          : `An update on your application for ${input.jobTitle}`,
        replyTo: to.shared.replyTo,
        react: ApplicationRejected({
          recipientName: to.firstName,
          jobTitle: input.jobTitle,
          dsoName: to.dsoName,
          messageBody: message,
          jobsUrl: `${SITE_URL}/jobs`,
        }),
      },
    });
    return result.ok ? { ok: true, message } : { ok: false };
  } catch (err) {
    console.error("[dispatchRejectionEmail] unexpected error", err);
    return { ok: false };
  }
}
