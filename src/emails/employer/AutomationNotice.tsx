/** AutomationNotice (employer): one of the team's automations fired. */

import { Layout } from "../components/Layout";
import { brand } from "../lib/brand";
import { Action, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

interface AutomationNoticeProps {
  recipientName?: string;
  ruleName?: string;
  headline?: string;
  body?: string;
  applicationUrl?: string;
}

export function AutomationNotice({
  ruleName = "An automation",
  headline = "An automation ran",
  body = "One of your hiring automations matched an application.",
  applicationUrl = "https://dsohire.com/employer/applications",
}: AutomationNoticeProps) {
  return (
    <Layout
      audience="employer"
      previewText={headline}
      reason="You're getting this because a teammate set up an automation to notify you."
    >
      <StatusLabel>Automation</StatusLabel>
      <Headline>{headline}</Headline>
      <Paragraph>{body}</Paragraph>
      <SummaryCard rows={[{ label: "Rule", value: ruleName }]} />
      <Action
        href={applicationUrl}
        label="Open the application"
        secondary={{ href: `${brand.siteUrl}/employer/automations`, label: "Manage automations" }}
      />
    </Layout>
  );
}

AutomationNotice.PreviewProps = {
  ruleName: "Stale application alert",
  headline: "An application has waited 5 days",
  body: "Maria Lopez's application for Front Desk Coordinator hasn't moved in 5 days.",
  applicationUrl: "https://dsohire.com/employer/dashboard",
} satisfies AutomationNoticeProps;

export default AutomationNotice;
