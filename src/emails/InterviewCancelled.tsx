/**
 * InterviewCancelled: sent to the other side when an interview (or the
 * offered times) is cancelled. `otherParty` is the office for candidates
 * (already masked by the caller) or the applicant for employers.
 */

import { Layout } from "./components/Layout";
import { Action, Headline, Paragraph, StatusLabel, SummaryCard } from "./components/kit";

interface InterviewCancelledProps {
  recipientName: string | null;
  audience: "candidate" | "employer";
  /** Who the interview was with: the office (for candidates) or the applicant. */
  otherParty: string;
  jobTitle: string;
  /** Formatted date and time, or null when only offered times were withdrawn. */
  when: string | null;
  detailUrl: string;
}

export function InterviewCancelled({
  recipientName,
  audience,
  otherParty,
  jobTitle,
  when,
  detailUrl,
}: InterviewCancelledProps) {
  const headline = when ? "Your interview was cancelled" : "The interview times were withdrawn";
  const next =
    audience === "candidate"
      ? "Your application is still open. If they offer new times, we'll email you right away."
      : "You can offer new times or send a message from the application.";
  return (
    <Layout audience={audience} previewText={`${headline}: ${jobTitle}`}>
      <StatusLabel tone="neutral">Interview update</StatusLabel>
      <Headline>{headline}</Headline>
      <Paragraph>
        {recipientName ? `Sorry, ${recipientName}. ` : ""}
        {next}
      </Paragraph>
      <SummaryCard
        rows={[
          { label: audience === "candidate" ? "With" : "Candidate", value: otherParty },
          { label: "Role", value: jobTitle },
          { label: "Was set for", value: when },
        ]}
      />
      <Action href={detailUrl} label="View the application" />
    </Layout>
  );
}

InterviewCancelled.PreviewProps = {
  recipientName: "Maria",
  audience: "candidate",
  otherParty: "Secure Dentures and Implants",
  jobTitle: "Front Desk Coordinator",
  when: "Tue, Dec 22 at 10:00 AM CT",
  detailUrl: "https://dsohire.com/candidate/dashboard",
} satisfies InterviewCancelledProps;

export default InterviewCancelled;
