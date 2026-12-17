/**
 * /admin/job/[id]: one job, how people find it, who applied, and links that
 * say where a click came from. Read-only: the words on a listing belong to
 * the customer. Views are audited.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { recordAdminAudit } from "@/lib/admin/audit";
import { isSuperadminEmail } from "@/lib/admin/gate";
import { age } from "@/lib/admin/attention";
import { nowMs, placeOf, plural, shortDate } from "@/lib/admin/format";
import { loadApplications, loadJob, type OpsJob } from "@/lib/admin/ops";
import { ApplicantRows } from "@/components/admin/applicant-rows";
import { CopyButton } from "@/components/admin/client";
import { Bars, Figures, LoadProblem, PageHead, Quiet, Section, Tag, TextLink } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Job · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export default async function AdminJob({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const founder = isSuperadminEmail(user?.email);
  const [job, applications] = await Promise.all([loadJob(id), founder ? loadApplications(id) : Promise.resolve([])]);
  if (!job) notFound();
  if (user) {
    await recordAdminAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "admin.account.viewed",
      targetType: "job",
      targetId: job.id,
      summary: `Viewed job ${job.id}`,
    });
  }

  const now = nowMs();
  const url = `${SITE_URL}/jobs/${job.id}`;
  const live = job.status === "active" && job.visibility === "public";
  const checks = findings(job);
  return (
    <>
      <PageHead
        title={job.title}
        actions={
          live && (
            <Button asChild size="sm">
              <a href={`/jobs/${job.id}`} target="_blank" rel="noreferrer">See the listing</a>
            </Button>
          )
        }
      >
        {[placeOf(job), job.dso_name].filter(Boolean).join(", ")}.{" "}
        {job.posted_at ? `Posted ${age(job.posted_at, now)} ago.` : "Not posted yet."}
        {job.status !== "active" && <> <Tag>{job.status}</Tag></>}
      </PageHead>

      <Figures
        items={[
          { label: "Looked", value: String(job.views), note: `${job.views7} in the last 7 days` },
          { label: "Started applying", value: String(job.starts) },
          { label: "Applied", value: String(job.applications) },
          {
            label: "Latest applicant",
            value: job.last_application_at ? shortDate(job.last_application_at) : "None yet",
          },
        ]}
      />

      <div className="mt-10 grid gap-10 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Section title="Applicants">
          {!applications ? (
            <LoadProblem what="applicants" />
          ) : applications.length ? (
            <ApplicantRows rows={applications} now={now} showJob={false} />
          ) : (
            <Quiet>Nobody has applied yet. {job.views > 0 ? `${plural(job.views, "person", "people")} looked.` : "It needs more eyes first."}</Quiet>
          )}
        </Section>

        <div className="space-y-10">
          <Section title="Viewers, last 14 days">
            <div className="border border-[var(--rule-strong)] bg-card px-5 py-5">
              <Bars data={job.spark} className="h-20" label={`Viewers per day: ${job.spark.join(", ")}`} />
              {job.sources.length > 0 && (
                <ul className="mt-5 space-y-2 text-sm">
                  {job.sources.map((s) => (
                    <li key={s.source} className="flex justify-between gap-4">
                      <span className="text-slate-body">{s.source}</span>
                      <span className="font-bold text-ink tabular">{s.n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Section>

          {live && (
            <Section title="Share it">
              <div className="border border-[var(--rule-strong)] bg-card px-5 py-5">
                <p className="text-sm leading-relaxed text-slate-body">
                  Each link is tagged, so you&apos;ll see above which one people came from.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <CopyButton label="LinkedIn post" text={`${url}?source=linkedin-post`} />
                  <CopyButton label="LinkedIn message" text={`${url}?source=linkedin-message`} />
                  <CopyButton label="Text or email" text={`${url}?source=direct-share`} />
                  <CopyButton label="Facebook group" text={`${url}?source=facebook`} />
                </div>
              </div>
            </Section>
          )}

          {checks.length > 0 && (
            <Section title="Worth mentioning to them">
              <ul className="space-y-3 border border-[var(--rule-strong)] bg-card px-5 py-5 text-sm leading-relaxed text-slate-body">
                {checks.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </Section>
          )}

          <p>
            <TextLink href={`/admin/dso/${job.dso_id}`}>Open {job.dso_name}</TextLink>
          </p>
        </div>
      </div>
      <p className="sr-only">
        <Link href="/admin/jobs">Back to all jobs</Link>
      </p>
    </>
  );
}

function findings(j: OpsJob): string[] {
  const out: string[] = [];
  if (j.status !== "active") return out;
  if (!j.pay_shown) out.push("The listing doesn't show pay. Listings with pay do better in search and get more applicants.");
  if (!j.distribution_enabled) out.push("Sharing to job sites is turned off for this listing.");
  if (j.visibility !== "public") out.push("This listing isn't public, so job seekers can't find it.");
  if (j.starts >= 5 && j.applications === 0) {
    out.push(`${j.starts} people started and nobody finished. The questions may be asking too much up front.`);
  }
  return out;
}
