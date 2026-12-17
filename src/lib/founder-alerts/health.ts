/**
 * Queues a founder alert for any application step that silently failed to
 * reach the other side. The checks live in check_application_health()
 * (migration 20261217230000): statuses and timestamps only. No message text,
 * names, emails, answers or resumes are read into an alert.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export async function checkApplicationHealth(): Promise<{ queued: number | null }> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (createSupabaseServiceRoleClient() as any).rpc(
      "check_application_health"
    );
    if (error) throw new Error(error.message);
    return { queued: Number(data ?? 0) };
  } catch (err) {
    console.error("[health] check failed", err);
    return { queued: null };
  }
}
