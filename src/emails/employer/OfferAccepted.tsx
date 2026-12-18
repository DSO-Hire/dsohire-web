/** OfferAccepted (employer): the candidate accepted the offer. */

import { Layout } from "../components/Layout";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

export interface OfferAcceptedProps {
  /** First name of the recruiter who sent the offer. */
  recipientFirstName?: string | null;
  candidateName: string;
  candidateEmail: string | null;
  jobTitle: string;
  dsoName: string;
  /** Full legal name the candidate typed as acknowledgement. */
  signedName: string | null;
  /** Employer-side application detail page. */
  detailUrl: string;
}

export function OfferAccepted({
  recipientFirstName = null,
  candidateName,
  candidateEmail,
  jobTitle,
  signedName,
  detailUrl,
}: OfferAcceptedProps) {
  return (
    <Layout audience="employer" previewText={`${candidateName} accepted the offer for ${jobTitle}`}>
      <StatusLabel>Offer accepted</StatusLabel>
      <Headline>{candidateName} said yes</Headline>
      <Paragraph>
        {recipientFirstName ? `Nice work, ${recipientFirstName}. ` : ""}We moved the
        application to Hired so the rest of the team sees it.
      </Paragraph>
      <SummaryCard
        rows={[
          { label: "Role", value: jobTitle },
          { label: "Signed as", value: signedName },
        ]}
      />
      <Action href={detailUrl} label="Open application" />
      <FinePrint>
        {candidateEmail
          ? `Replies to this email go directly to ${candidateName} at ${candidateEmail}.`
          : "Reach out through the application page to follow up."}
      </FinePrint>
    </Layout>
  );
}

OfferAccepted.PreviewProps = {
  recipientFirstName: "Jeremy",
  candidateName: "Maria Lopez",
  candidateEmail: "maria@example.com",
  jobTitle: "Front Desk Coordinator",
  dsoName: "Secure Dentures and Implants",
  signedName: "Maria Elena Lopez",
  detailUrl: "https://dsohire.com/employer/dashboard",
} satisfies OfferAcceptedProps;

export default OfferAccepted;
