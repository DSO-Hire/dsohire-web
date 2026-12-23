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
import { CSSProperties, ReactNode } from "react";
import { brand } from "../lib/brand";
import { darkModeCss } from "./darkMode";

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
        {/* "light only" is what tells the Gmail app (Google accounts, since
            September 2026) to show the light design as sent. Keep that exact
            value. The :root rule in darkModeCss turns dark styles back on for
            Apple Mail and Outlook. */}
        <meta name="color-scheme" content="light only" />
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
        <style>{darkModeCss}</style>
      </Head>
      <Preview>{previewText}</Preview>
      <Body className="dh-page" style={main}>
        <Container style={column}>
          <Section style={founder ? logoRowCompact : logoRow} align="center">
            <Link href={brand.siteUrl} style={{ display: "inline-block" }}>
              <Img
                className="dh-logo-light"
                src={brand.logoPlate}
                width={founder ? "110" : "152"}
                height={founder ? "52" : "72"}
                alt="DSO Hire"
                style={logo}
              />
              {/* Hidden unless our dark styles run. mso-hide is for Outlook
                  on Windows, which ignores display:none on images. */}
              <div className="dh-logo-dark" style={logoDarkWrap}>
                <Img
                  src={brand.logoPlateDark}
                  width={founder ? "110" : "152"}
                  height={founder ? "52" : "72"}
                  alt="DSO Hire"
                  style={{ ...logo, msoHide: "all" } as CSSProperties}
                />
              </div>
            </Link>
          </Section>

          <Section className="dh-panel dh-card" style={founder ? panelCompact : panel}>
            {children}
          </Section>

          <Section style={footer}>
            <Text className="dh-slate" style={footerText}>{reason ?? DEFAULT_REASON[audience]}</Text>
            {!founder && (
              <Text className="dh-slate" style={footerText}>
                {unsubscribe && (
                  <>
                    <Link href={unsubscribe.href} className="dh-slate" style={footerLink}>
                      {unsubscribe.label}
                    </Link>
                    {" · "}
                  </>
                )}
                <FooterLinks audience={audience} />
              </Text>
            )}
            {commercial && (
              <Text className="dh-slate" style={footerAddress}>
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
          <Link href={settings} className="dh-slate" style={footerLink}>
            Email settings
          </Link>
          {" · "}
        </>
      )}
      <Link href={`mailto:${brand.supportEmail}`} className="dh-slate" style={footerLink}>
        {brand.supportEmail}
      </Link>
      {" · "}
      <Link href={brand.siteUrl} className="dh-slate" style={footerLink}>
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

// The logo files carry 14px of plate on every side (10px at the compact
// size), so these paddings are smaller by that much. Nothing moves.
const logoRow = { padding: "30px 0 14px", textAlign: "center" as const };
const logoRowCompact = { padding: "18px 0 8px", textAlign: "center" as const };

const logo = { display: "block", margin: "0 auto", border: 0, outline: "none" };

const logoDarkWrap = {
  display: "none",
  maxHeight: 0,
  overflow: "hidden",
  msoHide: "all",
} as CSSProperties;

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
  color: brand.slate,
  fontSize: "12px",
  lineHeight: "18px",
  margin: "10px 0 0",
};

const footerLink = {
  color: brand.slate,
  textDecoration: "underline",
};
