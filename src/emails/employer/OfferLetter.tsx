/**
 * OfferLetter (candidate): the offer the hiring team wrote, with a link to
 * accept or decline. The letter body is the employer's document, rendered
 * exactly as written. `dsoName` is the masked display name from the caller.
 */

import { Link, Text } from "@react-email/components";
import { Layout } from "../components/Layout";
import { brand } from "../lib/brand";
import {
  Action,
  DocumentBody,
  FinePrint,
  Headline,
  Paragraph,
  SignOff,
  StatusLabel,
} from "../components/kit";

interface OfferLetterProps {
  /** Candidate's first name for the headline. */
  candidateFirstName?: string;
  /** Display name of the employer (masked when private). */
  dsoName?: string;
  /** Job title for the preview line. */
  jobTitle?: string;
  /** Sender's display name (e.g. "Sara Chen"), used in the closing. */
  senderName?: string | null;
  /** Pre-rendered HTML fragment from `renderTemplate()`. Already escaped. */
  bodyHtml: string;
  /** Tokenized response page, /o/{token}. */
  responseUrl?: string;
  /** Pre-selected accept link. */
  quickAcceptUrl?: string;
  /** Pre-selected decline link. */
  quickDeclineUrl?: string;
  /** False when the email has no Reply-To (masked DSO with no careers inbox). */
  replyable?: boolean;
}

function firstNameOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? (trimmed.split(/\s+/)[0] ?? trimmed) : name;
}

export function OfferLetter({
  candidateFirstName = "there",
  dsoName = "a DSO Hire employer",
  jobTitle = "an open role",
  senderName = null,
  bodyHtml,
  responseUrl,
  quickAcceptUrl,
  quickDeclineUrl,
  replyable = true,
}: OfferLetterProps) {
  const named = candidateFirstName && candidateFirstName !== "there";
  const sender = senderName ? firstNameOf(senderName) : null;
  return (
    <Layout
      audience="candidate"
      previewText={`${dsoName} has an offer for you${jobTitle ? `: ${jobTitle}` : ""}`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
    >
      <StatusLabel>Offer letter</StatusLabel>
      <Headline>{named ? `Congratulations, ${candidateFirstName}` : "Congratulations"}</Headline>
      <Paragraph>{dsoName} would like to offer you the job. Take your time reading it.</Paragraph>

      <DocumentBody html={bodyHtml} />

      {responseUrl && <Action href={responseUrl} label="Review and respond" />}
      {(quickAcceptUrl || quickDeclineUrl) && (
        <Text className="dh-slate" style={quickRow}>
          Or go straight to{" "}
          {quickAcceptUrl && (
            <Link href={quickAcceptUrl} className="dh-accent" style={quickLink}>
              Accept
            </Link>
          )}
          {quickAcceptUrl && quickDeclineUrl && " · "}
          {quickDeclineUrl && (
            <Link href={quickDeclineUrl} className="dh-accent" style={quickLink}>
              Decline
            </Link>
          )}
        </Text>
      )}

      <FinePrint>
        If you decline, you can add a short reason. It&apos;s optional and goes only
        to {dsoName}.{" "}
        {replyable
          ? `Questions? Reply to this email and ${sender ?? "the hiring team"} will follow up.`
          : "Questions? Send them a message from your application."}
      </FinePrint>
      <SignOff line="Best," from={sender ? `${sender}, ${dsoName}` : `The ${dsoName} team`} />
    </Layout>
  );
}

const quickRow = {
  color: brand.slate,
  fontSize: "14px",
  lineHeight: "20px",
  textAlign: "center" as const,
  margin: "16px 0 0",
};
const quickLink = { color: brand.heritageDeep, textDecoration: "underline", fontWeight: 500 };

OfferLetter.PreviewProps = {
  candidateFirstName: "Maria",
  dsoName: "Secure Dentures and Implants",
  jobTitle: "Front Desk Coordinator",
  senderName: "Jeremy Smith",
  bodyHtml:
    "<p>Dear Maria,</p><p>We're pleased to offer you the position of Front Desk Coordinator at $20 an hour, starting January 5, 2027.</p><p>Sincerely,<br/>Jeremy</p>",
  responseUrl: "https://dsohire.com/o/preview",
  quickAcceptUrl: "https://dsohire.com/o/preview?choice=accept",
  quickDeclineUrl: "https://dsohire.com/o/preview?choice=decline",
} satisfies OfferLetterProps;

export default OfferLetter;
