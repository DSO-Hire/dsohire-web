/**
 * When one side cancels an interview, email the other side. Before this,
 * a cancellation only changed the page, so someone could show up to an
 * interview that was off. Server-only; never throws.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/send";
import { InterviewCancelled } from "@/emails/InterviewCancelled";
import { candidateLink, resolveCandidateContact } from "@/lib/candidate/contact";
import { greetingFirstName } from "@/lib/candidate/name";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { getJobAudience } from "@/lib/notifications/job-audience";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

function formatWhen(iso: string | null, timeZone: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: timeZone ?? "America/Chicago",
    timeZoneName: "short",
  });
}

export async function notifyInterviewCancelled(args: {
  applicationId: string;
  /** auth.users id of whoever cancelled. */
  actorUserId: string;
  /** Booked start time; null when only offered times were withdrawn. */
  startAtIso: string | null;
}): Promise<void> {
  try {
    const admin = createSupabaseServiceRoleClient();
    const { data: app } = await admin
      .from("applications")
      .select("id, job_id, candidate_id")
      .eq("id", args.applicationId)
      .maybeSingle();
    if (!app) return;
    const [{ data: job }, { data: cand }] = await Promise.all([
      admin.from("jobs").select("title, dso_id").eq("id", app.job_id as string).maybeSingle(),
      admin
        .from("candidates")
        .select("first_name, full_name, auth_user_id, preferred_timezone")
        .eq("id", app.candidate_id as string)
        .maybeSingle(),
    ]);
    if (!job || !cand) return;
    const jobTitle = (job.title as string | null) ?? "the role";
    const dsoId = job.dso_id as string;
    const subject = args.startAtIso
      ? `Interview cancelled · ${jobTitle}`
      : `Interview times withdrawn · ${jobTitle}`;

    if (cand.auth_user_id === args.actorUserId) {
      const { data: members } = await admin
        .from("dso_users")
        .select("auth_user_id, full_name, preferred_timezone")
        .eq("dso_id", dsoId)
        .in("role", ["owner", "admin", "recruiter", "hiring_manager"]);
      // Only teammates who can see this job (confidential + office scope).
      const allowed = new Set(
        (await getJobAudience({ jobId: app.job_id as string, dsoId }, admin)).map((a) => a.authUserId)
      );
      for (const m of (members ?? []).filter((x) => allowed.has(x.auth_user_id as string))) {
        const { data: auth } = await admin.auth.admin.getUserById(m.auth_user_id as string);
        const to = auth?.user?.email;
        if (!to) continue;
        await sendEmail({
          to,
          subject,
          template: "shared.interview_cancelled",
          relatedDsoId: dsoId,
          react: InterviewCancelled({
            recipientName: ((m.full_name as string | null) ?? "").split(/\s+/)[0] || null,
            audience: "employer",
            otherParty: (cand.full_name as string | null) ?? "the applicant",
            jobTitle,
            when: formatWhen(args.startAtIso, m.preferred_timezone as string | null),
            detailUrl: `${SITE_URL}/employer/applications/${args.applicationId}`,
          }),
        });
      }
      return;
    }

    const contact = await resolveCandidateContact(admin, app.candidate_id as string);
    if (!contact) return;
    const displayed = await getDisplayedDsoName({
      jobId: app.job_id as string,
      viewer: { role: "candidate", applicationId: args.applicationId },
    });
    await sendEmail({
      to: contact.email,
      subject,
      template: "shared.interview_cancelled",
      relatedDsoId: dsoId,
      relatedCandidateId: contact.candidateId,
      react: InterviewCancelled({
        recipientName:
          greetingFirstName(
            {
              first_name: cand.first_name as string | null,
              full_name: cand.full_name as string | null,
            },
            ""
          ) || null,
        audience: "candidate",
        otherParty: displayed.name || "the office",
        jobTitle,
        when: formatWhen(args.startAtIso, cand.preferred_timezone as string | null),
        detailUrl: candidateLink(contact, `/candidate/applications/${args.applicationId}`),
      }),
    });
  } catch (err) {
    console.warn("[interview-cancelled] notify failed", err);
  }
}
