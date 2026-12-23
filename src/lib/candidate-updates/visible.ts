/**
 * What status may a candidate see? One answer for every candidate page and
 * the inbox: candidate_visible_kinds() in the database, built from things that
 * really happened to them (told, invited, sent a letter), never from the card.
 *
 * Server-only. Callers must already have checked the viewer owns these
 * applications.
 */

import type { StageKind } from "@/lib/applications/stages";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export interface VisibleStatus {
  kind: StageKind;
  /** When this status became true for the candidate. */
  since: string | null;
}

export async function candidateVisibleStatuses(ids: string[]): Promise<Map<string, VisibleStatus>> {
  const out = new Map<string, VisibleStatus>();
  if (ids.length === 0) return out;
  const { data, error } = await createSupabaseServiceRoleClient().rpc("candidate_visible_kinds", { p_ids: ids });
  // On failure say the least: "Submitted" is always true.
  if (error) console.error("[visible-status] lookup failed", error.message);
  for (const row of data ?? []) {
    out.set(row.application_id, { kind: row.kind as StageKind, since: row.since });
  }
  for (const id of ids) if (!out.has(id)) out.set(id, { kind: "open", since: null });
  return out;
}
