/**
 * /api/cron/candidate-updates — sends settled "being reviewed" notes and the
 * rejection emails offices asked for.
 *
 * Woken by the database (pg_cron, once a minute, only when something is due).
 * It proves itself with a key the migration generated and keeps in
 * candidate_update_timer, readable only by the service role.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runCandidateUpdates } from "@/lib/candidate-updates/run";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const hash = (s: string) => createHash("sha256").update(s).digest();

export async function POST(request: Request) {
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (given.length < 32) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data } = await createSupabaseServiceRoleClient()
    .from("candidate_update_timer")
    .select("wake_key")
    .maybeSingle();
  if (!data?.wake_key || !timingSafeEqual(hash(given), hash(data.wake_key))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runCandidateUpdates();
  return NextResponse.json(result ?? { error: "run failed" }, { status: result ? 200 : 500 });
}
