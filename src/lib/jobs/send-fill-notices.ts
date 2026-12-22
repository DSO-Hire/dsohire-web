/**
 * Delivers the "this job has been filled" notices a customer chose to send:
 * one inbox message and one email per applicant. Server-only, never throws.
 *
 * Each notice row is stamped notified_at once the person has been told (or
 * has this email turned off). A row left unstamped is picked up by
 * check_application_health() and reaches Cam as BROKEN.
 */

import { JobFilled } from "@/emails/candidate/JobFilled";
import { candidateLink, resolveCandidateContact } from "@/lib/candidate/contact";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { resolveCandidateReplyTo } from "@/lib/email/candidate-reply-to";
import { dispatchInboxSystemMessage } from "@/lib/inbox/dispatch-system";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export async function sendFillNotices(input: {
  jobId: string;
  jobTitle: string;
  dsoId: string;
  noticeIds: string[];
}): Promise<void> {
  if (input.noticeIds.length === 0) return;
  const admin = createSupabaseServiceRoleClient();
  const { data, error } = await admin
    .from("job_fill_notices")
    .select("id, application_id, message, applications(candidate_id)")
    .in("id", input.noticeIds)
    .is("notified_at", null);
  if (error) {
    console.error("[fill-notices] load failed", error.message);
    return;
  }

  // One at a time: the email provider rate-limits, and one bad address must
  // not stop the rest.
  for (const row of (data ?? []) as unknown as Array<{
    id: string;
    application_id: string;
    message: string;
    applications: { candidate_id: string } | Array<{ candidate_id: string }> | null;
  }>) {
    try {
      const app = Array.isArray(row.applications) ? row.applications[0] : row.applications;
      await dispatchInboxSystemMessage({
        applicationId: row.application_id,
        eventKind: "job_filled",
        senderRole: "employer",
        body: row.message,
      });

      const contact = await resolveCandidateContact(admin, app?.candidate_id);
      if (contact) {
        // Neutral on a failed lookup: never the corporate name.
        let practiceName = "The hiring team";
        let masked = true;
        try {
          const shown = await getDisplayedDsoName({
            jobId: input.jobId,
            viewer: { role: "candidate", applicationId: row.application_id },
          });
          practiceName = shown.name;
          masked = !shown.isCorporate;
        } catch (err) {
          console.warn("[fill-notices] display name lookup failed", err);
        }
        const result = await dispatchNotification({
          userId: contact.userId,
          eventKind: "candidate.job_filled",
          relatedDsoId: input.dsoId,
          relatedCandidateId: contact.candidateId,
          email: {
            to: contact.email,
            subject: `An update on your application for ${input.jobTitle}`,
            replyTo: await resolveCandidateReplyTo(input.dsoId, { masked }),
            react: JobFilled({
              jobTitle: input.jobTitle,
              practiceName,
              messageBody: row.message,
              applicationUrl: candidateLink(contact, `/candidate/applications/${row.application_id}`),
              jobsUrl: `${SITE_URL}/jobs`,
            }),
          },
        });
        if (!result.ok) continue; // stays unstamped: surfaces as BROKEN
      }
      await admin
        .from("job_fill_notices")
        .update({ notified_at: new Date().toISOString() })
        .eq("id", row.id);
    } catch (err) {
      console.error("[fill-notices] send failed", row.id, err);
    }
  }
}
