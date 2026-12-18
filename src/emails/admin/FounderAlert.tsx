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

import { Section, Text } from "@react-email/components";
import { Layout } from "../components/Layout";
import { PrimaryButton } from "../components/PrimaryButton";
import { brand } from "../lib/brand";

export interface FounderAlertLink {
  label: string;
  url: string;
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

function buttonLabel(label: string): string {
  const l = label.toLowerCase();
  if (l.includes("listing")) return "View the listing";
  if (l === "account") return "Open the account";
  return `Open ${l}`;
}

export function FounderAlert({ eyebrow, paragraphs, links, when, details }: FounderAlertProps) {
  const [primary, ...others] = links;
  return (
    <Layout previewText={paragraphs[0] ?? eyebrow}>
      <Text style={eyebrowStyle}>{eyebrow}</Text>
      {paragraphs.map((p, i) => (
        <Text key={i} style={i === 0 ? lead : body}>
          {p}
        </Text>
      ))}
      {details && <Text style={pre}>{details}</Text>}
      {primary && (
        <Section style={{ marginTop: "24px" }}>
          <PrimaryButton href={primary.url}>{buttonLabel(primary.label)}</PrimaryButton>
        </Section>
      )}
      {others.length > 0 && (
        <Text style={secondary}>
          {others.map((o, i) => (
            <span key={o.url}>
              {i > 0 && " · "}
              <a href={o.url} style={link}>
                {buttonLabel(o.label)}
              </a>
            </span>
          ))}
        </Text>
      )}
      <Text style={meta}>Founder alert · {when}</Text>
    </Layout>
  );
}

const font = "Manrope, -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const eyebrowStyle = {
  fontFamily: font,
  fontSize: "11px",
  fontWeight: 700,
  letterSpacing: "1.5px",
  textTransform: "uppercase" as const,
  color: brand.heritageDeep,
  margin: "0 0 10px",
};
const lead = { fontFamily: font, fontSize: "18px", lineHeight: "26px", fontWeight: 600, color: brand.ink, margin: "0 0 12px", whiteSpace: "pre-line" as const };
const body = { fontFamily: font, fontSize: "15px", lineHeight: "23px", color: brand.slate, margin: "0 0 12px", whiteSpace: "pre-line" as const };
const pre = { fontFamily: "Menlo, Consolas, monospace", fontSize: "12px", lineHeight: "18px", color: brand.slate, whiteSpace: "pre-wrap" as const, backgroundColor: brand.ivoryDeep, padding: "12px", margin: "12px 0" };
const secondary = { fontFamily: font, fontSize: "14px", margin: "16px 0 0" };
const link = { color: brand.heritageDeep, fontWeight: 600, textDecoration: "underline" };
const meta = { fontFamily: font, fontSize: "12px", color: brand.slateMeta, margin: "28px 0 0" };
