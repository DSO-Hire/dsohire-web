/**
 * InterviewReminder (shared): the day-before and hour-before reminders for
 * both sides. `dsoName` is masked by the caller for the candidate copy.
 */

import { formatInterviewTime } from "./InterviewBooked";
import { Layout } from "./components/Layout";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "./components/kit";

export interface InterviewReminderProps {
  recipientName?: string | null;
  audience: "candidate" | "employer";
  windowLabel: "tomorrow" | "in an hour";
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

export function InterviewReminder({
  recipientName = null,
  audience,
  windowLabel,
  dsoName = "the practice",
  jobTitle = "the role",
  candidateName = null,
  startAtIso,
  durationMinutes,
  kindLabel,
  locationText,
  detailUrl,
  recipientTimezone = "America/Chicago",
}: InterviewReminderProps) {
  const when = formatInterviewTime(startAtIso, recipientTimezone);
  const tomorrow = windowLabel === "tomorrow";
  const candidate = audience === "candidate";
  const label = tomorrow ? "Interview tomorrow" : "Interview in 1 hour";
  const headline = candidate
    ? tomorrow
      ? "Your interview is tomorrow"
      : "Your interview starts soon"
    : `${candidateName ?? "Your candidate"} ${tomorrow ? "interviews tomorrow" : "interviews in an hour"}`;
  return (
    <Layout audience={audience} previewText={`${label}: ${when}`}>
      <StatusLabel>{label}</StatusLabel>
      <Headline>{headline}</Headline>
      <Paragraph>
        {candidate
          ? `${recipientName ? `${recipientName}, a` : "A"} quick reminder about your interview with ${dsoName}. You've got this.`
          : "A good moment to skim their resume and screening answers."}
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

InterviewReminder.PreviewProps = {
  recipientName: "Maria",
  audience: "candidate",
  windowLabel: "tomorrow",
  dsoName: "Secure Dentures and Implants",
  jobTitle: "Front Desk Coordinator",
  startAtIso: "2026-12-22T16:00:00.000Z",
  durationMinutes: 30,
  kindLabel: "In person",
  locationText: "Tulsa, OK",
  detailUrl: "https://dsohire.com/candidate/dashboard",
} satisfies InterviewReminderProps;

export default InterviewReminder;
