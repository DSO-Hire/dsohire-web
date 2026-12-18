/** TeamInvite (employer): a teammate invited the recipient to their DSO's workspace. */

import { Layout } from "../components/Layout";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

interface TeamInviteProps {
  inviteeName?: string | null;
  inviterName?: string;
  dsoName?: string;
  role?: string;
  acceptUrl?: string;
  expiresInDays?: number;
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  recruiter: "Recruiter",
  hiring_manager: "Hiring manager",
};

const ROLE_CAN: Record<string, string> = {
  admin: "Post jobs, review applications, manage locations and invite teammates.",
  recruiter: "Post jobs, review applications and move candidates through the pipeline.",
};

export function TeamInvite({
  inviteeName,
  inviterName = "Your teammate",
  dsoName = "Your DSO",
  role = "recruiter",
  acceptUrl = "https://dsohire.com/employer/invite/preview",
  expiresInDays = 7,
}: TeamInviteProps) {
  return (
    <Layout
      audience="general"
      previewText={`${inviterName} invited you to join ${dsoName} on DSO Hire`}
      reason={`You're getting this because ${inviterName} invited you to DSO Hire.`}
    >
      <StatusLabel>You&apos;re invited</StatusLabel>
      <Headline>{inviteeName ? `${inviteeName}, join ${dsoName}` : `Join ${dsoName} on DSO Hire`}</Headline>
      <Paragraph>{inviterName} invited you to hire with the team on DSO Hire.</Paragraph>
      <SummaryCard
        rows={[
          { label: "Team", value: dsoName },
          { label: "Role", value: ROLE_LABELS[role] ?? role },
          { label: "You can", value: ROLE_CAN[role] ?? null },
        ]}
      />
      <Action href={acceptUrl} label="Accept invitation" />
      <FinePrint>
        This invitation expires in {expiresInDays} {expiresInDays === 1 ? "day" : "days"}.
        Didn&apos;t expect it? You can ignore this email. Nothing is created until you accept.
      </FinePrint>
    </Layout>
  );
}

TeamInvite.PreviewProps = {
  inviteeName: "Tina",
  inviterName: "Jeremy",
  dsoName: "Secure Dentures and Implants",
  role: "recruiter",
  acceptUrl: "https://dsohire.com/employer/invite/preview",
  expiresInDays: 7,
} satisfies TeamInviteProps;

export default TeamInvite;
