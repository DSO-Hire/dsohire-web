/**
 * StageChanged (candidate): their application moved. The caller passes the
 * masked display name and already swaps stage labels for "In review" when
 * the job hides stages from candidates.
 */

import { Layout } from "./components/Layout";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "./components/kit";

interface StageChangedProps {
  recipientName?: string;
  jobTitle?: string;
  dsoName?: string;
  fromStageLabel?: string;
  toStageLabel?: string;
  applicationUrl?: string;
}

export function StageChanged({
  recipientName = "there",
  jobTitle = "the role",
  dsoName = "the hiring team",
  toStageLabel = "Reviewed",
  applicationUrl = "https://dsohire.com",
}: StageChangedProps) {
  const named = recipientName && recipientName !== "there";
  return (
    <Layout
      audience="candidate"
      previewText={`Your application for ${jobTitle} is now in ${toStageLabel}`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
    >
      <StatusLabel>Application update</StatusLabel>
      <Headline>{named ? `${recipientName}, here's an update` : "An update on your application"}</Headline>
      <Paragraph>Your application is now in {toStageLabel}.</Paragraph>
      <SummaryCard
        rows={[
          { label: "Role", value: jobTitle },
          { label: "Practice", value: dsoName },
          { label: "Status", value: toStageLabel },
        ]}
      />
      <Action href={applicationUrl} label="See your application" />
      <FinePrint>The hiring team will reach out when there&apos;s a next step.</FinePrint>
    </Layout>
  );
}

StageChanged.PreviewProps = {
  recipientName: "Maria",
  jobTitle: "Front Desk Coordinator",
  dsoName: "Secure Dentures and Implants",
  fromStageLabel: "New",
  toStageLabel: "Interview",
  applicationUrl: "https://dsohire.com/candidate/dashboard",
} satisfies StageChangedProps;

export default StageChanged;
