/**
 * Message notification emails. Server-only, and deliberately NOT a
 * "use server" file: nothing here may become a public endpoint.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import {
  dispatchNotification,
  type DispatchNotificationResult,
} from "@/lib/notifications/dispatcher";
import { dispatchCandidateEmail } from "@/lib/email/templates/dispatch";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { MessageReceived } from "@/emails/MessageReceived";
import { greetingFirstName } from "@/lib/candidate/name";
import { candidateLink, resolveCandidateContact } from "@/lib/candidate/contact";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export interface MessageNotificationArgs {
  applicationId: string;
  messageId: string;
  senderRole: "candidate" | "employer";
  senderUserId: string;
  senderDsoUserId: string | null;
  body: string;
}

/**
 * Email the other side of the thread, then stamp notified_at. Never throws.
 * A message left unstamped is retried by retryMissedMessageEmails().
 */
export async function dispatchMessageNotification(
  args: MessageNotificationArgs
): Promise<boolean> {
  try {
    const admin = createSupabaseServiceRoleClient();

    // Resolve application + job + dso + candidate context.
    const { data: appRow } = await admin
      .from("applications")
      .select("id, candidate_id, job_id")
      .eq("id", args.applicationId)
      .maybeSingle();
    if (!appRow) return false;

    const { data: job } = await admin
      .from("jobs")
      .select("id, title, dso_id")
      .eq("id", appRow.job_id as string)
      .maybeSingle();
    if (!job) return false;

    const { data: dso } = await admin
      .from("dsos")
      .select("id, name")
      .eq("id", job.dso_id as string)
      .maybeSingle();

    const { data: cand } = await admin
      .from("candidates")
      .select("id, auth_user_id, first_name, full_name")
      .eq("id", appRow.candidate_id as string)
      .maybeSingle();

    const jobTitle = (job.title as string | null) ?? "your role";
    const dsoName = (dso?.name as string | null) ?? "the hiring team";
    const candidateFullName =
      ((cand?.full_name as string | null) ?? "").trim() || "the candidate";

    // Resolve sender display name.
    let senderName = "Someone";
    if (args.senderRole === "candidate") {
      senderName = candidateFullName;
    } else if (args.senderDsoUserId) {
      const { data: dsoUser } = await admin
        .from("dso_users")
        .select("full_name")
        .eq("id", args.senderDsoUserId)
        .maybeSingle();
      const full = ((dsoUser?.full_name as string | null) ?? "").trim();
      if (full) senderName = full;
    }

    // Resolve recipient identity + email + first-name + deep link.
    let recipientAuthUserId: string | null = null;
    let recipientEmail: string | null = null;
    let recipientName = "there";
    let deepLink = `${SITE_URL}/jobs/${appRow.job_id}`;
    const relatedDsoId: string | null = job.dso_id as string;
    const relatedCandidateId: string | null = appRow.candidate_id as string;

    if (args.senderRole === "candidate") {
      // Notify the DSO. Pick any one DSO admin/owner; fall back to first
      // recruiter if no admin/owner exists.
      const { data: adminCandidates } = await admin
        .from("dso_users")
        .select("auth_user_id, full_name, role")
        .eq("dso_id", job.dso_id as string);
      const candidates =
        ((adminCandidates ?? []) as Array<{
          auth_user_id: string;
          full_name: string | null;
          role: string;
        }>) ?? [];
      const ranked = [...candidates].sort((a, b) => {
        const order: Record<string, number> = {
          owner: 0,
          admin: 1,
          recruiter: 2,
        };
        return (order[a.role] ?? 9) - (order[b.role] ?? 9);
      });
      const recipient = ranked[0] ?? null;
      if (recipient) {
        recipientAuthUserId = recipient.auth_user_id;
        const { data: authUser } = await admin.auth.admin.getUserById(
          recipient.auth_user_id
        );
        recipientEmail = authUser?.user?.email ?? null;
        recipientName =
          (recipient.full_name ?? "").split(" ")[0].trim() || "there";
      }
      deepLink = `${SITE_URL}/employer/applications/${appRow.id}#message-${args.messageId}`;
    } else {
      // Notify the candidate.
      const contact = await resolveCandidateContact(admin, appRow.candidate_id as string);
      if (contact) {
        recipientAuthUserId = contact.userId;
        recipientEmail = contact.email;
        deepLink = candidateLink(
          contact,
          `/candidate/applications/${appRow.id as string}#message-${args.messageId}`
        );
        recipientName = greetingFirstName(
          {
            first_name: (cand?.first_name as string | null) ?? null,
            full_name: (cand?.full_name as string | null) ?? null,
          },
          "there",
        );
      }
    }

    if (!recipientEmail) {
      console.warn("[messages] no reachable recipient", {
        applicationId: args.applicationId,
        senderRole: args.senderRole,
      });
      return false;
    }

    const subject = `${senderName} sent you a message about ${jobTitle}`;
    const fallbackReact = MessageReceived({
      recipientName,
      senderName,
      senderRole: args.senderRole,
      jobTitle,
      dsoName,
      candidateName: candidateFullName,
      messageBody: args.body,
      deepLink,
      fullMessageLink: deepLink,
    });

    let result: DispatchNotificationResult;
    if (args.senderRole === "employer") {
      // Recipient is the candidate → eligible for the DSO's custom template
      // (Phase 4.5.f). dispatchCandidateEmail short-circuits to the fallback
      // when the DSO isn't on Growth+ or hasn't customized this template.
      // Affiliation-MASK the DSO name for the candidate (raw dsoName leaks
      // the corporate name through both the fallback + custom templates).
      // Neutral on failure: never fall back to the corporate name.
      let candidateDsoName = "the hiring team";
      let displayIsCorporate = false;
      try {
        const displayed = await getDisplayedDsoName({
          jobId: appRow.job_id as string,
          viewer: { role: "candidate", applicationId: appRow.id as string },
        });
        if (displayed.name) candidateDsoName = displayed.name;
        displayIsCorporate = displayed.isCorporate;
      } catch (e) {
        console.warn("[messages] dso name resolve failed", e);
      }
      result = await dispatchCandidateEmail({
        kind: "application.message_received",
        dsoId: job.dso_id as string,
        recipientUserId: recipientAuthUserId,
        recipientEmail,
        displayDsoName: candidateDsoName,
        displayIsCorporate,
        candidate: {
          first_name: recipientName,
          full_name: candidateFullName ?? recipientName,
          email: recipientEmail,
        },
        job: {
          title: jobTitle,
          url: `${SITE_URL}/jobs/${appRow.job_id}`,
        },
        extraContext: {
          message: {
            preview: args.body.slice(0, 200),
            thread_url: deepLink,
          },
        },
        relatedDsoId,
        relatedCandidateId,
        fallback: {
          subject,
          react: MessageReceived({
            recipientName,
            senderName,
            senderRole: args.senderRole,
            jobTitle,
            dsoName: candidateDsoName,
            candidateName: candidateFullName,
            messageBody: args.body,
            deepLink,
            fullMessageLink: deepLink,
          }),
        },
      });
    } else {
      // Recipient is a DSO admin/owner — employer-internal notification, no
      // custom-template path. Goes through dispatchNotification directly.
      result = await dispatchNotification({
        userId: recipientAuthUserId,
        eventKind: "application.message_received",
        relatedDsoId,
        relatedCandidateId,
        email: {
          to: recipientEmail,
          subject,
          react: fallbackReact,
        },
      });
    }
    // ok covers both "sent" and "they turned this email off": either way there
    // is nothing left to retry.
    if (!result.ok) return false;
    const { error: stampError } = await admin
      .from("application_messages")
      .update({ notified_at: new Date().toISOString() })
      .eq("id", args.messageId);
    if (stampError) console.warn("[messages] notified_at stamp failed", stampError.message);
    return true;
  } catch (err) {
    console.warn("[messages] notification dispatch failed", err);
    return false;
  }
}

