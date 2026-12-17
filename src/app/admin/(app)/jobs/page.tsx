/** /admin/jobs: every real job on the platform and whether it's working. */

import type { Metadata } from "next";
import { requireSuperadmin } from "@/lib/admin/gate";
import { nowMs } from "@/lib/admin/format";
import { loadJobs } from "@/lib/admin/ops";
import { JobsView } from "@/components/admin/views/jobs";

export const metadata: Metadata = { title: "Jobs · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminJobs() {
  await requireSuperadmin("/admin/jobs");
  return <JobsView jobs={await loadJobs()} now={nowMs()} />;
}
