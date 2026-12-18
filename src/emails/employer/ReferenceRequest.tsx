/**
 * ReferenceRequest (referee): a hiring team asks someone for a reference.
 * The referee is outside the DSO, so `dsoName` must be the masked display
 * name for the job (practice name when the DSO hides its affiliation).
 */

import { Layout } from "../components/Layout";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

interface ReferenceRequestProps {
  referenceName?: string;
  candidateName?: string;
  dsoName?: string;
  requestingUserName?: string;
  jobTitle?: string;
  formUrl?: string;
}

export function ReferenceRequest({
  referenceName = "there",
  candidateName = "the candidate",
  dsoName = "a DSO Hire employer",
  requestingUserName = "The hiring team",
  jobTitle = "an open role",
  formUrl = "https://dsohire.com/r/preview",
}: ReferenceRequestProps) {
  const firstName = referenceName.split(" ")[0] ?? referenceName;
  return (
    <Layout
      audience="general"
      previewText={`${dsoName} would like a reference for ${candidateName}`}
      reason={`You're getting this because ${candidateName} listed you as a reference.`}
    >
      <StatusLabel>Reference request</StatusLabel>
      <Headline>
        {firstName && firstName !== "there" ? `${firstName}, can you vouch for ${candidateName}?` : `Can you vouch for ${candidateName}?`}
      </Headline>
      <Paragraph>
        {requestingUserName} at {dsoName} is considering {candidateName} and asked
        you for a quick professional reference.
      </Paragraph>
      <SummaryCard
        rows={[
          { label: "Candidate", value: candidateName },
          { label: "Role", value: jobTitle },
          { label: "Time", value: "About 3 to 5 minutes" },
        ]}
      />
      <Action href={formUrl} label="Give a reference" />
      <FinePrint>
        Seven short questions about their work: quality, reliability, teamwork and
        strengths. Your answers go only to the hiring team. If you&apos;d rather not
        respond, you can ignore this email.
      </FinePrint>
    </Layout>
  );
}

ReferenceRequest.PreviewProps = {
  referenceName: "Dana Reyes",
  candidateName: "Maria Lopez",
  dsoName: "Secure Dentures and Implants",
  requestingUserName: "Jeremy",
  jobTitle: "Front Desk Coordinator",
  formUrl: "https://dsohire.com/r/preview",
} satisfies ReferenceRequestProps;

export default ReferenceRequest;
