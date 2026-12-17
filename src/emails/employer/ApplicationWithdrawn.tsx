/** ApplicationWithdrawn: tells the office an applicant pulled out. */

import { Heading, Section, Text } from "@react-email/components";
import { Layout } from "../components/Layout";
import { PrimaryButton } from "../components/PrimaryButton";
import { brand } from "../lib/brand";

interface ApplicationWithdrawnProps {
  recipientName: string | null;
  applicant: string;
  jobTitle: string;
  detailUrl: string;
}

export function ApplicationWithdrawn({
  recipientName,
  applicant,
  jobTitle,
  detailUrl,
}: ApplicationWithdrawnProps) {
  return (
    <Layout previewText={`${applicant} withdrew from ${jobTitle}`}>
      <Heading style={heading}>An applicant withdrew</Heading>
      <Text style={paragraph}>
        {recipientName ? `Hi ${recipientName}, ` : ""}
        {applicant} withdrew their application for {jobTitle}. If you had an interview planned, you
        can take it off your calendar.
      </Text>
      <Section style={{ margin: "24px 0" }}>
        <PrimaryButton href={detailUrl}>View the application</PrimaryButton>
      </Section>
    </Layout>
  );
}

export default ApplicationWithdrawn;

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
