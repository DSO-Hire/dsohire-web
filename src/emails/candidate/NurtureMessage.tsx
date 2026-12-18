/**
 * NurtureMessage (candidate): a check-in the hiring team wrote, sent by a
 * sequence. The body is the employer's own words, rendered exactly as
 * written (they include their own greeting, so we add none). `dsoName` is
 * masked by the caller.
 */

import { Layout } from "../components/Layout";
import { Action, Paragraph, StatusLabel } from "../components/kit";

interface NurtureMessageProps {
  recipientName?: string;
  dsoName?: string;
  jobTitle?: string;
  /** Author-written body. Rendered as paragraphs split on newlines. */
  messageBody?: string;
  applicationUrl?: string;
  /** One-click unsubscribe, when the sender provides one. */
  unsubscribeUrl?: string;
}

export function NurtureMessage({
  dsoName = "the hiring team",
  jobTitle = "the role",
  messageBody = "We wanted to check in on your application.",
  applicationUrl = "https://dsohire.com/candidate/applications",
  unsubscribeUrl,
}: NurtureMessageProps) {
  const paragraphs = messageBody
    .split(/\n{1,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <Layout
      audience="candidate"
      commercial={Boolean(unsubscribeUrl)}
      previewText={`A note from ${dsoName} about ${jobTitle}`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
      unsubscribe={unsubscribeUrl ? { href: unsubscribeUrl, label: "Unsubscribe" } : undefined}
    >
      <StatusLabel>A note from {dsoName}</StatusLabel>
      {(paragraphs.length > 0 ? paragraphs : [messageBody]).map((p, i) => (
        <Paragraph key={i} align="left">
          {p}
        </Paragraph>
      ))}
      <Action href={applicationUrl} label="View your application" />
    </Layout>
  );
}

NurtureMessage.PreviewProps = {
  dsoName: "Secure Dentures and Implants",
  jobTitle: "Front Desk Coordinator",
  messageBody:
    "Hi Maria,\nWe're still reviewing applications and wanted you to know yours is on our list.\nJeremy",
  applicationUrl: "https://dsohire.com/candidate/dashboard",
} satisfies NurtureMessageProps;

export default NurtureMessage;
