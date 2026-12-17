/**
 * Tell the office when an applicant withdraws, so nobody preps for someone
 * who's gone. The applicant's private reasons are never included or even
 * read here. Server-only; never throws.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/send";
import { ApplicationWithdrawn } from "@/emails/employer/ApplicationWithdrawn";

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

    const { data: members } = await admin
      .from("dso_users")
      .select("auth_user_id, full_name")
      .eq("dso_id", job.dso_id as string)
      .in("role", ["owner", "admin", "recruiter", "hiring_manager"]);
    for (const m of members ?? []) {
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
