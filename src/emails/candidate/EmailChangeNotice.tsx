/**
 * EmailChangeNotice (candidate, sent to the OLD address): someone asked to
 * move the account to a new email. One button revokes it.
 */

import { Layout } from "../components/Layout";
import { Action, FinePrint, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

interface EmailChangeNoticeProps {
  currentEmail: string;
  newEmail: string;
  revokeUrl: string;
  expiresInMinutes: number;
}

export function EmailChangeNotice({ currentEmail, newEmail, revokeUrl, expiresInMinutes }: EmailChangeNoticeProps) {
  return (
    <Layout
      audience="general"
      previewText="Someone asked to change the email on your DSO Hire account"
      reason="You're getting this because it's the email on your DSO Hire account."
    >
      <StatusLabel tone="neutral">Security notice</StatusLabel>
      <Headline>Was this you?</Headline>
      <Paragraph>
        Someone, most likely you, asked to move your DSO Hire account to a new email.
        If it was you, there&apos;s nothing to do.
      </Paragraph>
      <SummaryCard
        rows={[
          { label: "From", value: currentEmail },
          { label: "To", value: newEmail },
        ]}
      />
      <Action href={revokeUrl} label="It wasn't me, cancel it" />
      <FinePrint>
        This link works for {expiresInMinutes} minutes. After that the request expires on
        its own.
      </FinePrint>
    </Layout>
  );
}

EmailChangeNotice.PreviewProps = {
  currentEmail: "maria@example.com",
  newEmail: "maria.lopez@example.com",
  revokeUrl: "https://dsohire.com/auth/email-change/revoke?id=preview",
  expiresInMinutes: 15,
} satisfies EmailChangeNoticeProps;

export default EmailChangeNotice;
