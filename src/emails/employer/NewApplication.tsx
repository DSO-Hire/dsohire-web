/**
 * NewApplication (employer): fires when a candidate applies to a job.
 *
 * Sent to the DSO's members who have this notification on.
 *
 *   await sendEmail({
 *     to: dsoEmails,
 *     subject: 'New application: Hygienist · Downtown Office',
 *     template: 'employer.new_application',
 *     react: <NewApplication ... />,
 *   });
 */

import { Layout } from "../components/Layout";
import {
  Action,
  FinePrint,
  Headline,
  Paragraph,
  StatusLabel,
  SummaryCard,
} from "../components/kit";

interface NewApplicationProps {
  recipientName?: string;
  candidateName?: string;
  candidateEmail?: string;
  candidateHeadline?: string | null;
  jobTitle?: string;
  jobLocations?: string;
  applicationUrl?: string;
}

export function NewApplication({
  candidateName = "A candidate",
  candidateEmail,
  candidateHeadline = null,
  jobTitle = "Dental Hygienist",
  jobLocations = "Downtown Office, Kansas City, KS",
  applicationUrl = "https://dsohire.com/employer/applications/preview",
}: NewApplicationProps) {
  return (
    <Layout audience="employer" previewText={`${candidateName} applied for ${jobTitle}`}>
      <StatusLabel>New application</StatusLabel>
      <Headline>
        {candidateName} applied for {jobTitle}
      </Headline>
      <Paragraph>Here&apos;s a quick look before you open the application.</Paragraph>

      <SummaryCard
        rows={[
          { label: "Background", value: candidateHeadline },
          { label: "Email", value: candidateEmail },
          { label: "Location", value: jobLocations },
        ]}
      />

      <Action href={applicationUrl} label="Review application" />

      <FinePrint>
        Good candidates often take the first offer they get, so a quick reply helps.
      </FinePrint>
    </Layout>
  );
}

NewApplication.PreviewProps = {
  recipientName: "Jeremy",
  candidateName: "Maria Lopez",
  candidateEmail: "maria@example.com",
  candidateHeadline: "Front desk lead, 4 years in dental",
  jobTitle: "Front Desk Coordinator",
  jobLocations: "Tulsa, OK",
  applicationUrl: "https://dsohire.com/employer/dashboard",
} satisfies NewApplicationProps;

export default NewApplication;
