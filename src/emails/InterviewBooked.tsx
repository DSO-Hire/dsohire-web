/**
 * InterviewBooked (shared): confirmation sent to the candidate and each
 * hiring-team member after a slot is booked. `dsoName` is masked by the
 * caller for the candidate copy.
 */

import { Layout } from "./components/Layout";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "./components/kit";

export interface InterviewBookedProps {
  recipientName?: string | null;
  audience: "candidate" | "employer";
  dsoName?: string;
  jobTitle?: string;
  candidateName?: string | null;
  startAtIso: string;
  durationMinutes: number;
  kindLabel: string;
  locationText: string | null;
  detailUrl: string;
  /** IANA timezone the recipient prefers; defaults to America/Chicago. */
  recipientTimezone?: string;
}

export function formatInterviewTime(iso: string, timezone: string): string {
  const d = new Date(iso);
  const day = d.toLocaleString("en-US", {
    timeZone: timezone,
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const time = d.toLocaleString("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  });
  return `${day} at ${time}`;
}

export function InterviewBooked({
  recipientName = null,
  audience,
  dsoName = "the practice",
  jobTitle = "the role",
  candidateName = null,
  startAtIso,
  durationMinutes,
  kindLabel,
  locationText,
  detailUrl,
  recipientTimezone = "America/Chicago",
}: InterviewBookedProps) {
  const when = formatInterviewTime(startAtIso, recipientTimezone);
  const candidate = audience === "candidate";
  return (
    <Layout
      audience={audience}
      previewText={candidate ? `Interview confirmed: ${when}` : `Interview booked with ${candidateName ?? "a candidate"}`}
    >
      <StatusLabel>Interview confirmed</StatusLabel>
      <Headline>
        {candidate
          ? recipientName
            ? `You're all set, ${recipientName}`
            : "You're all set"
          : `${candidateName ?? "A candidate"} booked an interview`}
      </Headline>
      <Paragraph>
        {candidate
          ? `Your interview with ${dsoName} is confirmed.`
          : "It's on the application, with the details below."}
      </Paragraph>
      <SummaryCard
        rows={[
          { label: "When", value: when },
          { label: "Length", value: `${durationMinutes} minutes` },
          { label: "Type", value: kindLabel },
          { label: "Candidate", value: candidate ? null : candidateName },
          { label: "Role", value: jobTitle },
          { label: "Where", value: locationText },
        ]}
      />
      <Action href={detailUrl} label={candidate ? "View application" : "Open application"} />
      {candidate && (
        <FinePrint>Need a different time? Reply to this email and they can offer new ones.</FinePrint>
      )}
    </Layout>
  );
}

InterviewBooked.PreviewProps = {
  recipientName: "Maria",
  audience: "candidate",
  dsoName: "Secure Dentures and Implants",
  jobTitle: "Front Desk Coordinator",
  startAtIso: "2026-12-22T16:00:00.000Z",
  durationMinutes: 30,
  kindLabel: "Video call",
  locationText: "Link in your dashboard",
  detailUrl: "https://dsohire.com/candidate/dashboard",
} satisfies InterviewBookedProps;

export default InterviewBooked;
