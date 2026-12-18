/**
 * ApplicationRejected (candidate): the hiring team moved on. Warm, short,
 * no accent color and no celebration. `dsoName` is the masked display name
 * from the caller (practice name when the DSO hides its affiliation).
 */

import { Layout } from "./components/Layout";
import { Action, Headline, Paragraph, SignOff, StatusLabel } from "./components/kit";

interface ApplicationRejectedProps {
  recipientName?: string;
  jobTitle?: string;
  dsoName?: string;
  jobsUrl?: string;
}

export function ApplicationRejected({
  recipientName = "there",
  jobTitle = "the role",
  dsoName = "the hiring team",
  jobsUrl = "https://dsohire.com/jobs",
}: ApplicationRejectedProps) {
  const named = recipientName && recipientName !== "there";
  return (
    <Layout
      audience="candidate"
      previewText={`An update on your application for ${jobTitle}`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
    >
      <StatusLabel tone="neutral">Application update</StatusLabel>
      <Headline>{named ? `Thank you, ${recipientName}` : "Thank you for applying"}</Headline>
      <Paragraph>
        {dsoName} has decided to move forward with other candidates for {jobTitle}.
        That&apos;s not a judgment of you. Hiring often comes down to a very specific
        mix of needs for one opening.
      </Paragraph>
      <Paragraph>
        Your profile stays active on DSO Hire, and new dental roles are posted every
        week.
      </Paragraph>
      <Action href={jobsUrl} label="Browse open roles" />
      <SignOff line="We're rooting for you," />
    </Layout>
  );
}

ApplicationRejected.PreviewProps = {
  recipientName: "Maria",
  jobTitle: "Front Desk Coordinator",
  dsoName: "Secure Dentures and Implants",
  jobsUrl: "https://dsohire.com/jobs",
} satisfies ApplicationRejectedProps;

export default ApplicationRejected;
