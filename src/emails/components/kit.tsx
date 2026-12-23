/**
 * The building blocks every DSO Hire email is made of. Templates compose
 * these and never style text themselves, so all 33 emails read as one family.
 *
 * Order inside an email (all inside Layout's card):
 *   StatusLabel → Headline → Paragraph  (centered, the "what happened")
 *   SummaryCard                         (receipt rows, left-aligned)
 *   Action                              (full-width button)
 *   FinePrint → SignOff                 (centered, human close)
 */

import { Heading, Link, Section, Text } from "@react-email/components";
import { ReactNode } from "react";
import { brand } from "../lib/brand";
import { PrimaryButton } from "./PrimaryButton";

type Align = "center" | "left";

/** A small sentence-case word above the headline: "Interview booked". */
export function StatusLabel({
  children,
  tone = "default",
  align = "center",
}: {
  children: ReactNode;
  tone?: "default" | "neutral" | "alert";
  align?: Align;
}) {
  const color =
    tone === "alert" ? brand.alert : tone === "neutral" ? brand.slate : brand.heritageDeep;
  const tint = tone === "alert" ? "dh-alert" : tone === "neutral" ? "dh-slate" : "dh-accent";
  return <Text className={tint} style={{ ...statusLabel, color, textAlign: align }}>{children}</Text>;
}

/** The one headline. Says the specific thing, warmly. */
export function Headline({ children, align = "center" }: { children: ReactNode; align?: Align }) {
  return (
    <Heading as="h1" className="dh-ink" style={{ ...headline, textAlign: align }}>
      {children}
    </Heading>
  );
}

export function Paragraph({
  children,
  muted = false,
  align = "center",
}: {
  children: ReactNode;
  muted?: boolean;
  align?: Align;
}) {
  // Left-aligned paragraphs are someone's letter (a DSO's message): full
  // width, ink color. Centered ones are our short summary line.
  const base = muted ? paragraphMuted : paragraph;
  const style =
    align === "left"
      ? { ...base, color: brand.ink, maxWidth: "none", margin: "0 0 14px", textAlign: align }
      : { ...base, textAlign: align };
  return <Text className={align === "left" ? "dh-ink" : "dh-slate"} style={style}>{children}</Text>;
}

export function Strong({ children }: { children: ReactNode }) {
  return <strong className="dh-ink" style={strong}>{children}</strong>;
}

export interface SummaryRow {
  label: string;
  value: ReactNode;
}

/**
 * Receipt-style rows: a hairline above, between and below, no box (the email
 * is already on a card). Rows with no value are skipped.
 */
