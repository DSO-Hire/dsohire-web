/**
 * Has each rejected person heard? Employer-only, server-only: pass ids the
 * signed-in teammate was already allowed to read. Someone told the job was
 * filled counts as told, so no one is nudged to reject them a second time.
 */

import { alreadyToldJobFilled } from "@/lib/jobs/fill-notice";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { tellState, type TellInfo } from "./rules";

export async function loadTellStates(rejectedIds: string[]): Promise<Map<string, TellInfo>> {
  const out = new Map<string, TellInfo>();
  if (rejectedIds.length === 0) return out;
  const admin = createSupabaseServiceRoleClient();
  const [choices, fills] = await Promise.all([
    admin
      .from("candidate_notices")
      .select("application_id, choice, message, send_at, told_at")
      .eq("kind", "rejection")
      .in("application_id", rejectedIds),
    admin
      .from("job_fill_notices")
      .select("application_id, job_id, filled_at, notified_at")
      .in("application_id", rejectedIds)
      .not("notified_at", "is", null),
  ]);
  // Saying nothing beats a false "Not told yet".
  if (choices.error || fills.error) {
    console.error("[tell-states] load failed", choices.error?.message ?? fills.error?.message);
    return out;
  }
  const jobIds = [...new Set((fills.data ?? []).map((f) => f.job_id))];
  const { data: jobs } = jobIds.length
    ? await admin.from("jobs").select("id, status, filled_at").in("id", jobIds)
    : { data: [] };
  const jobById = new Map((jobs ?? []).map((j) => [j.id, j]));
  const toldFilled = new Map(
    (fills.data ?? [])
      .filter((f) => alreadyToldJobFilled(jobById.get(f.job_id) ?? null, f))
      .map((f) => [f.application_id, f.notified_at]),
  );
  const byApp = new Map((choices.data ?? []).map((c) => [c.application_id, c]));
  for (const id of rejectedIds) {
    const c = byApp.get(id);
    const state = tellState(c);
    if (state === "not_told" && toldFilled.has(id)) {
      out.set(id, { state: "told", how: "filled", at: toldFilled.get(id) ?? null });
    } else {
      out.set(id, {
        state,
        how: c?.choice === "email" ? "email" : c?.choice === "self" ? "self" : null,
        at: c?.told_at ?? c?.send_at ?? null,
      });
    }
  }
  return out;
}