const RETRY_AFTER_MS = 2 * 60 * 1000;
const RETRY_WINDOW_MS = 72 * 60 * 60 * 1000;

/**
 * Safety net, run every few minutes: any message whose email never went out
 * is sent again. Skips messages already read, deleted, or older than 3 days.
 */
export async function retryMissedMessageEmails(): Promise<{ found: number; sent: number }> {
  const admin = createSupabaseServiceRoleClient();
  const now = Date.now();
  const { data, error } = await admin
    .from("application_messages")
    .select("id, application_id, sender_role, sender_user_id, sender_dso_user_id, body")
    .eq("kind", "text")
    .is("notified_at", null)
    .is("read_at", null)
    .is("deleted_at", null)
    .lte("created_at", new Date(now - RETRY_AFTER_MS).toISOString())
    .gte("created_at", new Date(now - RETRY_WINDOW_MS).toISOString())
    .order("created_at", { ascending: true })
    .limit(20);
  if (error) {
    console.warn("[messages] retry lookup failed", error.message);
    return { found: 0, sent: 0 };
  }
  const rows = (data ?? []) as Array<{
    id: string;
    application_id: string;
    sender_role: "candidate" | "employer";
    sender_user_id: string | null;
    sender_dso_user_id: string | null;
    body: string;
  }>;
  let sent = 0;
  for (const m of rows) {
    const ok = await dispatchMessageNotification({
      applicationId: m.application_id,
      messageId: m.id,
      senderRole: m.sender_role,
      senderUserId: m.sender_user_id ?? "",
      senderDsoUserId: m.sender_dso_user_id,
      body: m.body,
    });
    if (ok) sent += 1;
  }
  return { found: rows.length, sent };
}
