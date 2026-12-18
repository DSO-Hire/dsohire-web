/**
 * ProspectInterest (candidate): a DSO found the candidate in the talent pool
 * and reached out. The body is the DSO's own words, rendered exactly as
 * written. The candidate stays anonymous to the DSO until they reply or apply.
 */

import { Layout } from "../components/Layout";
import { Action, FinePrint, Headline, Quote, StatusLabel } from "../components/kit";

interface ProspectInterestProps {
  dsoName?: string;
  /** DSO-authored body. */
  messageBody?: string;
  threadUrl?: string;
  /** One-click unsubscribe, when the sender provides one. */
  unsubscribeUrl?: string;
}

export function ProspectInterest({
  dsoName = "A dental group",
  messageBody = "We came across your profile on DSO Hire and think you could be a great fit.",
  threadUrl = "https://dsohire.com/candidate/prospects",
  unsubscribeUrl,
}: ProspectInterestProps) {
  return (
    <Layout
      audience="candidate"
      commercial
      previewText={`${dsoName} is interested in you on DSO Hire`}
      reason="You're getting this because your DSO Hire profile is visible to employers."
      unsubscribe={unsubscribeUrl ? { href: unsubscribeUrl, label: "Unsubscribe" } : undefined}
    >
      <StatusLabel>Interest from an employer</StatusLabel>
      <Headline>{dsoName} is interested in you</Headline>
      <Quote from={dsoName}>{messageBody}</Quote>
      <Action href={threadUrl} label="View and reply" />
      <FinePrint>
        You stay anonymous until you reply or apply. You can reply, mute or block
        them from the conversation, and they never see your email address.
      </FinePrint>
    </Layout>
  );
}

ProspectInterest.PreviewProps = {
  dsoName: "Secure Dentures and Implants",
  messageBody:
    "Hi there,\nWe're opening a second Tulsa office in January and your front desk experience caught our eye. Would you be open to talking?",
  threadUrl: "https://dsohire.com/candidate/prospects",
} satisfies ProspectInterestProps;

export default ProspectInterest;
