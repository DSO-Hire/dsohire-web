/**
 * PracticeFitDigest (candidate): weekly roles that fit their profile.
 * Commercial mail: postal address plus one-click unsubscribe. Each job's
 * `dso_name` is already the masked display name from the cron.
 */

import { Layout } from "../components/Layout";
import { brand } from "../lib/brand";
import { Action, Headline, ItemList, Paragraph, StatusLabel } from "../components/kit";

export interface PracticeFitDigestJob {
  title: string;
  /** Masked display name (practice name when affiliation is private). May be null. */
  dso_name: string | null;
  /** "City, ST", or null when no location is set. */
  location_label: string | null;
  /** Bucket label, e.g. "Excellent fit" / "Strong fit". */
  bucket_label: string;
  url: string;
}

export interface PracticeFitDigestProps {
  recipientFirstName?: string;
  /** "new" = fresh high-fit matches; "fallback" = broader roles (monthly catch-up). */
  variant?: "new" | "fallback";
  jobs?: PracticeFitDigestJob[];
  /** Link to the candidate's full matches feed. */
  matchesUrl?: string;
  /** Tokenized one-click unsubscribe for "Job alerts & recommendations". */
  unsubscribeUrl?: string;
}

export function PracticeFitDigest({
  recipientFirstName = "there",
  variant = "new",
  jobs = [],
  matchesUrl = "https://dsohire.com/candidate/dashboard",
  unsubscribeUrl,
}: PracticeFitDigestProps) {
  const count = jobs.length;
  const isNew = variant === "new";
  const named = recipientFirstName && recipientFirstName !== "there";
  return (
    <Layout
      audience="candidate"
      commercial
      previewText={
        isNew
          ? `${count} new PracticeFit match${count === 1 ? "" : "es"} this week`
          : "A few roles worth a look this week"
      }
      reason="You're getting this because PracticeFit match alerts are on for your account."
      unsubscribe={{
        href: unsubscribeUrl ?? brand.candidateEmailSettingsUrl,
        label: "Unsubscribe from match alerts",
      }}
    >
      <StatusLabel>Your weekly matches</StatusLabel>
      <Headline>
        {isNew ? `${count} new role${count === 1 ? "" : "s"} that fit you` : "Roles worth a look this week"}
      </Headline>
      <Paragraph>
        {named ? `${recipientFirstName}, ` : ""}
        {isNew
          ? "here are this week's best new matches, ranked by how closely they fit what you're looking for."
          : "nothing brand-new cleared the bar this week, so here are a few roles still worth a look."}
      </Paragraph>
      <ItemList
        items={jobs.map((job) => ({
          title: job.title,
          href: job.url,
          meta: [job.bucket_label, job.dso_name ?? "A dental practice", job.location_label]
            .filter(Boolean)
            .join(" · "),
        }))}
      />
      <Action href={matchesUrl} label="See all your matches" />
    </Layout>
  );
}

PracticeFitDigest.PreviewProps = {
  recipientFirstName: "Maria",
  variant: "new",
  jobs: [
    { title: "Front Desk Coordinator", dso_name: "Secure Dentures and Implants", location_label: "Tulsa, OK", bucket_label: "Strong fit", url: "https://dsohire.com/jobs" },
    { title: "Treatment Coordinator", dso_name: "Dental Office in Owasso", location_label: "Owasso, OK", bucket_label: "Good fit", url: "https://dsohire.com/jobs" },
  ],
  unsubscribeUrl: "https://dsohire.com/unsubscribe?t=preview",
} satisfies PracticeFitDigestProps;

export default PracticeFitDigest;
