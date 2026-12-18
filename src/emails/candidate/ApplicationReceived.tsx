/**
 * ApplicationReceived (candidate): confirmation after they apply.
 *
 * Sent server-side after the `applications` row insert succeeds. The link
 * is also their first way into /candidate/dashboard, since applying creates
 * the account passively.
 */

import { Layout } from "../components/Layout";
import {
  Action,
  FinePrint,
  Headline,
  Paragraph,
  SignOff,
  StatusLabel,
  SummaryCard,
} from "../components/kit";

interface ApplicationReceivedProps {
  candidateName?: string;
  jobTitle?: string;
  dsoName?: string;
  trackingUrl?: string;
}

export function ApplicationReceived({
  candidateName = "there",
  jobTitle = "Dental Hygienist",
  dsoName = "SmileBright DSO",
  trackingUrl = "https://dsohire.com/candidate/auth/callback?token=preview",
}: ApplicationReceivedProps) {
  return (
    <Layout
      audience="candidate"
      previewText={`Your application for ${jobTitle} at ${dsoName} was received`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
    >
      <StatusLabel>Application received</StatusLabel>
      <Headline>
        {candidateName && candidateName !== "there"
          ? `Thanks for applying, ${candidateName}`
          : "Thanks for applying"}
      </Headline>
      <Paragraph>
        It&apos;s with the hiring team now. We&apos;ll email you the moment they
        review it or move it forward.
      </Paragraph>

      <SummaryCard
        rows={[
          { label: "Role", value: jobTitle },
          { label: "Practice", value: dsoName },
        ]}
      />

      <Action href={trackingUrl} label="Track my application" />

      <FinePrint>
        Applied as a guest? We&apos;ll email you a code to sign in, no password
        needed. Questions? Just reply to this email.
      </FinePrint>

      <SignOff line="Good luck," />
    </Layout>
  );
}

ApplicationReceived.PreviewProps = {
  candidateName: "Maria",
  jobTitle: "Front Desk Coordinator",
  dsoName: "Secure Dentures and Implants",
  trackingUrl: "https://dsohire.com/candidate/dashboard",
} satisfies ApplicationReceivedProps;

export default ApplicationReceived;
