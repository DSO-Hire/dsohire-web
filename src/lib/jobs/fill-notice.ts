/**
 * The rules behind "mark this job filled", with no database in them: what the
 * default message says, who is ticked to receive it, and whether a customer's
 * own wording may go out. Shared by the dialog (client) and the server action.
 */

import { textNamesParent } from "@/lib/distribution/privacy";
import type { StageKind } from "@/lib/applications/stages";

export const FILL_MESSAGE_MAX = 1000;

/** Optional "where did you find your hire?" answers. Mirrors the DB check. */
export const FILL_SOURCES = [
  { value: "dso_hire", label: "Applied here" },
  { value: "other_site", label: "Another job site" },
  { value: "referral", label: "Referral" },
  { value: "internal", label: "Already on the team" },
  { value: "other", label: "Somewhere else" },
] as const;
export type FillSource = (typeof FILL_SOURCES)[number]["value"];

export function isFillSource(v: unknown): v is FillSource {
  return FILL_SOURCES.some((s) => s.value === v);
}

export function defaultFillMessage(jobTitle: string): string {
  return `The ${jobTitle.trim()} role has been filled. Thank you for applying and for the time you put into it.`;
}

/** Still in the running: not hired, turned down or withdrawn. */
export function isOpenKind(kind: string): boolean {
  return kind !== "hired" && kind !== "rejected" && kind !== "withdrawn";
}

/**
 * Ticked by default, except someone holding an offer: they are very likely
 * the hire, and "this job is filled" is the worst email to send them.
 */
export function noticeOnByDefault(kind: StageKind | string): boolean {
  return isOpenKind(kind) && kind !== "offer";
}

/** Show "Position filled" on a candidate's own application? */
export function showsFilledTag(jobStatus: string | null | undefined, kind: string): boolean {
  return jobStatus === "filled" && noticeOnByDefault(kind);
}

/**
 * Null when the text can go out, else a plain reason. `hiddenNames` are the
 * group and practice names this listing hides from candidates.
 */
export function fillMessageProblem(text: string, hiddenNames: readonly string[]): string | null {
  const t = text.trim();
  if (!t) return "The message is empty. Write something, or turn the message off.";
  if (t.length > FILL_MESSAGE_MAX) return `Keep the message under ${FILL_MESSAGE_MAX} characters.`;
  const named = hiddenNames.find((name) => textNamesParent(name, t));
  if (named) {
    return `This listing hides the ${named} name from candidates, so the message can't mention it.`;
  }
  return null;
}

/**
 * A rejection email is a second "it's over" for someone already told the job
 * is filled. Skip it only while the job is still filled from that same fill:
 * after a reopen, a rejection is new information.
 */
export function alreadyToldJobFilled(
  job: { status: string; filled_at: string | null } | null,
  notice: { filled_at: string; notified_at: string | null } | null,
): boolean {
  return Boolean(
    job && notice?.notified_at && job.status === "filled" && job.filled_at &&
      new Date(job.filled_at).getTime() === new Date(notice.filled_at).getTime(),
  );
}
