/**
 * FounderAlert — the real-time alert Cam gets for sign-ups, payments, new
 * jobs, applications and broken journeys. Founder-only, never a customer.
 *
 * Built from the same plain-text body the alert formatter produces, so the
 * wording lives in one place (src/lib/founder-alerts/format.ts): any
 * "Label: https://..." line becomes a button instead of a raw link, which
 * also keeps mail filters that rewrite links from turning the body into a
 * wall of URL.
 */

import { Text } from "@react-email/components";
import { Layout } from "../components/Layout";
import { Action, Quote, StatusLabel, SummaryCard, type SummaryRow } from "../components/kit";
import { brand } from "../lib/brand";

export interface FounderAlertLink {
  label: string;
  url: string;
  /** Exact link text. Defaults to "Open the account" and the like. */
  button?: string;
}

export interface FounderAlertProps {
  /** Short status word, e.g. "Application", "Paid". */
  eyebrow: string;
  paragraphs: string[];
  links: FounderAlertLink[];
  /** Pre-formatted, e.g. "Dec 17, 2026, 1:21 PM CT". */
  when: string;
  /** Raw details for events the formatter doesn't know; shown monospaced. */
  details?: string | null;
  /** Label and value lines under the headline. Empty values are skipped. */
  rows?: SummaryRow[];
  /** Someone else's words, shown exactly as written. Never parsed for links. */
  quote?: string | null;
  /** Forces the red label. By default it follows the eyebrow's wording. */
  tone?: "default" | "alert";
  /** Inbox preview line. Defaults to the first paragraph. */
  preview?: string;
}

const LINK_LINE = /^([A-Za-z][A-Za-z ]{0,40}):\s+(https?:\/\/\S+)$/;

/** Split the formatter's plain text into paragraphs and labelled links. */
export function parseAlertText(text: string): { paragraphs: string[]; links: FounderAlertLink[]; details: string | null } {
  const paragraphs: string[] = [];
  const links: FounderAlertLink[] = [];
  const blocks = text.split(/\n\s*\n/);
  let details: string | null = null;
  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("{")) {
      details = trimmed;
      continue;
    }
    const rest: string[] = [];
    for (const line of trimmed.split("\n")) {
      const m = line.trim().match(LINK_LINE);
      if (m) links.push({ label: m[1], url: m[2] });
      else if (line.trim()) rest.push(line.trim());
    }
    if (rest.length) paragraphs.push(rest.join("\n"));
  }
  return { paragraphs, links, details };
}

function buttonLabel({ label, button }: FounderAlertLink): string {
  if (button) return button;
  const l = label.toLowerCase();
  if (l.includes("listing")) return "View the listing";
  if (l === "account") return "Open the account";
  return `Open ${l}`;
}

export function FounderAlert({ eyebrow, paragraphs, links, when, details, rows, quote, tone, preview }: FounderAlertProps) {
  const [primary, ...others] = links;
  const [lead, ...rest] = paragraphs;
  const broken = tone ? tone === "alert" : /broken|fail/i.test(eyebrow);
  return (
    <Layout audience="founder" previewText={preview ?? lead ?? eyebrow} reason={`Founder alert · ${when}`}>
      <StatusLabel align="left" tone={broken ? "alert" : "default"}>{eyebrow}</StatusLabel>
      {lead && <Text className="dh-ink" style={leadStyle}>{lead}</Text>}
      {rows && <SummaryCard rows={rows} />}
      {quote && <Quote>{quote}</Quote>}
      {rest.map((p, i) => (
        <Text key={i} className="dh-slate" style={body}>
          {p}
        </Text>
      ))}
      {details && <Text className="dh-inset dh-slate" style={pre}>{details}</Text>}
      {primary && (
        <Action
          href={primary.url}
          label={buttonLabel(primary)}
          secondary={others[0] ? { href: others[0].url, label: buttonLabel(others[0]) } : undefined}
        />
      )}
      {others.length > 1 && (
        <Text className="dh-slate" style={secondary}>
          {others.slice(1).map((o, i) => (
            <span key={o.url}>
              {i > 0 && " · "}
              <a href={o.url} className="dh-accent" style={link}>
                {buttonLabel(o)}
              </a>
            </span>
          ))}
        </Text>
      )}
    </Layout>
  );
}

FounderAlert.PreviewProps = {
  eyebrow: "Application",
  paragraphs: [
    "New application for Front Desk Coordinator at Secure Dentures and Implants (Tulsa, OK).",
    "Guest applicant. Resume attached. PracticeFit not taken yet.",
  ],
  links: [
    { label: "Listing", url: "https://dsohire.com/jobs/preview" },
    { label: "Account", url: "https://dsohire.com/admin" },
  ],
  when: "Dec 18, 2026, 10:41 AM CT",
} satisfies FounderAlertProps;

const leadStyle = { fontSize: "19px", lineHeight: "27px", fontWeight: 600, color: brand.ink, margin: "0 0 12px", whiteSpace: "pre-line" as const };
const body = { fontSize: "15px", lineHeight: "23px", color: brand.slate, margin: "0 0 12px", whiteSpace: "pre-line" as const };
const pre = { fontFamily: "Menlo, Consolas, monospace", fontSize: "12px", lineHeight: "18px", color: brand.slate, whiteSpace: "pre-wrap" as const, backgroundColor: brand.cream, border: `1px solid ${brand.hairline}`, padding: "12px", margin: "12px 0 20px" };
const secondary = { fontSize: "14px", margin: "12px 0 0" };
const link = { color: brand.heritageDeep, fontWeight: 500, textDecoration: "underline" };
