"use server";

/**
 * /contact server action — emails the form submission to the founder inboxes via Resend.
 *
 * Honeypot defense: the form includes a hidden `website` field that real users
 * never see. If it's filled, it's a bot — silently succeed without sending.
 */

import { contactFormAlert } from "@/emails/admin/internal-alerts";
import { sendEmail } from "@/lib/email/send";
import { allFounderInboxes } from "@/lib/founder-alerts/recipients";
import { INFO_EMAIL as SUPPORT_EMAIL } from "@/lib/contact";
import { captureLead } from "@/lib/marketing/lead-actions";

export interface ContactFormState {
  ok: boolean;
  error?: string;
  message?: string;
}

export async function submitContact(
  _prev: ContactFormState,
  formData: FormData
): Promise<ContactFormState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const company = String(formData.get("company") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();
  const honeypot = String(formData.get("website") ?? "").trim();

  // Honeypot: if filled, silently succeed (don't tip off the bot).
  if (honeypot) {
    return { ok: true, message: "Thanks! We'll be in touch shortly." };
  }

  if (!name || !email || !message) {
    return { ok: false, error: "Name, email, and message are required." };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  if (message.length > 5000) {
    return { ok: false, error: "Message is too long (5000 char max)." };
  }

  // Durable first (2026-09-28): email can be dropped along the way, so
  // the lead row is the record of truth; /admin/leads shows it even if the email never lands.
  const topic = String(formData.get("topic") ?? "").trim();
  const size = String(formData.get("size") ?? "").trim();
  const saved = await captureLead({
    kind: "contact",
    contact: email,
    name,
    company,
    audience: topic === "candidate" ? "candidate" : topic ? "dso" : undefined,
    context: {
      ...(topic ? { topic } : {}),
      ...(size ? { practices: size } : {}),
      ...(subject ? { subject } : {}),
      message,
    },
    sourcePath: "/contact",
    attribution: parseAttribution(formData.get("attribution")),
    skipNotify: true,
  });

  const subjectLine =
    subject || `New contact form submission from ${name}`;

  const bodyLines = [
    `Name: ${name}`,
    `Email: ${email}`,
    company ? `Company: ${company}` : null,
    topic ? `Topic: ${topic}` : null,
    size ? `Practices: ${size}` : null,
    "",
    "Message:",
    message,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const sent = await sendEmail({
    from: "DSO Hire Contact <no-reply@dsohire.com>",
    to: allFounderInboxes(),
    replyTo: email,
    subject: `[DSO Hire Contact] ${subjectLine}`,
    template: "internal.contact_form",
    text: bodyLines,
    react: contactFormAlert({ name, email, company, topic, size, message }),
  });
  // Saved to marketing_leads counts too: the message is not lost.
  if (sent.ok || saved.ok) {
    return { ok: true, message: "Thanks! We'll reply within one business day." };
  }
  return {
    ok: false,
    error: `Something went wrong sending your message. Email ${SUPPORT_EMAIL} directly.`,
  };
}

function parseAttribution(raw: FormDataEntryValue | null) {
  if (typeof raw !== "string" || !raw) return undefined;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" ? v : undefined;
  } catch {
    return undefined;
  }
}
