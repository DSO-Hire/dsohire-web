/**
 * Kill-switch notifier — emails Cam when a per-DSO or global kill
 * switch trips so a frozen feature is never silent.
 *
 * Throttled by an in-memory flag PER PROCESS so we don't blast 50
 * emails when 50 concurrent requests all hit the kill switch in the
 * same minute. For multi-instance Vercel serverless this is imperfect
 * (each instance has its own flag) but reduces volume by 90%+. Long-
 * term: write a row to a dedicated kill_switch_alerts table with a
 * unique (date, scope) constraint so the alert is truly fire-once.
 *
 * Always fire-and-forget from caller — but AWAITED here so it
 * actually delivers (per the Vercel serverless gotcha rule).
 */

import { killSwitchAlert } from "@/emails/admin/internal-alerts";
import { sendEmail } from "@/lib/email/send";
import { allFounderInboxes } from "@/lib/founder-alerts/recipients";

const RECENT_ALERTS: Map<string, number> = new Map();
const ALERT_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes

interface AlertInput {
  scope: "per_dso" | "global";
  dsoId?: string | null;
  perDsoCents?: number;
  globalCents?: number;
  triggeringAuthUserId?: string;
}

export async function notifyKillSwitchTripped(input: AlertInput): Promise<void> {
  const key = input.scope === "per_dso" ? `dso:${input.dsoId ?? "unknown"}` : "global";
  const lastSent = RECENT_ALERTS.get(key);
  const now = Date.now();
  if (lastSent && now - lastSent < ALERT_COOLDOWN_MS) {
    return;
  }
  RECENT_ALERTS.set(key, now);

  const subject =
    input.scope === "global"
      ? `🚨 [URGENT] Global Claude support kill switch tripped — $${centsToDollars(input.globalCents ?? 0)} today`
      : `⚠ Per-DSO Claude kill switch tripped — DSO ${input.dsoId} — $${centsToDollars(input.perDsoCents ?? 0)} today`;

  const rows = [
    { label: "Scope", value: input.scope },
    { label: "DSO id", value: input.dsoId },
    {
      label: "Per-DSO spend today",
      value: input.perDsoCents !== undefined ? `$${centsToDollars(input.perDsoCents)}` : null,
    },
    {
      label: "Global spend today",
      value: input.globalCents !== undefined ? `$${centsToDollars(input.globalCents)}` : null,
    },
    { label: "Triggered by user", value: input.triggeringAuthUserId },
  ];
  const paragraphs = [
    "AI support is now frozen for the affected scope until the day resets at 00:00 UTC (or manually unfrozen).",
    "Investigate via the claude_usage_log table — sort by cost_cents DESC to find the heaviest hitters.",
  ];
  const text = [
    subject,
    ...rows.filter((r) => r.value).map((r) => `${r.label}: ${r.value}`),
    ...paragraphs,
  ].join("\n");

  await sendEmail({
    to: allFounderInboxes(),
    subject,
    template: "support.kill_switch_alert",
    text,
    react: killSwitchAlert({ subject, rows, paragraphs }),
    relatedDsoId: input.dsoId ?? null,
  });
}

function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}
