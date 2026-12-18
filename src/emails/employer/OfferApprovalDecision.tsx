/**
 * OfferApprovalDecision (employer): an approver approved or turned down an
 * offer. Their note is their own words, shown as written.
 */

import { Layout } from "../components/Layout";
import { Action, Headline, Paragraph, Quote, StatusLabel, SummaryCard } from "../components/kit";

interface OfferApprovalDecisionProps {
  recipientName?: string;
  decision?: "approved" | "rejected";
  deciderName?: string;
  candidateName?: string;
  jobTitle?: string;
  note?: string | null;
  applicationUrl?: string;
}

export function OfferApprovalDecision({
  decision = "approved",
  deciderName = "An approver",
  candidateName = "the candidate",
  jobTitle = "the role",
  note = null,
  applicationUrl = "https://dsohire.com/employer/applications",
}: OfferApprovalDecisionProps) {
  const approved = decision === "approved";
  return (
    <Layout
      audience="employer"
      previewText={approved ? `${deciderName} approved your offer to ${candidateName}` : `${deciderName} didn't approve your offer to ${candidateName}`}
      reason="You're getting this because you submitted an offer that needed sign-off."
    >
      <StatusLabel tone={approved ? "default" : "neutral"}>
        {approved ? "Offer approved" : "Offer not approved"}
      </StatusLabel>
      <Headline>{approved ? "Your offer is on its way" : "Your offer needs changes"}</Headline>
      <Paragraph>
        {approved
          ? `${deciderName} approved it and we sent it to ${candidateName}.`
          : `${deciderName} didn't approve it, so nothing was sent. You can revise the terms and resubmit.`}
      </Paragraph>
      {note && <Quote from={deciderName}>{note}</Quote>}
      <SummaryCard
        rows={[
          { label: "Candidate", value: candidateName },
          { label: "Role", value: jobTitle },
        ]}
      />
      <Action href={applicationUrl} label={approved ? "View the offer" : "Revise the offer"} />
    </Layout>
  );
}

OfferApprovalDecision.PreviewProps = {
  decision: "approved",
  deciderName: "Jeremy",
  candidateName: "Maria Lopez",
  jobTitle: "Front Desk Coordinator",
  note: "Looks good. Start date works for the office.",
  applicationUrl: "https://dsohire.com/employer/dashboard",
} satisfies OfferApprovalDecisionProps;

export default OfferApprovalDecision;
