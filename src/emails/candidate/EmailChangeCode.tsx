/** EmailChangeCode (candidate, sent to the NEW address): the 6-digit code. */

import { Layout } from "../components/Layout";
import { CodeBlock, FinePrint, Headline, Paragraph, StatusLabel } from "../components/kit";

interface EmailChangeCodeProps {
  code: string;
  newEmail: string;
  expiresInMinutes: number;
}

export function EmailChangeCode({ code, newEmail, expiresInMinutes }: EmailChangeCodeProps) {
  return (
    <Layout
      audience="general"
      previewText={`Your code is ${code}`}
      reason="You're getting this because someone asked to move a DSO Hire account to this address."
    >
      <StatusLabel>Confirm your new email</StatusLabel>
      <Headline>Here&apos;s your code</Headline>
      <Paragraph>Enter it on the Settings page to move your account to {newEmail}.</Paragraph>
      <CodeBlock code={code} />
      <FinePrint>
        It expires in {expiresInMinutes} minutes. Didn&apos;t ask for this? Ignore this
        email and nothing changes.
      </FinePrint>
    </Layout>
  );
}

EmailChangeCode.PreviewProps = {
  code: "482913",
  newEmail: "maria.lopez@example.com",
  expiresInMinutes: 15,
} satisfies EmailChangeCodeProps;

export default EmailChangeCode;
