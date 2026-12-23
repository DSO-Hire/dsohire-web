/**
 * SupportEscalation (founder/support inbox): a customer escalated a Claude
 * support chat to a person. The transcript is shown exactly as written.
 */

import { Layout } from "./components/Layout";
import { Action, FinePrint, ItemList, Quote, SectionHeading, StatusLabel, SummaryCard } from "./components/kit";
import { Text } from "@react-email/components";
import { brand } from "./lib/brand";

interface TranscriptMessage {
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

interface RecentEvent {
  event_kind: string;
  summary: string;
  created_at: string;
}

interface SupportEscalationProps {
  authorEmail: string;
  authorName: string;
  dsoName: string;
  tier: string;
  pageUrl: string;
  pageTitle: string | null;
  transcript: TranscriptMessage[];
  recentEvents: RecentEvent[];
  requestId: string;
  adminUrl: string;
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" });
}

export function SupportEscalation({
  authorEmail = "user@example.com",
  authorName = "User",
  dsoName = "Sample DSO",
  tier = "solo",
  pageUrl = "https://dsohire.com",
  pageTitle = null,
  transcript = [],
  recentEvents = [],
  requestId = "00000000-0000-0000-0000-000000000000",
  adminUrl = "https://dsohire.com/admin/support",
}: SupportEscalationProps) {
  return (
    <Layout audience="founder" previewText={`${authorName} escalated a support chat (${dsoName})`} reason={`Support escalation ${requestId}`}>
      <StatusLabel align="left">Escalated from support chat</StatusLabel>
      <Text className="dh-ink" style={lead}>
        {authorName} at {dsoName}
      </Text>
      <SummaryCard
        rows={[
          { label: "Email", value: authorEmail },
          { label: "Plan", value: tier },
          { label: "Page", value: pageTitle ?? pageUrl },
        ]}
      />
      <SectionHeading>Conversation ({transcript.length} messages)</SectionHeading>
      {transcript.length === 0 ? (
        <Text className="dh-slate" style={empty}>They escalated before sending anything.</Text>
      ) : (
        transcript.map((m, i) => (
          <Quote key={i} from={`${m.role === "user" ? authorName : "Claude"} · ${when(m.created_at)}`}>
            {m.content}
          </Quote>
        ))
      )}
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

const lead = { fontSize: "19px", lineHeight: "27px", fontWeight: 600, color: brand.ink, margin: "0 0 16px" };
const empty = { fontSize: "15px", color: brand.slate, margin: "12px 0 0" };

SupportEscalation.PreviewProps = {
  authorEmail: "jeremy@example.com",
  authorName: "Jeremy",
  dsoName: "Secure Dentures and Implants",
  tier: "growth",
  pageUrl: "https://dsohire.com/employer/billing",
  pageTitle: "Billing",
  transcript: [
    { role: "user", content: "I was charged twice this month.", created_at: "2026-12-18T15:58:00.000Z" },
    { role: "assistant", content: "I'm sorry about that. I'll get a person to look at it right away.", created_at: "2026-12-18T15:58:20.000Z" },
  ],
  recentEvents: [],
  requestId: "7b1d2e4f-0000-0000-0000-000000000000",
  adminUrl: "https://dsohire.com/admin/support",
} satisfies SupportEscalationProps;

export default SupportEscalation;
