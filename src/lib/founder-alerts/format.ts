/**
 * Turns a founder_alerts row into the words Cam sees: an email subject +
 * body and a short phone-push title/message. Pure, so it is unit-tested.
 *
 * Subjects lead with a status word Cam can scan in an inbox ("PAID",
 * "CANCEL"), and the money events get the loudest push priority.
 */

export type FounderAlertKind =
  | "dso_signup"
  | "subscription_started"
  | "subscription_tier_changed"
  | "subscription_cancel_scheduled"
  | "subscription_canceled"
  | "payment_failed"
  | "job_posted"
  | "application"
  | "broken";

export interface FounderAlertRow {
  id: string;
  kind: string;
  dso_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface FormattedAlert {
  subject: string;
  text: string;
  pushTitle: string;
  pushMessage: string;
  /** ntfy priority: 5 = urgent (breaks through), 3 = default, 2 = low. */
  priority: 1 | 2 | 3 | 4 | 5;
  /** ntfy emoji shortcodes shown on the notification. */
  tags: string[];
  url: string;
}

const TIER_LABELS: Record<string, string> = {
  solo: "Solo",
  starter: "Starter",
  growth: "Growth",
  scale: "Scale",
  enterprise: "Enterprise",
};

const BROKEN_LABELS: Record<string, string> = {
  applicant_confirmation: "An applicant never got their confirmation email.",
  employer_notice: "The office never got the email about a new application.",
  message_to_candidate: "The office sent a message, but the applicant was never emailed about it.",
  message_to_employer: "An applicant sent a message, but the office was never emailed about it.",
  interview_offer: "The office offered interview times, but the applicant was never emailed.",
  email_failed: "An email to one side of an application bounced or failed.",
  resume_missing: "An application lists a resume, but the file isn't there.",
};

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function tier(v: unknown): string {
  const s = str(v);
  return s ? (TIER_LABELS[s] ?? s) : "unknown plan";
}

export function formatFounderAlert(row: FounderAlertRow, siteUrl: string): FormattedAlert {
  const p = row.payload ?? {};
  const dso = str(p.dso_name) ?? "A DSO";
  const dsoUrl = row.dso_id ? `${siteUrl}/admin/dso/${row.dso_id}` : `${siteUrl}/admin`;
  const jobUrl = str(p.job_id) ? `${siteUrl}/jobs/${p.job_id}` : dsoUrl;

  switch (row.kind as FounderAlertKind) {
    case "subscription_started": {
      const t = tier(p.tier);
      const trial = p.status === "trialing" ? " (trial)" : "";
      return {
        subject: `PAID: ${dso} subscribed to ${t}${trial}`,
        text: lines(
          `${dso} just started a ${t} subscription${trial}.`,
          "",
          `Account: ${dsoUrl}`,
          "Worth a personal welcome while it's fresh."
        ),
        pushTitle: `New paid DSO: ${t}`,
        pushMessage: `${dso} just subscribed${trial}.`,
        priority: 5,
        tags: ["moneybag", "tada"],
        url: dsoUrl,
      };
    }
    case "subscription_tier_changed": {
      return {
        subject: `PLAN CHANGE: ${dso} moved ${tier(p.from_tier)} to ${tier(p.tier)}`,
        text: lines(`${dso} changed plans: ${tier(p.from_tier)} to ${tier(p.tier)}.`, "", `Account: ${dsoUrl}`),
        pushTitle: "Plan change",
        pushMessage: `${dso}: ${tier(p.from_tier)} to ${tier(p.tier)}`,
        priority: 4,
        tags: ["arrows_counterclockwise"],
        url: dsoUrl,
      };
    }
    case "subscription_cancel_scheduled": {
      const end = str(p.period_end);
      const endLabel = end ? new Date(end).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "period end";
      return {
        subject: `CANCEL: ${dso} scheduled cancellation (${tier(p.tier)})`,
        text: lines(
          `${dso} turned off renewal on their ${tier(p.tier)} plan. Access ends ${endLabel}.`,
          "",
          `Account: ${dsoUrl}`,
          "There's still time to call them before it ends."
        ),
        pushTitle: "Cancellation scheduled",
        pushMessage: `${dso} (${tier(p.tier)}) ends ${endLabel}`,
        priority: 5,
        tags: ["warning"],
        url: dsoUrl,
      };
    }
    case "subscription_canceled":
      return {
        subject: `CANCELED: ${dso} subscription ended (${tier(p.tier)})`,
        text: lines(`${dso}'s ${tier(p.tier)} subscription is now canceled.`, "", `Account: ${dsoUrl}`),
        pushTitle: "Subscription ended",
        pushMessage: `${dso} (${tier(p.tier)})`,
        priority: 4,
        tags: ["x"],
        url: dsoUrl,
      };
    case "payment_failed":
      return {
        subject: `PAYMENT FAILED: ${dso} (${tier(p.tier)})`,
        text: lines(
          `Stripe couldn't collect from ${dso}. Their subscription is now ${str(p.status) ?? "past due"}.`,
          "",
          `Account: ${dsoUrl}`,
          "Stripe retries on its own, but a heads-up email to them helps."
        ),
        pushTitle: "Payment failed",
        pushMessage: `${dso} (${tier(p.tier)})`,
        priority: 4,
        tags: ["credit_card", "warning"],
        url: dsoUrl,
      };
    case "dso_signup": {
      const where = [str(p.city), str(p.state)].filter(Boolean).join(", ");
      const practices = typeof p.practice_count === "number" ? `${p.practice_count} practice${p.practice_count === 1 ? "" : "s"}` : null;
      const detail = [where, practices].filter(Boolean).join(" · ");
      const via = [str(p.channel), str(p.source)].filter(Boolean).join(" / ");
      return {
        subject: `NEW SIGN-UP: ${dso}${detail ? ` (${detail})` : ""}`,
        text: lines(
          `${dso} just created an employer account.`,
          detail ? `Details: ${detail}` : null,
          via ? `Came from: ${via}` : null,
          "",
          "They haven't paid yet. You'll get a PAID alert if they subscribe.",
          `Account: ${dsoUrl}`
        ),
        pushTitle: "New DSO sign-up",
        pushMessage: detail ? `${dso} · ${detail}` : dso,
        priority: 4,
        tags: ["wave"],
        url: dsoUrl,
      };
    }
    case "job_posted": {
      const title = str(p.title) ?? "a job";
      return {
        subject: `JOB LIVE: ${title} at ${dso}`,
        text: lines(`${dso} published "${title}".`, "", `Public listing: ${jobUrl}`, `Account: ${dsoUrl}`),
        pushTitle: "Job posted",
        pushMessage: `${pushJobTitle(p, title)} · ${dso}`,
        priority: 3,
        tags: ["clipboard"],
        url: jobUrl,
      };
    }
    case "application": {
      const title = str(p.title) ?? "a job";
      return {
        subject: `APPLICATION: ${title} at ${dso}`,
        text: lines(`Someone applied to "${title}" at ${dso}.`, "", `Listing: ${jobUrl}`, `Account: ${dsoUrl}`),
        pushTitle: "New application",
        pushMessage: `${pushJobTitle(p, title)} · ${dso}`,
        priority: 3,
        tags: ["inbox_tray"],
        url: jobUrl,
      };
    }
    case "broken": {
      if (str(p.check) === "account_deletion") {
        const text =
          "Someone's account passed its 30 days and their profile was erased, but their login wouldn't delete. Their email address is still in our sign-in system.";
        return {
          subject: "BROKEN: an account deletion didn't finish",
          text,
          pushTitle: "Something broke",
          pushMessage: "An account deletion didn't finish.",
          priority: 5,
          tags: ["rotating_light"],
          url: `${siteUrl}/admin/health`,
        };
      }
      const title = str(p.title) ?? "a job";
      const problem = BROKEN_LABELS[str(p.check) ?? ""] ?? "A step in an application didn't go through.";
      return {
        subject: `BROKEN: ${title} at ${dso}`,
        text: lines(
          problem,
          "",
          `Job: "${title}" at ${dso}`,
          `Application reference: ${str(p.application_id) ?? "n/a"}`,
          `Account: ${dsoUrl}`,
          "",
          "No applicant details are included here on purpose."
        ),
        pushTitle: "Something broke",
        pushMessage: `${problem} ${pushJobTitle(p, title)} · ${dso}`,
        priority: 5,
        tags: ["rotating_light"],
        url: dsoUrl,
      };
    }
    default:
      return {
        subject: `DSO Hire alert: ${row.kind}`,
        // Field names only: a future trigger's payload must not be forwarded
        // wholesale into an email.
        text: lines(`Event: ${row.kind}`, `DSO: ${dso}`, "", `Fields: ${Object.keys(p).join(", ") || "none"}`),
        pushTitle: "DSO Hire",
        pushMessage: `${row.kind} · ${dso}`,
        priority: 3,
        tags: [],
        url: dsoUrl,
      };
  }
}

/**
 * Phone pushes go through a third-party server (ntfy), so a confidential
 * job is never named there. The email (to Cam's inbox) keeps the title.
 */
function pushJobTitle(p: Record<string, unknown>, title: string): string {
  return p.confidential === true ? "A confidential job" : title;
}

function lines(...parts: Array<string | null>): string {
  return parts.filter((l): l is string => l !== null).join("\n");
}
