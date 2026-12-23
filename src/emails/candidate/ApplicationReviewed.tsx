/**
 * ApplicationReviewed (candidate): someone at the office has started on their
 * application. Sent once per application, ten quiet minutes after the first
 * move forward. `practiceName` is masked by the caller.
 */

import { Layout } from "../components/Layout";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

interface ApplicationReviewedProps {
  recipientName?: string;
  jobTitle: string;
  practiceName: string;
  applicationUrl: string;
}

export function ApplicationReviewed({
  recipientName = "there",
  jobTitle,
  practiceName,
  applicationUrl,
}: ApplicationReviewedProps) {
  const named = recipientName && recipientName !== "there";
  return (
    <Layout
      audience="candidate"
      previewText={`Your application for ${jobTitle} is being reviewed`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
    >
      <StatusLabel>Application update</StatusLabel>
      <Headline>{named ? `${recipientName}, your application is being reviewed` : "Your application is being reviewed"}</Headline>
      <Paragraph>The hiring team has started looking at it. There&apos;s nothing you need to do right now.</Paragraph>
      <SummaryCard
        rows={[
          { label: "Role", value: jobTitle },
          { label: "Practice", value: practiceName },
        ]}
      />
      <Action href={applicationUrl} label="See your application" />
      <FinePrint>The hiring team will reach out if there&apos;s a next step.</FinePrint>
    </Layout>
  );
}

ApplicationReviewed.PreviewProps = {
  recipientName: "Maria",
  jobTitle: "Front Desk Coordinator",
  practiceName: "Riverfront Family Dental",
  applicationUrl: "https://dsohire.com/candidate/dashboard",
} satisfies ApplicationReviewedProps;

export default ApplicationReviewed;
