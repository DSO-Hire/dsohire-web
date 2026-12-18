/**
 * JobAlertMatch (candidate): new jobs matching a saved search. Commercial
 * mail: carries the postal address and a one-click unsubscribe. Each job's
 * `dso_name` is already the masked display name from the cron.
 */

import { Layout } from "../components/Layout";
import { Action, Headline, ItemList, Paragraph, StatusLabel } from "../components/kit";

export interface JobAlertMatchJob {
  title: string;
  /** Masked display name (practice name when affiliation is private). May be null. */
  dso_name: string | null;
  /** "City, ST", or null when no location is set. */
  location_label: string | null;
  /** Comp line, or null when the role has no published range. */
  comp_label: string | null;
  url: string;
}

export interface JobAlertMatchProps {
  recipientFirstName?: string;
  /** The saved search's (possibly candidate-renamed) name. */
  searchName?: string;
  jobs?: JobAlertMatchJob[];
  /** Link back to /jobs with the saved filters applied. */
  searchUrl?: string;
  /** Where saved searches are managed. */
  manageUrl?: string;
  /** Tokenized one-click unsubscribe URL for the candidate.jobs category. */
  unsubscribeUrl?: string;
}

export function JobAlertMatch({
  recipientFirstName = "there",
  searchName = "your saved search",
  jobs = [],
  searchUrl = "https://dsohire.com/jobs",
  manageUrl = "https://dsohire.com/candidate/settings/credentials",
  unsubscribeUrl,
}: JobAlertMatchProps) {
  const count = jobs.length;
  const noun = `new job${count === 1 ? "" : "s"}`;
  const named = recipientFirstName && recipientFirstName !== "there";
  return (
    <Layout
      audience="candidate"
      commercial
      previewText={`${count} ${noun} match “${searchName}”`}
      reason="You're getting this because you turned on alerts for a saved search."
      unsubscribe={unsubscribeUrl ? { href: unsubscribeUrl, label: "Unsubscribe from job alerts" } : undefined}
    >
      <StatusLabel>Job alert</StatusLabel>
      <Headline>
        {count} {noun} for you
      </Headline>
      <Paragraph>
        {named ? `${recipientFirstName}, these` : "These"} just posted and match &ldquo;{searchName}&rdquo;.
      </Paragraph>
      <ItemList
        items={jobs.map((job) => ({
          title: job.title,
          href: job.url,
          meta: [job.dso_name ?? "A dental practice", job.location_label, job.comp_label]
            .filter(Boolean)
            .join(" · "),
        }))}
      />
      <Action
        href={searchUrl}
        label="See all matching jobs"
        secondary={{ href: manageUrl, label: "Manage saved searches" }}
      />
    </Layout>
  );
}

JobAlertMatch.PreviewProps = {
  recipientFirstName: "Maria",
  searchName: "Front desk near Tulsa",
  jobs: [
    { title: "Front Desk Coordinator", dso_name: "Secure Dentures and Implants", location_label: "Tulsa, OK", comp_label: "$18 to $22 an hour", url: "https://dsohire.com/jobs" },
    { title: "Patient Care Coordinator", dso_name: "Dental Office in Broken Arrow", location_label: "Broken Arrow, OK", comp_label: null, url: "https://dsohire.com/jobs" },
  ],
  searchUrl: "https://dsohire.com/jobs",
  unsubscribeUrl: "https://dsohire.com/unsubscribe?t=preview",
} satisfies JobAlertMatchProps;

export default JobAlertMatch;
