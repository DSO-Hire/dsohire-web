/**
 * CommentMention (employer): a teammate @-mentioned the recipient in an
 * internal comment. The comment is the teammate's own words, shown as written.
 */

import { Layout } from "../components/Layout";
import { Action, FinePrint, Headline, Quote, StatusLabel } from "../components/kit";

interface CommentMentionProps {
  recipientName?: string;
  authorName?: string;
  candidateName?: string;
  commentBody?: string;
  deepLink?: string;
}

const EXCERPT_LIMIT = 320;

function excerpt(body: string): string {
  if (body.length <= EXCERPT_LIMIT) return body;
  return `${body.slice(0, EXCERPT_LIMIT).trimEnd()}…`;
}

export function CommentMention({
  authorName = "A teammate",
  candidateName = "a candidate",
  commentBody = "",
  deepLink = "https://dsohire.com/employer/applications/preview",
}: CommentMentionProps) {
  return (
    <Layout audience="employer" previewText={`${authorName} mentioned you on ${candidateName}`}>
      <StatusLabel>You were mentioned</StatusLabel>
      <Headline>{authorName} mentioned you</Headline>
      <Quote from={`${authorName}, on ${candidateName}'s application`}>{excerpt(commentBody)}</Quote>
      <Action href={deepLink} label="View comment" />
      <FinePrint>Comments are visible to your team only, never to candidates.</FinePrint>
    </Layout>
  );
}

CommentMention.PreviewProps = {
  authorName: "Ty",
  candidateName: "Maria Lopez",
  commentBody: "Strong phone presence. Can you set up a working interview this week?",
  deepLink: "https://dsohire.com/employer/dashboard",
} satisfies CommentMentionProps;

export default CommentMention;
