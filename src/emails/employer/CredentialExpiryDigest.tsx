/**
 * CredentialExpiryDigest (employer owners and admins): licenses or
 * certifications expired or expiring. Counts only; the names stay behind
 * sign-in on purpose. A compliance notice, not marketing, so it carries the
 * "Email settings" link rather than a hard unsubscribe.
 */

import { Layout } from "../components/Layout";
import { Action, Headline, Paragraph, StatRow, StatusLabel } from "../components/kit";

export interface CredentialExpiryDigestProps {
  recipientFirstName?: string;
  dsoName?: string;
  /** Count of credentials already expired. */
  expiredCount?: number;
  /** Count of credentials expiring within 30 days (not yet expired). */
  expiringCount?: number;
  dashboardUrl?: string;
  unsubscribeUrl?: string;
}

export function CredentialExpiryDigest({
  dsoName = "your DSO",
  expiredCount = 0,
  expiringCount = 0,
  dashboardUrl = "https://dsohire.com/employer/dashboard#credentials-expiring",
  unsubscribeUrl,
}: CredentialExpiryDigestProps) {
  const total = expiredCount + expiringCount;
  return (
    <Layout
      audience="employer"
      previewText={`${total} credential${total === 1 ? "" : "s"} need attention`}
      reason={`You're getting this because you're an owner or admin on ${dsoName}.`}
      unsubscribe={unsubscribeUrl ? { href: unsubscribeUrl, label: "Unsubscribe from credential alerts" } : undefined}
    >
      <StatusLabel tone="neutral">Credential alert</StatusLabel>
      <Headline>
        {total} credential{total === 1 ? "" : "s"} need attention
      </Headline>
      <Paragraph>
        Some licenses or certifications for people you&apos;re hiring or have hired are
        expired or expiring soon. For privacy, the names stay behind sign-in.
      </Paragraph>
      <StatRow
        stats={[
          { label: "Expired", value: expiredCount },
          { label: "Expiring in 30 days", value: expiringCount },
        ]}
      />
      <Action href={dashboardUrl} label="Sign in to review" />
    </Layout>
  );
}

CredentialExpiryDigest.PreviewProps = {
  dsoName: "Secure Dentures and Implants",
  expiredCount: 1,
  expiringCount: 3,
  dashboardUrl: "https://dsohire.com/employer/dashboard",
} satisfies CredentialExpiryDigestProps;

export default CredentialExpiryDigest;
