/**
 * The jobs behind a candidate's OWN applications, whatever state they are in.
 * Candidates can only read live jobs under RLS, so without this a paused or
 * filled job showed up as "Job removed". Server-only (service role).
 *
 * Pass only job ids taken from applications the signed-in candidate owns.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export interface OwnApplicationJob {
  id: string;
  title: string;
  dso_id: string;
  role_category: string;
  employment_type: string;
  status: string;
  hide_stages_from_candidate: boolean | null;
}

export async function loadOwnApplicationJobs(jobIds: string[]): Promise<OwnApplicationJob[]> {
  if (jobIds.length === 0) return [];
  const { data, error } = await createSupabaseServiceRoleClient()
    .from("jobs")
    .select("id, title, dso_id, role_category, employment_type, status, hide_stages_from_candidate")
    .in("id", [...new Set(jobIds)])
    .is("deleted_at", null);
  if (error) console.error("[own-jobs] load failed", error.message);
  return (data ?? []) as unknown as OwnApplicationJob[];
}
