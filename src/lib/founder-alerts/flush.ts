/**
 * Sends pending founder alerts (see migration 20261207150000_founder_alerts).
 *
 * Database triggers enqueue a row for each business moment; this claims the
 * pending rows atomically (skip-locked, so concurrent flushes never double
 * send) and delivers each one by:
 *   1. Email to FOUNDER_ALERT_EMAILS (comma-separated). Defaults to the
 *      eslingerdental.com inbox, because GoDaddy silently drops mail sent
 *      from dsohire.com to dsohire.com.
 *   2. Phone push via ntfy when NTFY_TOPIC is set (install the ntfy app and
 *      subscribe to the same topic). Keep the topic long and random: anyone
 *      who knows it can read the feed. NTFY_TOKEN is optional for a reserved
 *      topic; NTFY_SERVER defaults to https://ntfy.sh.
 *
 * Called with after() from the hot paths (Stripe webhook, sign-up, job
 * publish, apply) so alerts land within seconds, and every 5 minutes by
 * /api/cron/founder-alerts as the safety net. Never throws.
 */

import { after } from "next/server";
import { FounderAlert, parseAlertText } from "@/emails/admin/FounderAlert";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/send";
import { formatFounderAlert, type FounderAlertRow, type FormattedAlert } from "./format";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export function founderAlertEmails(): string[] {
  const list = (process.env.FOUNDER_ALERT_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : ["cameron@eslingerdental.com"];
}

export interface FlushReport {
  claimed: number;
  sent: number;
  failed: number;
}

export async function flushFounderAlerts(): Promise<FlushReport> {
  const report: FlushReport = { claimed: 0, sent: 0, failed: 0 };
  try {
    const supabase = createSupabaseServiceRoleClient();
    const { data, error } = await supabase.rpc("claim_founder_alerts", { p_limit: 25 });
    if (error) {
      console.error("[founder-alerts] claim failed", error);
      return report;
    }
    const rows = (data ?? []) as unknown as FounderAlertRow[];
    report.claimed = rows.length;

    for (const row of rows) {
      const alert = formatFounderAlert(row, SITE_URL);
      const [emailErr, pushErr] = await Promise.all([sendAlertEmail(alert, row), sendPush(alert)]);
      // Email is the record; push is best effort. Mark sent when email works.
      if (!emailErr) {
        report.sent++;
        await supabase
          .from("founder_alerts")
          .update({ sent_at: new Date().toISOString(), last_error: pushErr })
          .eq("id", row.id);
      } else {
        report.failed++;
        // Release the claim so the next flush retries (attempts caps it at 5).
        await supabase
          .from("founder_alerts")
          .update({ claimed_at: null, last_error: emailErr })
          .eq("id", row.id);
      }
    }
  } catch (err) {
    console.error("[founder-alerts] flush failed", err);
  }
  return report;
}

/** "APPLICATION: Dental Assistant at X" -> "Application". */
function alertEyebrow(subject: string): string {
  const head = subject.includes(":") ? subject.split(":")[0] : "Alert";
  return head.charAt(0) + head.slice(1).toLowerCase();
}

async function sendAlertEmail(alert: FormattedAlert, row: FounderAlertRow): Promise<string | null> {
  const when = new Date(row.created_at).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  try {
    const res = await sendEmail({
      to: founderAlertEmails(),
      subject: alert.subject,
      template: `internal.founder_alert.${row.kind}`,
      text: `${alert.text}\n\n—\nDSO Hire founder alert · ${when} CT`,
      react: FounderAlert({
        eyebrow: alertEyebrow(alert.subject),
        ...parseAlertText(alert.text),
        when: `${when} CT`,
      }),
      relatedDsoId: row.dso_id,
    });
    return res.ok ? null : (res.error ?? "email send failed");
  } catch (err) {
    return err instanceof Error ? err.message : "email send threw";
  }
}

async function sendPush(alert: FormattedAlert): Promise<string | null> {
  const topic = process.env.NTFY_TOPIC?.trim();
  if (!topic) return null;
  const server = (process.env.NTFY_SERVER ?? "https://ntfy.sh").replace(/\/$/, "");
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (process.env.NTFY_TOKEN) headers.Authorization = `Bearer ${process.env.NTFY_TOKEN}`;
    const res = await fetch(server, {
      method: "POST",
      headers,
      body: JSON.stringify({
        topic,
        title: alert.pushTitle,
        message: alert.pushMessage,
        priority: alert.priority,
        tags: alert.tags,
        click: alert.url,
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? null : `push ${res.status}`;
  } catch (err) {
    return err instanceof Error ? `push: ${err.message}` : "push threw";
  }
}

/**
 * Register a flush to run after the response (next/server after()). Safe to
 * call from any server action or route; a no-op outside a request scope,
 * where the 5-minute sweep picks the alert up instead.
 */
export function scheduleFounderAlertFlush(): void {
  try {
    after(() => flushFounderAlerts());
  } catch {
    // Outside a request scope. The cron sweep will deliver it.
  }
}
