/**
 * PrimaryButton: the one solid action in an email.
 *
 * Navy block, ivory text, sentence case, square corners, at least 44px tall.
 * React Email's Button emits the Outlook padding hack, so it renders as a
 * real button everywhere, with live text (never an image).
 */

import { Button } from "@react-email/components";
import { brand } from "../lib/brand";

interface PrimaryButtonProps {
  href: string;
  children: React.ReactNode;
  /** Spans the card, like an app's main button. */
  fullWidth?: boolean;
}

export function PrimaryButton({ href, children, fullWidth = false }: PrimaryButtonProps) {
  return (
    <Button
      href={href}
      className="dh-btn"
      style={fullWidth ? { ...primaryButton, display: "block", width: "100%", boxSizing: "border-box" as const, padding: "15px 22px" } : primaryButton}
    >
      {children}
    </Button>
  );
}

const primaryButton = {
  backgroundColor: brand.ink,
  color: brand.ivory,
  fontFamily: brand.fontFamily,
  fontSize: "15px",
  fontWeight: 600,
  lineHeight: "20px",
  textDecoration: "none",
  textAlign: "center" as const,
  padding: "13px 22px",
  display: "inline-block",
};
