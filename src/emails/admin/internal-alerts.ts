/**
 * The four alerts only our team gets that aren't in the founder_alerts queue:
 * contact form, new lead, demo visit and support chat shutoff. Each returns
 * the founder design for data its sender already has. The sender keeps its
 * own plain text as the fallback, so keep the wording in step.
 */

import type { ReactElement } from "react";
import { FounderAlert } from "./FounderAlert";

function sentAt(now = new Date()): string {
  const when = now.toLocaleString("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${when} CT`;
}

/** The message comes from a stranger, so it only ever renders as quoted text. */
export function contactFormAlert(p: {
  name: string;
  email: string;
  company?: string;
  topic?: string;
  size?: string;
  message: string;
}): ReactElement {
  return FounderAlert({
    eyebrow: "Contact form",
    paragraphs: [],
    rows: [
      { label: "Name", value: p.name },
      { label: "Email", value: p.email },
      { label: "Company", value: p.company },
      { label: "Topic", value: p.topic },
      { label: "Practices", value: p.size },
    ],
    quote: p.message,
    links: [],
    preview: `Message from ${p.name}`,
    when: sentAt(),
  });
}

export function leadAlert(p: {
  kindLabel: string;
  contact: string;
  contactType: string;
  name?: string | null;
  company?: string | null;
  sourcePath?: string | null;
}): ReactElement {
  return FounderAlert({
    eyebrow: "New lead",
    paragraphs: [p.kindLabel],
    rows: [
      { label: "Contact", value: `${p.contact} (${p.contactType})` },
      { label: "Name", value: p.name },
      { label: "Company", value: p.company },
      { label: "Captured on", value: p.sourcePath },
    ],
    links: [{ label: "Full details", url: "https://dsohire.com/admin/leads", button: "Full details" }],
    when: sentAt(),
  });
}

export function demoVisitAlert(p: { paragraphs: string[]; accountUrl: string; allOpensUrl: string }): ReactElement {
  return FounderAlert({
    eyebrow: "Demo visit",
    paragraphs: p.paragraphs,
    links: [
      { label: "Account", url: p.accountUrl },
      { label: "All demo opens", url: p.allOpensUrl, button: "All demo opens" },
    ],
    when: sentAt(),
  });
}

export function killSwitchAlert(p: {
  subject: string;
  rows: { label: string; value: string | null | undefined }[];
  paragraphs: string[];
}): ReactElement {
  return FounderAlert({
    eyebrow: "Support chat shutoff",
    tone: "alert",
    // The subject line opens with a warning emoji; the red label does that job here.
    paragraphs: [p.subject.replace(/^[^\p{L}\p{N}[]+/u, ""), ...p.paragraphs],
    rows: p.rows,
    links: [],
    when: sentAt(),
  });
}
