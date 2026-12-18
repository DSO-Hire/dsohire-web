/**
 * Tell the office when an applicant withdraws, so nobody preps for someone
 * who's gone. The applicant's private reasons are never included or even
 * read here. Server-only; never throws.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/send";
import { ApplicationWithdrawn } from "@/emails/employer/ApplicationWithdrawn";
import { getJobAudience } from "@/lib/notifications/job-audience";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export async function notifyApplicationWithdrawn(applicationId: string): Promise<void> {
  try {
    const admin = createSupabaseServiceRoleClient();
    const { data: app } = await admin
      .from("applications")
      .select("id, job_id, candidate_id")
      .eq("id", applicationId)
      .maybeSingle();
    if (!app) return;
    const [{ data: job }, { data: cand }] = await Promise.all([
      admin.from("jobs").select("title, dso_id").eq("id", app.job_id as string).maybeSingle(),
      admin.from("candidates").select("full_name").eq("id", app.candidate_id as string).maybeSingle(),
    ]);
    if (!job) return;
    const jobTitle = (job.title as string | null) ?? "your job";
    const applicant = (cand?.full_name as string | null) ?? "An applicant";

    // Teammates who can see this job (confidential + office scope).
    const members = (
      await getJobAudience({ jobId: app.job_id as string, dsoId: job.dso_id as string }, admin)
    ).map((m) => ({ auth_user_id: m.authUserId, full_name: m.fullName }));
    for (const m of members) {
      const { data: auth } = await admin.auth.admin.getUserById(m.auth_user_id as string);
      const to = auth?.user?.email;
      if (!to) continue;
      await sendEmail({
        to,
        subject: `${applicant} withdrew from ${jobTitle}`,
        template: "employer.application_withdrawn",
        relatedDsoId: job.dso_id as string,
        react: ApplicationWithdrawn({
          recipientName: ((m.full_name as string | null) ?? "").split(/\s+/)[0] || null,
          applicant,
          jobTitle,
          detailUrl: `${SITE_URL}/employer/applications/${applicationId}`,
        }),
      });
    }
  } catch (err) {
    console.warn("[application-withdrawn] notify failed", err);
  }
}
