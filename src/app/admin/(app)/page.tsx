/**
 * /admin: the one page to open in the morning.
 *
 * In order: how far to the goal, what needs you, who to contact, how the
 * jobs are doing, what just happened. Real customers only.
 */

import type { Metadata } from "next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSuperadminEmail } from "@/lib/admin/gate";
import {
  loadActivity,
  loadApplications,
  loadCustomers,
  loadGoals,
  loadHealth,
  loadJobs,
  loadPulse,
} from "@/lib/admin/ops";
import { nowMs } from "@/lib/admin/format";
import { loadSales } from "@/lib/admin/sales";
import { PageHead } from "@/components/admin/ui";
import { TodayView } from "@/components/admin/views/today";

export const metadata: Metadata = { title: "Today · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminToday() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isSuperadminEmail(user?.email)) {
    return (
      <PageHead title="Admin">
        Pick a page from the menu. Business numbers are only shown to the founder.
      </PageHead>
    );
  }

  const now = nowMs();
  const [customers, jobs, applications, pulse, activity, health, goals, sales] = await Promise.all([
    loadCustomers(),
    loadJobs(),
    loadApplications(),
    loadPulse(),
    loadActivity(14),
    loadHealth(),
    loadGoals(),
    loadSales(now),
  ]);

  return (
    <TodayView
      {...{ customers, jobs, applications, pulse, activity, health, goals, sales, now }}
    />
  );
}
