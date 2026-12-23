/**
 * The rules for what a candidate hears, with no database in them.
 *
 * Candidates hear about real events, not card moves: one "being reviewed"
 * note once a move has settled, interview times and offers from their own
 * senders, and a rejection only the way the office chose. Shared by the
 * reject box (client), the server actions and the sender.
 */

import type { StageKind } from "@/lib/applications/stages";
import type { AutomationActionKind } from "@/lib/automations/types";
import { textNamesParent } from "@/lib/distribution/privacy";

/** Rule actions a candidate would see. They wait until a move has settled. */
export function reachesCandidate(kind: AutomationActionKind): boolean {
  return kind === "email_candidate" || kind === "email_candidate_nurture" || kind === "inbox_system_message";
}

export interface SettledMove {
  fromKind: StageKind;
  toKind: StageKind;
  /** The stage the card is on now, and the one that settled. */
  currentStageId: string;
  toStageId: string;
  jobFilled: boolean;
  hideStages: boolean;
  /** Archived because the person was moved to another job. */
  movedToAnotherJob: boolean;
  /** What the candidate can see today. */
  visibleKind: StageKind;
  alreadyToldReviewed: boolean;
}

/**
 * What a settled move sends. `reviewed` is the one-time note; `officeRules`
 * is whether the office's own stage rules may write to the candidate.
 */
export function decideSettledMove(m: SettledMove): { reviewed: boolean; officeRules: boolean } {
  const quiet = { reviewed: false, officeRules: false };
  if (m.currentStageId !== m.toStageId) return quiet;
  if (m.jobFilled || m.hideStages || m.movedToAnotherJob) return quiet;
  // Rejecting: the office's choice in the reject box is the only voice.
  // Withdrawn: either they did it, or the office is just tidying up.
  if (m.toKind === "rejected" || m.toKind === "withdrawn") return quiet;
  const forward = m.toKind === "screen" || m.toKind === "interview" || m.toKind === "offer";
  return {
    reviewed: forward && !m.alreadyToldReviewed && m.visibleKind === "open",
    officeRules: true,
  };
}

// ── Telling someone they were not selected ─────────────────────────────────

export const REJECTION_MESSAGE_MAX = 2000;
/** Furthest ahead a rejection email can be scheduled. */
export const REJECTION_MAX_DAYS = 30;

export const DEFAULT_REJECTION_MESSAGE =
  "The hiring team has decided to move forward with other candidates for this role.\n\n" +
  "That’s not a judgment of you. Hiring often comes down to a very specific mix of needs for one opening. " +
  "Thank you for applying and for the time you put into it.";

export type RejectionChoice =
  | { choice: "email"; message: string; /** ISO time, or null for now. */ sendAt: string | null }
  | { choice: "self" }
  | { choice: "later" };

/** The employer-only state of a rejected application. */
export type TellState = "not_told" | "scheduled" | "sending" | "told";

export interface TellInfo {
  state: TellState;
  /** Our email, the office itself, or the earlier "job filled" message. */
  how: "email" | "self" | "filled" | null;
  /** When they were told, or when the email is due. */
  at: string | null;
}

export function tellState(
  notice: { choice: string | null; send_at: string | null; told_at: string | null } | null | undefined,
  now = Date.now(),
): TellState {
  if (notice?.told_at) return "told";
  if (notice?.choice !== "email" || !notice.send_at) return "not_told";
  return new Date(notice.send_at).getTime() > now ? "scheduled" : "sending";
}

const TOKEN = /\{\{\s*([\w.]+)\s*\}\}/g;
export const REJECTION_TOKENS = ["candidate.first_name", "candidate.full_name", "job.title", "dso.name"] as const;

/** Fills the tokens it has a value for and leaves the rest in place. */
export function fillTokens(text: string, values: Partial<Record<string, string>>): string {
  return text.replace(TOKEN, (whole, token: string) => values[token] ?? whole);
}

/** A saved HTML template as the plain text an office can edit in the box. */
export function templateToText(html: string): string {
  return html
    .replace(/\s*\n\s*/g, " ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|blockquote|ul|ol)>/gi, "\n\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "\u2014")
    .replace(/&ndash;/g, "\u2013")
    .replace(/&rsquo;|&#39;|&#x27;|&apos;/g, "’")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Null when the choice can be saved, else a plain reason. */
export function rejectionChoiceProblem(
  tell: RejectionChoice | null | undefined,
  hiddenNames: readonly string[] = [],
  now = Date.now(),
): string | null {
  if (!tell || !["email", "self", "later"].includes(tell.choice)) {
    return "Choose how this person will hear about it.";
  }
  if (tell.choice !== "email") return null;
  const text = String(tell.message ?? "").trim();
  if (!text) return "The email is empty. Write something, or choose another option.";
  if (text.length > REJECTION_MESSAGE_MAX) return `Keep the email under ${REJECTION_MESSAGE_MAX} characters.`;
  for (const [, token] of text.matchAll(TOKEN)) {
    if (!(REJECTION_TOKENS as readonly string[]).includes(token!)) {
      return `We can’t fill in {{${token}}}. Replace it with your own words.`;
    }
  }
  const named = hiddenNames.find((name) => textNamesParent(name, text));
  if (named) return `This listing hides the ${named} name from candidates, so the email can’t mention it.`;
  if (tell.sendAt !== null) {
    const at = new Date(tell.sendAt).getTime();
    if (!Number.isFinite(at)) return "Pick a date and time to send it.";
    if (at < now - 60_000) return "That time has already passed. Pick a later one.";
    if (at > now + REJECTION_MAX_DAYS * 86_400_000) return `Pick a time within the next ${REJECTION_MAX_DAYS} days.`;
  }
  return null;
}
