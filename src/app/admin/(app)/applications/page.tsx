/**
 * /admin/applications: every real application, grouped by whose move it is.
 * First names and statuses only. Message text, resumes and answers stay
 * between the applicant and the office.
 */

import type { Metadata } from "next";
import { requireSuperadmin } from "@/lib/admin/gate";
import { nowMs } from "@/lib/admin/format";
import { loadApplications } from "@/lib/admin/ops";
import { ApplicantsView } from "@/components/admin/views/applicants";

export const metadata: Metadata = { title: "Applicants · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminApplications() {
  await requireSuperadmin("/admin/applications");
  return <ApplicantsView rows={await loadApplications()} now={nowMs()} />;
}
