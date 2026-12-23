/** FounderPulse (founder only): the daily or weekly business numbers. */

import { Layout } from "../components/Layout";
import { Action, ItemList, SectionHeading, StatRow, StatusLabel } from "../components/kit";
import { Text } from "@react-email/components";
import { brand } from "../lib/brand";

export interface FounderPulseChannel {
  channel: string;
  visitors: number;
}

export interface FounderPulseProps {
  rangeLabel?: string;
  cadence?: "weekly" | "daily";
  visitors?: number;
  visitorsPrev?: number;
  pageviews?: number;
  employerSignups?: number;
  candidateSignups?: number;
  paid?: number;
  topChannels?: FounderPulseChannel[];
  dashboardUrl?: string;
}

function delta(now: number, prev: number, cadence: "weekly" | "daily"): string {
  const d = now - prev;
  const vs = cadence === "daily" ? "vs day before" : "vs last week";
  if (d === 0) return `same ${vs.replace("vs ", "as ")}`;
  return d > 0 ? `+${d} ${vs}` : `${d} ${vs}`;
}

export function FounderPulse({
  rangeLabel = "this week",
  cadence = "weekly",
  visitors = 0,
  visitorsPrev = 0,
  pageviews = 0,
  employerSignups = 0,
  candidateSignups = 0,
  paid = 0,
  topChannels = [],
  dashboardUrl = "https://dsohire.com/admin/analytics",
}: FounderPulseProps) {
  return (
    <Layout
      audience="founder"
      previewText={`${visitors} visitors, ${employerSignups + candidateSignups} signups, ${paid} paid`}
      reason={`Founder pulse · ${rangeLabel}`}
    >
      <StatusLabel align="left">{cadence === "daily" ? "Daily pulse" : "Weekly pulse"} · {rangeLabel}</StatusLabel>
      <Text className="dh-ink" style={lead}>
        How the business moved {cadence === "daily" ? "yesterday" : "over the past 7 days"}.
      </Text>
      <StatRow
        stats={[
          { label: "Visitors", value: visitors, note: delta(visitors, visitorsPrev, cadence) },
          { label: "Pageviews", value: pageviews },
          { label: "Paid", value: paid },
        ]}
      />
      <StatRow
        stats={[
          { label: "Employer signups", value: employerSignups },
          { label: "Candidate signups", value: candidateSignups },
        ]}
      />
      {topChannels.length > 0 && (
        <>
          <SectionHeading>Top channels</SectionHeading>
          <ItemList items={topChannels.map((c) => ({ title: c.channel, meta: `${c.visitors} visitors` }))} />
        </>
      )}
      <Action href={dashboardUrl} label="Open the dashboard" />
    </Layout>
  );
}

const lead = { fontSize: "17px", lineHeight: "25px", fontWeight: 600, color: brand.ink, margin: "0 0 4px" };

FounderPulse.PreviewProps = {
  rangeLabel: "Dec 11 to Dec 17",
  cadence: "weekly",
  visitors: 147,
  visitorsPrev: 121,
  pageviews: 612,
  employerSignups: 2,
  candidateSignups: 9,
  paid: 1,
  topChannels: [
    { channel: "LinkedIn", visitors: 58 },
    { channel: "Google", visitors: 41 },
    { channel: "Direct", visitors: 30 },
  ],
} satisfies FounderPulseProps;

export default FounderPulse;
