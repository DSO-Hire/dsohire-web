/**
 * /api/cron/founder-alerts — safety-net sweep for the founder alerts outbox.
 *
 * Hot paths flush instantly with after(); this catches anything they miss
 * (scheduled job publishes, a flush that died mid-send). Pinged every 5
 * minutes by .github/workflows/founder-alerts.yml because Vercel Hobby only
 * allows daily crons.
 */

import { NextResponse } from "next/server";
import { flushFounderAlerts } from "@/lib/founder-alerts/flush";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const expected = `Bearer ${process.env.CRON_SECRET ?? ""}`;
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const report = await flushFounderAlerts();
  return NextResponse.json(report);
}
