/**
 * ApplicationRejected (candidate): the office chose to send this, and
 * `messageBody` is exactly what it approved, rendered as written. `dsoName`
 * is the masked display name from the caller.
 */

import { Layout } from "./components/Layout";
import { Action, Headline, Paragraph, StatusLabel, SummaryCard } from "./components/kit";

interface ApplicationRejectedProps {
  recipientName?: string;
  jobTitle: string;
  dsoName: string;
  messageBody: string;
  jobsUrl: string;
}

export function ApplicationRejected({
  recipientName = "there",
  jobTitle,
  dsoName,
  messageBody,
  jobsUrl,
}: ApplicationRejectedProps) {
  const named = recipientName && recipientName !== "there";
  const paragraphs = messageBody.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  return (
    <Layout
      audience="candidate"
      previewText={`An update on your application for ${jobTitle}`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
    >
      <StatusLabel tone="neutral">Application update</StatusLabel>
      <Headline>{named ? `Thank you, ${recipientName}` : "Thank you for applying"}</Headline>
      {paragraphs.map((p, i) => (
        <Paragraph key={i} align={paragraphs.length > 1 ? "left" : "center"}>
          {p}
        </Paragraph>
      ))}
      <SummaryCard
        rows={[
          { label: "Role", value: jobTitle },
          { label: "Practice", value: dsoName },
        ]}
      />
      <Action href={jobsUrl} label="Browse open roles" />
    </Layout>
  );
}

ApplicationRejected.PreviewProps = {
  recipientName: "Maria",
  jobTitle: "Front Desk Coordinator",
  dsoName: "Riverfront Family Dental",
  messageBody:
    "The hiring team has decided to move forward with other candidates for this role.\n\nThank you for applying and for the time you put into it.",
  jobsUrl: "https://dsohire.com/jobs",
} satisfies ApplicationRejectedProps;

export default ApplicationRejected;
