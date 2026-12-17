/** /admin/jobs: every real job on the platform and whether it's working. */

import type { Metadata } from "next";
import { requireSuperadmin } from "@/lib/admin/gate";
import { loadJobs } from "@/lib/admin/ops";
import { nowMs, plural } from "@/lib/admin/format";
import { JobRows } from "@/components/admin/job-rows";
import { Figures, LoadProblem, PageHead, Quiet, Section } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Jobs · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminJobs() {
  await requireSuperadmin("/admin/jobs");
  const jobs = await loadJobs();
  const now = nowMs();
  if (!jobs) return <><PageHead title="Jobs" /><LoadProblem what="jobs" /></>;

  const live = jobs.filter((j) => j.status === "active");
  const rest = jobs.filter((j) => j.status !== "active");
  const sum = (k: "views" | "starts" | "applications") => live.reduce((n, j) => n + j[k], 0);
  const [views, starts, applied] = [sum("views"), sum("starts"), sum("applications")];
  return (
    <>
      <PageHead title="Jobs">
        Viewers are real people in the US and Canada. Bots, our own visits and test jobs are left out.
      </PageHead>
      <Figures
        items={[
          { label: "Live jobs", value: String(live.length) },
          { label: "Looked", value: String(views) },
          { label: "Started applying", value: String(starts) },
          { label: "Applied", value: String(applied) },
          { label: "Nobody yet", value: String(live.filter((j) => j.applications === 0).length), note: "live jobs without an applicant" },
        ]}
      />
      <Section title="Live" className="mt-10">
        {live.length ? <JobRows jobs={live} now={now} /> : <Quiet>No live jobs right now.</Quiet>}
      </Section>
      {rest.length > 0 && (
        <Section title="Not live" className="mt-10" aside={plural(rest.length, "job")}>
          <JobRows jobs={rest} now={now} />
        </Section>
      )}
    </>
  );
}
