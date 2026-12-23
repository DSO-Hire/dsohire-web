/**
 * Group and practice names a listing keeps from candidates, so an office's
 * own wording can be checked before it goes out. A name already in the job's
 * own title is public, so it doesn't count. Server-only; throws on a failed
 * lookup so callers refuse rather than leak.
 */

import { textNamesParent } from "@/lib/distribution/privacy";
import { getDisplayedDsoName } from "@/lib/dso/affiliation-display";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export async function loadHiddenNames(job: { id: string; title: string }): Promise<string[]> {
  const [shown, { data, error }] = await Promise.all([
    getDisplayedDsoName({ jobId: job.id, viewer: { role: "public" } }),
    createSupabaseServiceRoleClient()
      .from("job_locations")
      .select("location:dso_locations(name, anonymize_name)")
      .eq("job_id", job.id),
  ]);
  if (error) throw new Error(error.message);
  const practices = (data ?? []) as unknown as Array<{
    location: { name: string; anonymize_name: boolean | null } | null;
  }>;
  return [
    ...(shown.isCorporate ? [] : [shown.dsoName]),
    ...practices.flatMap((p) => (p.location?.anonymize_name ? [p.location.name] : [])),
  ].filter((name) => !textNamesParent(name, job.title));
}
