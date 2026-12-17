/**
 * Background jobs check in here each time they start, so the Health page can
 * show one that quietly stopped. Never throws: a missed check-in must not
 * stop the job itself.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export interface BackgroundJob {
  key: string;
  label: string;
  /** Longest normal gap between runs, in hours, with room for GitHub delays. */
  maxGapHours: number;
  cadence: string;
}

export const BACKGROUND_JOBS: BackgroundJob[] = [
  { key: "founder-alerts", label: "Monitor and missed-email retry", maxGapHours: 1, cadence: "Every 5 minutes" },
  { key: "interview-reminders", label: "Interview reminders", maxGapHours: 3, cadence: "Every 30 minutes" },
  { key: "job-lifecycle", label: "Scheduled and expiring jobs", maxGapHours: 5, cadence: "Hourly" },
  { key: "job-alert-dispatch", label: "Job alerts to candidates", maxGapHours: 28, cadence: "Daily" },
  { key: "google-jobs-sync", label: "Google job listings", maxGapHours: 28, cadence: "Daily" },
  { key: "indexnow", label: "Bing and other search engines", maxGapHours: 28, cadence: "Daily" },
  { key: "hard-delete-accounts", label: "Deleted accounts cleanup", maxGapHours: 28, cadence: "Daily" },
  { key: "weekly-digest", label: "Weekly email to customers", maxGapHours: 172, cadence: "Mondays" },
];

export async function beat(key: string): Promise<void> {
  try {
    const admin = createSupabaseServiceRoleClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (admin as any)
      .from("ops_heartbeats")
      .upsert({ key, ran_at: new Date().toISOString() }, { onConflict: "key" });
  } catch (err) {
    console.warn("[heartbeat]", key, err);
  }
}
