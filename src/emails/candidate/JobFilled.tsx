/**
 * JobFilled (candidate): the office marked the job filled and chose to tell
 * the people still in the running. `messageBody` is our default wording or
 * the office's own, rendered exactly as written. `practiceName` is masked by
 * the caller when the DSO hides its affiliation.
 */

import { Layout } from "../components/Layout";
import { Action, Headline, Paragraph, StatusLabel, SummaryCard } from "../components/kit";

interface JobFilledProps {
  jobTitle: string;
  practiceName: string;
  messageBody: string;
  applicationUrl: string;
  jobsUrl: string;
}

export function JobFilled({ jobTitle, practiceName, messageBody, applicationUrl, jobsUrl }: JobFilledProps) {
  const paragraphs = messageBody.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  return (
    <Layout
      audience="candidate"
      previewText={`An update on your application for ${jobTitle}`}
      reason={`You're getting this because you applied for ${jobTitle} on DSO Hire.`}
    >
      <StatusLabel tone="neutral">Application update</StatusLabel>
      <Headline>This job has been filled</Headline>
      {paragraphs.map((p, i) => (
        <Paragraph key={i} align={paragraphs.length > 1 ? "left" : "center"}>
          {p}
        </Paragraph>
      ))}
      <SummaryCard
        rows={[
          { label: "Role", value: jobTitle },
          { label: "Practice", value: practiceName },
        ]}
      />
      <Action
        href={jobsUrl}
        label="See open jobs"
        secondary={{ href: applicationUrl, label: "View your application" }}
      />
    </Layout>
  );
}

JobFilled.PreviewProps = {
  jobTitle: "Dental Assistant",
  practiceName: "Riverfront Family Dental",
  messageBody:
    "The Dental Assistant role has been filled. Thank you for applying and for the time you put into it.",
  applicationUrl: "https://dsohire.com/candidate/dashboard",
  jobsUrl: "https://dsohire.com/jobs",
} satisfies JobFilledProps;

export default JobFilled;
