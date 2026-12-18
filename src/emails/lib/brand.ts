/**
 * DSO Hire — brand tokens for email templates.
 *
 * Email clients have inconsistent CSS support (Outlook is the worst offender),
 * so email styles use inline styles with these constants instead of Tailwind.
 * Same color values as src/app/globals.css — keep in sync if brand changes.
 *
 * Manrope is requested but several major mail clients (Outlook desktop, some
 * Yahoo) won't load it — that's why every font stack falls back to system sans.
 */

export const brand = {
  // Navy
  ink: "#14233F",
  inkSoft: "#2D4262",
  ink1000: "#070F1C",

  // Heritage
  heritage: "#4D7A60",
  heritageDeep: "#2F5D4F",
  heritageLight: "#6B9279",

  // Ivory / cream
  ivory: "#F7F4ED",
  ivoryDeep: "#ECE7DB",
  cream: "#FAF7F1",

  // Slate
  slate: "#4A6278",
  slateMeta: "#6E8395",

  // Hairline between card rows and around the card
  hairline: "#E4DED0",
  // Muted brick, used only for "broken" founder alerts
  alert: "#9A3B2E",

  // Type
  fontFamily:
    "'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif",

  // Layout
  maxWidth: "560px",
  contentPadding: "32px",

  // Self-hosted so Apple Mail can load it. Gmail and Outlook ignore web
  // fonts and fall back to the system stack, which is designed for.
  fontUrl: "https://dsohire.com/fonts/manrope-latin-var.woff2",

  // URLs
  siteUrl: "https://dsohire.com",
  // Inline SVGs work in modern email clients (Apple Mail, Gmail webmail, iOS Mail).
  // For Outlook desktop / other strict clients, render text wordmark fallback —
  // currently Layout.tsx uses text-based wordmark for max compatibility.
  // PNG, not SVG: Gmail and Outlook don't display SVG images in email.
  // 4x (624x224) so it stays sharp at the 156px it renders.
  logoLockupOnDark: "https://dsohire.com/email-logo-on-dark.png",
  // Navy lockup on light, PNG at 4x (372x132), rendered 93x33.
  logoLockupOnLight: "https://dsohire.com/email-logo-on-light.png",
  logoMonogram: "https://dsohire.com/logo-monogram.svg",
  // Public-facing support address shown in every transactional email
  // footer. Mirrors src/lib/contact.ts SUPPORT_EMAIL — kept as a
  // separate constant rather than imported because the email bundle
  // ships its own self-contained brand tokens (no app/lib imports
  // from email templates per the React Email convention).
  supportEmail: "info@dsohire.com",

  // CAN-SPAM postal address. Shown only on commercial mail (job alerts,
  // digests, nurture), never on transactional mail. Swap here if it moves
  // to a PO box or mailbox service.
  legalName: "DSO Hire LLC",
  postalAddress: "4018 W 74th St, Prairie Village, KS 66208",
  candidateEmailSettingsUrl: "https://dsohire.com/candidate/settings/notifications",
  employerEmailSettingsUrl: "https://dsohire.com/employer/settings/notifications",
} as const;
