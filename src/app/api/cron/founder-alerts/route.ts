/**
 * /api/cron/founder-alerts — safety-net sweep for the founder alerts outbox.
 *
 * Hot paths flush instantly with after(); this catches anything they miss
 * (scheduled job publishes, a flush that died mid-send). Pinged every 5
 * minutes by .github/workflows/founder-alerts.yml because Vercel Hobby only
 * allows daily crons.
 *
 * The same sweep guards the applicant/employer conversation: it re-sends any
 * message email that never went out, sends any settled candidate update the
 * database's own timer missed, and raises a BROKEN alert when a step in
 * an application didn't reach the other side.
 */

import { NextResponse } from "next/server";
import { beat } from "@/lib/admin/heartbeat";
import { runCandidateUpdates } from "@/lib/candidate-updates/run";
import { flushFounderAlerts } from "@/lib/founder-alerts/flush";
import { checkApplicationHealth } from "@/lib/founder-alerts/health";
import { retryMissedMessageEmails } from "@/lib/messages/notify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const expected = `Bearer ${process.env.CRON_SECRET ?? ""}`;
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await beat("founder-alerts");
  // Order matters: repair first, then look for what's still broken, then tell
  // the founder. Each step handles its own errors.
  const messages = await retryMissedMessageEmails();
  const updates = await runCandidateUpdates();
  const health = await checkApplicationHealth();
  const alerts = await flushFounderAlerts();
  return NextResponse.json({ ...alerts, messages, updates, health });
}
