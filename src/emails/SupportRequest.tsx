/**
 * SupportRequest (founder/support inbox): a customer sent a support message.
 * Their message is shown exactly as written. Reply-to is the customer.
 */

import { Layout } from "./components/Layout";
import { Action, FinePrint, ItemList, Quote, SectionHeading, StatusLabel, SummaryCard } from "./components/kit";
import { Text } from "@react-email/components";
import { brand } from "./lib/brand";

interface RecentEvent {
  event_kind: string;
  summary: string;
  created_at: string;
}

interface SupportRequestProps {
  authorEmail: string;
  authorName: string;
  dsoName: string;
  role: string;
  tier: string;
  pageUrl: string;
  pageTitle: string | null;
  body: string;
  recentEvents: RecentEvent[];
  requestId: string;
  adminUrl: string;
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" });
}

export function SupportRequest({
  authorEmail = "user@example.com",
  authorName = "User",
  dsoName = "Sample DSO",
  role = "owner",
  tier = "solo",
  pageUrl = "https://dsohire.com",
  pageTitle = null,
  body = "I need help with...",
  recentEvents = [],
  requestId = "00000000-0000-0000-0000-000000000000",
  adminUrl = "https://dsohire.com/admin/support",
}: SupportRequestProps) {
  return (
    <Layout audience="founder" previewText={`Support request from ${authorName}`} reason={`Support request ${requestId}`}>
      <StatusLabel align="left">Support request</StatusLabel>
      <Text className="dh-ink" style={lead}>
        {authorName} at {dsoName}
      </Text>
      <Quote from={authorName}>{body}</Quote>
      <SummaryCard
        rows={[
          { label: "Email", value: authorEmail },
          { label: "Role", value: role },
          { label: "Plan", value: tier },
          { label: "Page", value: pageTitle ?? pageUrl },
        ]}
      />
      {recentEvents.length > 0 && (
        <>
          <SectionHeading>Recent activity</SectionHeading>
          <ItemList items={recentEvents.map((e) => ({ title: e.summary, meta: when(e.created_at) }))} />
        </>
      )}
      <Action href={adminUrl} label="Open in support admin" secondary={{ href: pageUrl, label: "Open the page they were on" }} />
      <FinePrint>Reply to this email and it goes straight to {authorEmail}.</FinePrint>
    </Layout>
  );
}

const lead = { fontSize: "19px", lineHeight: "27px", fontWeight: 600, color: brand.ink, margin: "0 0 4px" };

SupportRequest.PreviewProps = {
  authorEmail: "jeremy@example.com",
  authorName: "Jeremy",
  dsoName: "Secure Dentures and Implants",
  role: "owner",
  tier: "growth",
  pageUrl: "https://dsohire.com/employer/jobs",
  pageTitle: "Jobs",
  body: "How do I add a second office to an existing job?",
  recentEvents: [{ event_kind: "job.updated", summary: "job: updated", created_at: "2026-12-18T16:02:00.000Z" }],
  requestId: "3f2a9c1e-0000-0000-0000-000000000000",
  adminUrl: "https://dsohire.com/admin/support",
} satisfies SupportRequestProps;

export default SupportRequest;
