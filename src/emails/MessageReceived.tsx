/**
 * MessageReceived: a participant on an application sent a direct message to
 * the other side (candidate and DSO). Sent after each message insert.
 * Candidate-sent messages go to the hiring team; employer-sent messages go
 * to the candidate, with `dsoName` already masked by the caller.
 *
 *   await sendEmail({
 *     to: recipientEmail,
 *     subject: `${senderName} sent you a message about ${jobTitle}`,
 *     template: 'application.message_received',
 *     react: <MessageReceived ... />,
 *   });
 */

import { Layout } from "./components/Layout";
import { Action, FinePrint, Headline, Quote, StatusLabel } from "./components/kit";

interface MessageReceivedProps {
  recipientName?: string;
  senderName?: string;
  /** "candidate" or "employer": who wrote it. */
  senderRole?: "candidate" | "employer";
  jobTitle?: string;
  dsoName?: string;
  candidateName?: string;
  messageBody?: string;
  deepLink?: string;
  /** Same URL, kept for callers that pass it. */
  fullMessageLink?: string;
}

const EXCERPT_LIMIT = 200;

function excerpt(body: string): string {
  if (body.length <= EXCERPT_LIMIT) return body;
  return `${body.slice(0, EXCERPT_LIMIT).trimEnd()}…`;
}

export function MessageReceived({
  senderName = "Someone",
  senderRole = "employer",
  jobTitle = "Dental Hygienist",
  dsoName = "the hiring team",
  messageBody = "",
  deepLink = "https://dsohire.com",
}: MessageReceivedProps) {
  const fromCandidate = senderRole === "candidate";
  const from = fromCandidate ? `${senderName}, about ${jobTitle}` : `${senderName}, ${dsoName}`;
  return (
    <Layout
      audience={fromCandidate ? "employer" : "candidate"}
      previewText={`${senderName} sent you a message about ${jobTitle}`}
    >
      <StatusLabel>New message</StatusLabel>
      <Headline>
        {fromCandidate ? `${senderName} sent you a message` : `A message from ${dsoName}`}
      </Headline>
      <Quote from={from}>{excerpt(messageBody)}</Quote>
      <Action href={deepLink} label="Reply on DSO Hire" />
      <FinePrint>
        Replying on DSO Hire keeps the conversation with the application. Please
        don&apos;t share medical information here.
      </FinePrint>
    </Layout>
  );
}

MessageReceived.PreviewProps = {
  senderName: "Jeremy",
  senderRole: "employer",
  jobTitle: "Front Desk Coordinator",
  dsoName: "Secure Dentures and Implants",
  messageBody:
    "Hi Maria, thanks for applying. Are you free for a quick call Tuesday or Wednesday afternoon?",
  deepLink: "https://dsohire.com/candidate/dashboard",
} satisfies MessageReceivedProps;

export default MessageReceived;
