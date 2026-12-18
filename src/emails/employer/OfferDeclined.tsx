/**
 * OfferDeclined (employer): the candidate declined. Their reason is their own
 * words, shown exactly as written.
 */

import { Layout } from "../components/Layout";
import { Action, FinePrint, Headline, Paragraph, Quote, StatusLabel } from "../components/kit";

export interface OfferDeclinedProps {
  recipientFirstName?: string | null;
  candidateName: string;
  candidateEmail: string | null;
  jobTitle: string;
  dsoName: string;
  /** Optional reason the candidate provided. */
  reason: string | null;
  detailUrl: string;
}

export function OfferDeclined({
  candidateName,
  candidateEmail,
  jobTitle,
  reason,
  detailUrl,
}: OfferDeclinedProps) {
  return (
    <Layout audience="employer" previewText={`${candidateName} declined the offer for ${jobTitle}`}>
      <StatusLabel tone="neutral">Offer declined</StatusLabel>
      <Headline>{candidateName} declined the offer</Headline>
      <Paragraph>
        The application for {jobTitle} moved to Withdrawn. You can reopen it or send a
        revised offer from the application.
      </Paragraph>
      {reason && <Quote from={candidateName}>{reason}</Quote>}
      <Action href={detailUrl} label="Open application" />
      <FinePrint>
        {candidateEmail
          ? `Replies to this email go directly to ${candidateName} at ${candidateEmail}.`
          : "Reach out through the application page to follow up."}
      </FinePrint>
    </Layout>
  );
}

OfferDeclined.PreviewProps = {
  candidateName: "Maria Lopez",
  candidateEmail: "maria@example.com",
  jobTitle: "Front Desk Coordinator",
  dsoName: "Secure Dentures and Implants",
  reason: "I accepted another offer closer to home. Thank you for the time.",
  detailUrl: "https://dsohire.com/employer/dashboard",
} satisfies OfferDeclinedProps;

export default OfferDeclined;
