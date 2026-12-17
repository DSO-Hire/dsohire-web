/**
 * InterviewCancelled: tells the other side an interview or offered times are
 * off. The reason typed by whoever cancelled is never included; it is a
 * private note on their side.
 */

import { Heading, Section, Text } from "@react-email/components";
import { Layout } from "./components/Layout";
import { PrimaryButton } from "./components/PrimaryButton";
import { brand } from "./lib/brand";

interface InterviewCancelledProps {
  recipientName: string | null;
  audience: "candidate" | "employer";
  /** Who the interview was with: the office (for candidates) or the applicant. */
  otherParty: string;
  jobTitle: string;
  /** Formatted date and time, or null when only offered times were withdrawn. */
  when: string | null;
  detailUrl: string;
}

export function InterviewCancelled({
  recipientName,
  audience,
  otherParty,
  jobTitle,
  when,
  detailUrl,
}: InterviewCancelledProps) {
  const headline = when ? "Your interview was cancelled" : "The interview times were withdrawn";
  const next =
    audience === "candidate"
      ? "Your application is still open. If they offer new times, we'll email you."
      : "You can offer new times or send a message from the application.";
  return (
    <Layout previewText={`${headline}: ${jobTitle}`}>
      <Heading style={heading}>{headline}</Heading>
      <Text style={paragraph}>
        {recipientName ? `Hi ${recipientName}, ` : ""}
        {when
          ? `your interview with ${otherParty} for ${jobTitle} on ${when} has been cancelled.`
          : `${otherParty} withdrew the interview times they offered for ${jobTitle}.`}
      </Text>
      <Text style={paragraph}>{next}</Text>
      <Section style={{ margin: "24px 0" }}>
        <PrimaryButton href={detailUrl}>View the application</PrimaryButton>
      </Section>
    </Layout>
  );
}

export default InterviewCancelled;

const heading = {
  color: brand.ink,
  fontSize: "24px",
  fontWeight: 800,
  letterSpacing: "-0.5px",
  lineHeight: "1.25",
  margin: "0 0 16px",
};

const paragraph = {
  color: brand.ink,
  fontSize: "15px",
  lineHeight: "1.6",
  margin: "0 0 16px",
};
