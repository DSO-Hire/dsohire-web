/**
 * Layout: the shared frame for every DSO Hire email.
 *
 * "Quiet paper": ivory page, small navy logo top-left, a 560px column, and a
 * short footer written for whoever receives it. No header bar.
 *
 *   <Layout previewText="..." audience="candidate">
 *     <StatusLabel>Application received</StatusLabel>
 *     <Headline>...</Headline>
 *     ...
 *   </Layout>
 *
 * Commercial mail (job alerts, digests, nurture) passes `commercial` so the
 * footer carries the postal address CAN-SPAM requires. Transactional mail
 * (application updates, interviews, invites) leaves it off.
 */

import {
  Body,
  Container,
  Font,
  Head,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { ReactNode } from "react";
import { brand } from "../lib/brand";

export type EmailAudience = "candidate" | "employer" | "founder" | "general";

interface LayoutProps {
  previewText: string;
  children: ReactNode;
  /** Who receives it. Picks the footer. Defaults to "general". */
  audience?: EmailAudience;
  /** One sentence on why they got this email. Each audience has a default. */
  reason?: string;
  /** Job alerts, digests, nurture: adds the postal address line. */
  commercial?: boolean;
  /**
   * Signed one-click unsubscribe for this email's category, e.g.
   * { href, label: "Unsubscribe from job alerts" }. Shown first in the footer.
   * Transactional mail has none; it gets the "Email settings" link instead.
   */
  unsubscribe?: { href: string; label: string };
}

const DEFAULT_REASON: Record<EmailAudience, string> = {
  candidate: "You're getting this because you have a DSO Hire account.",
  employer: "You're getting this because you're on a hiring team that uses DSO Hire.",
  founder: "Sent to DSO Hire founders.",
  general: "Sent by DSO Hire, the hiring platform for dental groups.",
};

export function Layout({
  previewText,
  children,
  audience = "general",
  reason,
  commercial = false,
  unsubscribe,
}: LayoutProps) {
  const founder = audience === "founder";
  return (
    <Html lang="en" dir="ltr">
      <Head>
        {/* Apple Mail honors this and keeps the ivory page. Gmail's apps
            invert anyway, which this design is built to survive. */}
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light" />
        <Font
          fontFamily="Manrope"
          fallbackFontFamily="Helvetica"
          webFont={{ url: brand.fontUrl, format: "woff2" }}
          fontWeight="400 700"
          fontStyle="normal"
        />
        {/* Phones: give the card's content more room. Apple Mail and Gmail
            honor this; clients that don't keep the desktop padding. */}
        <style>{`@media only screen and (max-width: 480px) {
  .dh-panel { padding: 32px 22px 28px !important; }
  .dh-label { width: 92px !important; }
}`}</style>
      </Head>
      <Preview>{previewText}</Preview>
      <Body style={main}>
        <Container style={column}>
          <Section style={founder ? logoRowCompact : logoRow} align="center">
            <Link href={brand.siteUrl} style={{ display: "inline-block" }}>
              <Img
                src={brand.logoLockupOnLight}
                width={founder ? "90" : "124"}
                height={founder ? "32" : "44"}
                alt="DSO Hire"
                style={logo}
              />
            </Link>
          </Section>

          <Section className="dh-panel" style={founder ? panelCompact : panel}>
            {children}
          </Section>

          <Section style={footer}>
            <Text style={footerText}>{reason ?? DEFAULT_REASON[audience]}</Text>
            {!founder && (
              <Text style={footerText}>
                {unsubscribe && (
                  <>
                    <Link href={unsubscribe.href} style={footerLink}>
                      {unsubscribe.label}
                    </Link>
                    {" · "}
                  </>
                )}
                <FooterLinks audience={audience} />
              </Text>
            )}
            {commercial && (
              <Text style={footerAddress}>
                {brand.legalName} · {brand.postalAddress}
              </Text>
            )}
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

function FooterLinks({ audience }: { audience: EmailAudience }) {
  const settings =
    audience === "candidate"
      ? brand.candidateEmailSettingsUrl
      : audience === "employer"
        ? brand.employerEmailSettingsUrl
        : null;
  return (
    <>
      {settings && (
        <>
          <Link href={settings} style={footerLink}>
            Email settings
          </Link>
          {" · "}
        </>
      )}
      <Link href={`mailto:${brand.supportEmail}`} style={footerLink}>
        {brand.supportEmail}
      </Link>
      {" · "}
      <Link href={brand.siteUrl} style={footerLink}>
        dsohire.com
      </Link>
    </>
  );
}

/* ───────── styles ───────── */

const main = {
  backgroundColor: brand.ivory,
  fontFamily: brand.fontFamily,
  color: brand.ink,
  margin: 0,
  padding: "0 0 24px",
};

const column = {
  maxWidth: brand.maxWidth,
  width: "100%",
  margin: "0 auto",
  padding: "0 16px",
};

const logoRow = { padding: "44px 0 28px", textAlign: "center" as const };
const logoRowCompact = { padding: "28px 0 18px", textAlign: "center" as const };

const logo = { display: "block", margin: "0 auto", border: 0, outline: "none" };

// The card the message sits on: cream on ivory with a hairline, the same
// surface the product's own cards use.
const panel = {
  backgroundColor: brand.cream,
  border: `1px solid ${brand.hairline}`,
  padding: "44px 40px 40px",
};
const panelCompact = { ...panel, padding: "32px 32px 28px" };

const footer = {
  padding: "24px 16px 0",
  textAlign: "center" as const,
};

const footerText = {
  color: brand.slate,
  fontSize: "13px",
  lineHeight: "20px",
  margin: "0 0 6px",
};

const footerAddress = {
  color: brand.slateMeta,
  fontSize: "12px",
  lineHeight: "18px",
  margin: "10px 0 0",
};

const footerLink = {
  color: brand.slate,
  textDecoration: "underline",
};
