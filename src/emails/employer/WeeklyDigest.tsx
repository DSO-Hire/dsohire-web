/**
 * WeeklyDigest (employer owners and admins): the week's hiring numbers, the
 * most-applied jobs and candidates who have waited too long. Commercial-style
 * mail: postal address plus one-click unsubscribe.
 */

import { Layout } from "../components/Layout";
import { brand } from "../lib/brand";
import {
  Action,
  Headline,
  ItemList,
  Paragraph,
  SectionHeading,
  StatRow,
  StatusLabel,
} from "../components/kit";

export interface WeeklyDigestTopJob {
  title: string;
  apps_this_week: number;
  url: string;
}

export interface WeeklyDigestStaleCandidate {
  name: string;
  job_title: string;
  stage_label: string;
  days_in_stage: number;
  url: string;
}

export interface WeeklyDigestProps {
  recipientFirstName?: string;
  dsoName?: string;
  weekRangeLabel?: string;
  applicationsThisWeek?: number;
  applicationsLastWeek?: number;
  hiresThisWeek?: number;
  openRoles?: number;
  topJobs?: WeeklyDigestTopJob[];
  staleCandidates?: WeeklyDigestStaleCandidate[];
  dashboardUrl?: string;
  /**
   * Tokenized one-click unsubscribe URL for the "Performance summaries"
   * category (no login). Built per-recipient via
   * unsubscribePageUrlForEvent(userId, "employer.weekly_digest"). When omitted
   * (e.g. in preview), we fall back to the logged-in settings link.
   */
  unsubscribeUrl?: string;
}

export function WeeklyDigest({
  recipientFirstName = "there",
  dsoName = "your DSO",
  weekRangeLabel = "May 5 to May 11",
  applicationsThisWeek = 0,
  applicationsLastWeek = 0,
  hiresThisWeek = 0,
  openRoles = 0,
  topJobs = [],
  staleCandidates = [],
  dashboardUrl = "https://dsohire.com/employer/reports",
  unsubscribeUrl,
}: WeeklyDigestProps) {
  const delta = applicationsThisWeek - applicationsLastWeek;
  const deltaLabel = delta === 0 ? "same as last week" : delta > 0 ? `+${delta} vs last week` : `${delta} vs last week`;
  const quiet = applicationsThisWeek === 0 && hiresThisWeek === 0;
  const named = recipientFirstName && recipientFirstName !== "there";
  return (
    <Layout
      audience="employer"
      commercial
      previewText={`${applicationsThisWeek} applications and ${hiresThisWeek} hire${hiresThisWeek === 1 ? "" : "s"} this week`}
      reason={`You're getting this because you're an owner or admin on ${dsoName}.`}
      unsubscribe={{
        href: unsubscribeUrl ?? brand.employerEmailSettingsUrl,
        label: "Unsubscribe from weekly digests",
      }}
    >
      <StatusLabel>Your week · {weekRangeLabel}</StatusLabel>
      <Headline>{quiet ? "A quiet week" : "Here's your hiring week"}</Headline>
      <Paragraph>
        {named ? `${recipientFirstName}, here's` : "Here's"} how hiring moved at {dsoName} over the past 7 days.
      </Paragraph>
      <StatRow
        stats={[
          { label: "Applications", value: applicationsThisWeek, note: deltaLabel },
          { label: "Hires", value: hiresThisWeek },
          { label: "Open roles", value: openRoles },
        ]}
      />
      {topJobs.length > 0 && (
        <>
          <SectionHeading>Most applied this week</SectionHeading>
          <ItemList
            items={topJobs.map((job) => ({
              title: job.title,
              href: job.url,
              meta: `${job.apps_this_week} application${job.apps_this_week === 1 ? "" : "s"}`,
            }))}
          />
        </>
      )}
      {staleCandidates.length > 0 && (
        <>
          <SectionHeading>Waiting more than 14 days</SectionHeading>
          <ItemList
            items={staleCandidates.map((c) => ({
              title: c.name,
              href: c.url,
              meta: `${c.job_title} · ${c.stage_label} · ${c.days_in_stage} days`,
            }))}
          />
        </>
      )}
      <Action href={dashboardUrl} label="Open the dashboard" />
    </Layout>
  );
}

WeeklyDigest.PreviewProps = {
  recipientFirstName: "Jeremy",
  dsoName: "Secure Dentures and Implants",
  weekRangeLabel: "Dec 11 to Dec 17",
  applicationsThisWeek: 7,
  applicationsLastWeek: 4,
  hiresThisWeek: 1,
  openRoles: 3,
  topJobs: [
    { title: "Front Desk Coordinator", apps_this_week: 4, url: "https://dsohire.com/employer/dashboard" },
    { title: "Associate Dentist", apps_this_week: 3, url: "https://dsohire.com/employer/dashboard" },
  ],
  staleCandidates: [
    { name: "Sam Rivera", job_title: "Associate Dentist", stage_label: "Reviewed", days_in_stage: 16, url: "https://dsohire.com/employer/dashboard" },
  ],
  dashboardUrl: "https://dsohire.com/employer/dashboard",
} satisfies WeeklyDigestProps;

export default WeeklyDigest;
