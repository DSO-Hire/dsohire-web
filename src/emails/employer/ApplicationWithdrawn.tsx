/** ApplicationWithdrawn (employer): an applicant withdrew. */

import { Layout } from "../components/Layout";
import { Action, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

interface ApplicationWithdrawnProps {
  recipientName: string | null;
  applicant: string;
  jobTitle: string;
  detailUrl: string;
}

export function ApplicationWithdrawn({ applicant, jobTitle, detailUrl }: ApplicationWithdrawnProps) {
  return (
    <Layout audience="employer" previewText={`${applicant} withdrew from ${jobTitle}`}>
      <StatusLabel tone="neutral">Application withdrawn</StatusLabel>
      <Headline>{applicant} withdrew</Headline>
      <Paragraph>If you had an interview planned, you can take it off your calendar.</Paragraph>
      <SummaryCard rows={[{ label: "Role", value: jobTitle }]} />
      <Action href={detailUrl} label="View the application" />
    </Layout>
  );
}

ApplicationWithdrawn.PreviewProps = {
  recipientName: "Jeremy",
  applicant: "Maria Lopez",
  jobTitle: "Front Desk Coordinator",
  detailUrl: "https://dsohire.com/employer/dashboard",
} satisfies ApplicationWithdrawnProps;

export default ApplicationWithdrawn;
