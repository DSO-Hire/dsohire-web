/** OfferApprovalRequest (employer): an offer is waiting on the recipient's sign-off. */

import { Layout } from "../components/Layout";
import { brand } from "../lib/brand";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

interface OfferApprovalRequestProps {
  recipientName?: string;
  requesterName?: string;
  candidateName?: string;
  jobTitle?: string;
  /** Pretty base and period, e.g. "$72/hr" or "$165,000/yr". */
  baseLabel?: string | null;
  /** Plain-English reason approval was required. */
  reasonLabel?: string;
  approvalsUrl?: string;
}

export function OfferApprovalRequest({
  requesterName = "A teammate",
  candidateName = "a candidate",
  jobTitle = "a role",
  baseLabel = null,
  reasonLabel = "Approval required",
  approvalsUrl = "https://dsohire.com/employer/offer-approvals",
}: OfferApprovalRequestProps) {
  return (
    <Layout audience="employer" previewText={`${requesterName} needs your sign-off on an offer`}>
      <StatusLabel>Approval needed</StatusLabel>
      <Headline>{requesterName} needs your sign-off</Headline>
      <Paragraph>An offer is ready to go once you approve it.</Paragraph>
      <SummaryCard
        rows={[
          { label: "Candidate", value: candidateName },
          { label: "Role", value: jobTitle },
          { label: "Base pay", value: baseLabel },
          { label: "Why", value: reasonLabel },
        ]}
      />
      <Action
        href={approvalsUrl}
        label="Review and respond"
        secondary={{ href: `${brand.siteUrl}/employer/settings/offer-approvals`, label: "Approval settings" }}
      />
      <FinePrint>Nothing goes to the candidate until you approve it.</FinePrint>
    </Layout>
  );
}

OfferApprovalRequest.PreviewProps = {
  requesterName: "Ty",
  candidateName: "Maria Lopez",
  jobTitle: "Front Desk Coordinator",
  baseLabel: "$20/hr",
  reasonLabel: "Above the posted range",
  approvalsUrl: "https://dsohire.com/employer/dashboard",
} satisfies OfferApprovalRequestProps;

export default OfferApprovalRequest;