export function SummaryCard({ rows }: { rows: SummaryRow[] }) {
  const shown = rows.filter(
    (r) => r.value !== null && r.value !== undefined && r.value !== "",
  );
  if (shown.length === 0) return null;
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} className="dh-line" style={rowsTable}>
      <tbody>
        {shown.map((row) => (
          <tr key={row.label}>
            <td className="dh-label dh-line dh-slate" style={rowLabel}>
              {row.label}
            </td>
            <td className="dh-line dh-ink" style={rowValue}>{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The primary button, full width, with an optional quiet link underneath. */
export function Action({
  href,
  label,
  secondary,
}: {
  href: string;
  label: string;
  secondary?: { href: string; label: string };
}) {
  return (
    <Section style={actionWrap}>
      <PrimaryButton href={href} fullWidth>
        {label}
      </PrimaryButton>
      {secondary && (
        <Text style={secondaryText}>
          <Link href={secondary.href} className="dh-accent" style={secondaryLink}>
            {secondary.label}
          </Link>
        </Text>
      )}
    </Section>
  );
}

export interface ListItem {
  title: string;
  href?: string;
  meta?: string | null;
}

/**
 * A stacked list (jobs in an alert, items in a digest): bold title, optional
 * link, one muted meta line, hairlines between. Left-aligned.
 */
export function ItemList({ items }: { items: ListItem[] }) {
  if (items.length === 0) return null;
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} className="dh-line" style={rowsTable}>
      <tbody>
        {items.map((item, i) => (
          <tr key={`${item.title}-${i}`}>
            <td className="dh-line" style={listCell}>
              <Text className="dh-ink" style={listTitle}>
                {item.href ? (
                  <Link href={item.href} className="dh-ink" style={listTitleLink}>
                    {item.title}
                  </Link>
                ) : (
                  item.title
                )}
              </Text>
              {item.meta && <Text className="dh-slate" style={listMeta}>{item.meta}</Text>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface Stat {
  label: string;
  value: ReactNode;
  note?: string;
}

/**
 * Two to four numbers side by side, built as one table row so Outlook keeps
 * them in a line. Numbers use tabular figures.
 */
export function StatRow({ stats }: { stats: Stat[] }) {
  const width = `${Math.floor(100 / Math.max(stats.length, 1))}%`;
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} className="dh-line" style={statTable}>
      <tbody>
        <tr>
          {stats.map((s, i) => (
            <td key={s.label} width={width} className="dh-line" style={{ ...statCell, ...(i > 0 ? statDivider : null) }}>
              <Text className="dh-ink" style={statValue}>{s.value}</Text>
              <Text className="dh-slate" style={statLabel}>{s.label}</Text>
              {s.note && <Text className="dh-slate" style={statNote}>{s.note}</Text>}
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

/** A small left-aligned heading for a group inside a digest. */
export function SectionHeading({ children }: { children: ReactNode }) {
  return <Text className="dh-ink" style={sectionHeading}>{children}</Text>;
}

/**
 * Someone's own words (a message excerpt), shown exactly as written with a
 * thin heritage rule on the left. Never rephrase what goes in here.
 */
export function Quote({ children, from }: { children: ReactNode; from?: string }) {
  return (
    <Section className="dh-quote" style={quoteWrap}>
      <Text className="dh-ink" style={quoteText}>{children}</Text>
      {from && <Text className="dh-slate" style={quoteFrom}>{from}</Text>}
    </Section>
  );
}

/**
 * A document someone else wrote (an offer letter), as sanitized HTML: shown
 * exactly as written inside a hairline frame, left-aligned.
 */
export function DocumentBody({ html }: { html: string }) {
  return (
    <Section className="dh-inset" style={documentWrap}>
      <div className="dh-html" style={documentInner} dangerouslySetInnerHTML={{ __html: html }} />
    </Section>
  );
}

/** A one-time code, large and spaced so it reads and copies cleanly. */
export function CodeBlock({ code }: { code: string }) {
  return <Text className="dh-inset dh-ink" style={codeBlock}>{code}</Text>;
}

/** Small closing note under the action: reply instructions, timing. */
export function FinePrint({ children }: { children: ReactNode }) {
  return <Text className="dh-slate" style={finePrint}>{children}</Text>;
}

/** A human close: "Good luck," / "The DSO Hire team". */
export function SignOff({ line, from = "The DSO Hire team" }: { line: string; from?: string }) {
  return (
    <Text className="dh-ink" style={signOff}>
      {line}
      <br />
      <span className="dh-slate" style={signOffFrom}>{from}</span>
    </Text>
  );
}

export function InlineLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="dh-accent" style={inlineLink}>
      {children}
    </Link>
  );
}

/* ───────── styles ───────── */

const statusLabel = {
  fontSize: "13px",
  lineHeight: "18px",
  fontWeight: 600,
  margin: "0 0 12px",
};

const headline = {
  color: brand.ink,
  fontSize: "28px",
  lineHeight: "34px",
  fontWeight: 700,
  letterSpacing: "-0.4px",
  margin: "0 0 14px",
};

const paragraph = {
  color: brand.slate,
  fontSize: "16px",
  lineHeight: "26px",
  margin: "0 auto 8px",
  maxWidth: "420px",
};

const paragraphMuted = { ...paragraph };

const strong = { fontWeight: 600, color: brand.ink };

const rowsTable = {
  margin: "28px 0 28px",
  borderTop: `1px solid ${brand.hairline}`,
};

const rowLabel = {
  width: "112px",
  padding: "14px 0",
  borderBottom: `1px solid ${brand.hairline}`,
  color: brand.slate,
  fontSize: "14px",
  lineHeight: "20px",
  verticalAlign: "top" as const,
};

const rowValue = {
  padding: "14px 0 14px 12px",
  borderBottom: `1px solid ${brand.hairline}`,
  color: brand.ink,
  fontSize: "15px",
  lineHeight: "20px",
  fontWeight: 600,
  textAlign: "right" as const,
  verticalAlign: "top" as const,
  wordBreak: "break-word" as const,
};

const statTable = {
  margin: "28px 0 8px",
  borderTop: `1px solid ${brand.hairline}`,
  borderBottom: `1px solid ${brand.hairline}`,
};

const statCell = {
  padding: "18px 8px",
  textAlign: "center" as const,
  verticalAlign: "top" as const,
};

const statDivider = { borderLeft: `1px solid ${brand.hairline}` };

const statValue = {
  color: brand.ink,
  fontSize: "28px",
  lineHeight: "32px",
  fontWeight: 700,
  fontVariantNumeric: "tabular-nums" as const,
  margin: 0,
};

const statLabel = {
  color: brand.slate,
  fontSize: "13px",
  lineHeight: "18px",
  margin: "6px 0 0",
};

const statNote = {
  color: brand.slate,
  fontSize: "12px",
  lineHeight: "16px",
  margin: "2px 0 0",
};

const listCell = {
  padding: "14px 0",
  borderBottom: `1px solid ${brand.hairline}`,
};

const listTitle = {
  color: brand.ink,
  fontSize: "16px",
  lineHeight: "22px",
  fontWeight: 600,
  margin: 0,
};

const listTitleLink = { color: brand.ink, textDecoration: "none" };

const listMeta = {
  color: brand.slate,
  fontSize: "14px",
  lineHeight: "20px",
  margin: "4px 0 0",
};

const sectionHeading = {
  color: brand.ink,
  fontSize: "15px",
  lineHeight: "20px",
  fontWeight: 700,
  textAlign: "left" as const,
  margin: "32px 0 0",
};

const codeBlock = {
  color: brand.ink,
  fontSize: "34px",
  lineHeight: "40px",
  fontWeight: 700,
  letterSpacing: "8px",
  fontVariantNumeric: "tabular-nums" as const,
  textAlign: "center" as const,
  backgroundColor: "#FFFFFF",
  border: `1px solid ${brand.hairline}`,
  padding: "18px 0",
  margin: "24px 0 8px",
};

const documentWrap = {
  border: `1px solid ${brand.hairline}`,
  backgroundColor: "#FFFFFF",
  padding: "24px",
  margin: "24px 0 28px",
};

const documentInner = {
  color: brand.ink,
  fontSize: "15px",
  lineHeight: "1.65",
  textAlign: "left" as const,
};

const quoteWrap = {
  borderLeft: `2px solid ${brand.heritage}`,
  padding: "2px 0 2px 16px",
  margin: "24px 0 28px",
};

const quoteText = {
  color: brand.ink,
  fontSize: "16px",
  lineHeight: "26px",
  margin: 0,
  whiteSpace: "pre-line" as const,
  // A long web address in the message must wrap, not widen the email.
  wordBreak: "break-word" as const,
};

const quoteFrom = {
  color: brand.slate,
  fontSize: "14px",
  lineHeight: "20px",
  margin: "8px 0 0",
};

const actionWrap = { margin: "4px 0 0" };

const secondaryText = {
  fontSize: "14px",
  lineHeight: "20px",
  textAlign: "center" as const,
  margin: "16px 0 0",
};

const secondaryLink = {
  color: brand.heritageDeep,
  textDecoration: "underline",
  fontWeight: 500,
};

const finePrint = {
  color: brand.slate,
  fontSize: "14px",
  lineHeight: "22px",
  textAlign: "center" as const,
  margin: "24px auto 0",
  maxWidth: "400px",
};

const signOff = {
  color: brand.ink,
  fontSize: "15px",
  lineHeight: "23px",
  textAlign: "center" as const,
  margin: "28px 0 0",
};

const signOffFrom = { color: brand.slate };

const inlineLink = {
  color: brand.heritageDeep,
  textDecoration: "underline",
};
