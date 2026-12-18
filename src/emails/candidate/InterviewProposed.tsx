/**
 * InterviewProposed (candidate): the office offered interview times. The
 * optional message is the hiring team's own words, shown exactly as written.
 * `dsoName` is masked by the caller.
 */

import { Layout } from "../components/Layout";
import {
  Action,
  FinePrint,
  Headline,
  Paragraph,
  Quote,
  StatusLabel,
  SummaryCard,
} from "../components/kit";

export interface InterviewProposedProps {
  candidateFirstName?: string | null;
  dsoName?: string;
  jobTitle?: string;
  kindLabel?: string;
  durationMinutes?: number;
  message?: string | null;
  locationText?: string | null;
  proposedStartsIso?: string[];
  pickUrl?: string;
  /** IANA timezone the recipient prefers; defaults to America/Chicago. */
  recipientTimezone?: string;
}

function formatSlot(iso: string, timezone: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: timezone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  });
}

export function InterviewProposed({
  candidateFirstName = null,
  dsoName = "the practice",
  jobTitle = "the role",
  kindLabel = "Interview",
  durationMinutes = 30,
  message = null,
  locationText = null,
  proposedStartsIso = [],
  pickUrl = "https://dsohire.com/candidate/dashboard",
  recipientTimezone = "America/Chicago",
}: InterviewProposedProps) {
  const one = proposedStartsIso.length === 1;
  return (
    <Layout
      audience="candidate"
      previewText={`${dsoName} wants to interview you for ${jobTitle}`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
    >
      <StatusLabel>Interview request</StatusLabel>
      <Headline>
        {candidateFirstName ? `${candidateFirstName}, they'd like to meet you` : "They'd like to meet you"}
      </Headline>
      <Paragraph>
        {dsoName} offered {one ? "a time" : "a few times"} to interview for {jobTitle}.
        Pick the one that works best.
      </Paragraph>
      {message && <Quote from={dsoName}>{message}</Quote>}
      <SummaryCard
        rows={[
          ...proposedStartsIso.map((iso, i) => ({
            label: one ? "Time" : `Option ${i + 1}`,
            value: formatSlot(iso, recipientTimezone),
          })),
          { label: "Length", value: `${durationMinutes} minutes` },
          { label: "Type", value: kindLabel },
          { label: "Where", value: locationText },
        ]}
      />
      <Action href={pickUrl} label="Pick a time" />
      <FinePrint>None of these work? Reply to this email and they can offer new ones.</FinePrint>
    </Layout>
  );
}

InterviewProposed.PreviewProps = {
  candidateFirstName: "Maria",
  dsoName: "Secure Dentures and Implants",
  jobTitle: "Front Desk Coordinator",
  kindLabel: "Video call",
  durationMinutes: 30,
  message: "Looking forward to meeting you. These are all Central time.",
  proposedStartsIso: ["2026-12-22T16:00:00.000Z", "2026-12-22T20:00:00.000Z", "2026-12-23T15:30:00.000Z"],
  pickUrl: "https://dsohire.com/candidate/dashboard",
} satisfies InterviewProposedProps;

export default InterviewProposed;
