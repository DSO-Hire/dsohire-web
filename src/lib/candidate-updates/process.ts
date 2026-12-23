/**
 * Sends what is due: moves that have settled, and rejection emails an office
 * asked for. Woken by the database once a minute when there is work, right
 * after an office picks "send now", and by the five-minute sweep as backup.
 *
 * Rows are claimed first, so two runs never send the same thing twice. A row
 * that fails stays claimed and is tried again ten minutes later, five times
 * at most; check_application_health() tells the founder if it stays stuck.
 */

import type { Database } from "@/lib/supabase/database.types";
import { decideSettledMove, type SettledMove } from "./rules";

export type QueueRow = Database["public"]["Tables"]["stage_settle_queue"]["Row"];
export type NoticeRow = Database["public"]["Tables"]["candidate_notices"]["Row"];

export interface AppFacts {
  applicationId: string;
  candidateId: string;
  dsoId: string;
  jobId: string;
  jobTitle: string;
}

export interface MoveFacts extends AppFacts {
  move: SettledMove;
  fromLabel: string;
  toLabel: string;
}

export interface Deps {
  claimMoves(): Promise<QueueRow[]>;
  claimRejections(): Promise<NoticeRow[]>;
  /** Null when the application or either stage is gone. Throws on a failed read. */
  loadMove(row: QueueRow): Promise<MoveFacts | null>;
  /** True once the candidate has been told, or the office has this note off. */
  sendReviewed(facts: MoveFacts): Promise<boolean>;
  runOfficeRules(facts: MoveFacts, row: QueueRow): Promise<void>;
  finishMove(row: QueueRow): Promise<void>;
  /** Null when the email is no longer wanted. Throws on a failed read. */
  loadRejection(row: NoticeRow): Promise<(AppFacts & { message: string }) | null>;
  sendRejection(facts: AppFacts & { message: string }): Promise<boolean>;
  markTold(row: NoticeRow): Promise<void>;
}

export interface RunResult {
  moves: number;
  rejections: number;
  failed: number;
}

export async function processCandidateUpdates(deps: Deps): Promise<RunResult> {
  const result: RunResult = { moves: 0, rejections: 0, failed: 0 };

  // One at a time: the email provider rate-limits, and one bad address must
  // not stop the rest.
  for (const row of await deps.claimRejections()) {
    try {
      const facts = await deps.loadRejection(row);
      if (!facts) continue;
      if (!(await deps.sendRejection(facts))) {
        result.failed++;
        continue;
      }
      await deps.markTold(row);
      result.rejections++;
    } catch (err) {
      result.failed++;
      console.error("[candidate-updates] rejection failed", row.id, err);
    }
  }

  for (const row of await deps.claimMoves()) {
    try {
      const facts = await deps.loadMove(row);
      if (facts) {
        const { reviewed, officeRules } = decideSettledMove(facts.move);
        if (reviewed && !(await deps.sendReviewed(facts))) {
          result.failed++;
          continue;
        }
        if (officeRules) await deps.runOfficeRules(facts, row);
      }
      await deps.finishMove(row);
      result.moves++;
    } catch (err) {
      result.failed++;
      console.error("[candidate-updates] move failed", row.application_id, err);
    }
  }
  return result;
}

