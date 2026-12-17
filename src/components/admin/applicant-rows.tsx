/**
 * An application as a short journey: applied, office answered, applicant
 * opened it, interview. The next empty step is the one that's stuck.
 *
 * Shows a first name and last initial, times and statuses. Never message
 * text, resumes or screening answers.
 */

import Link from "next/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { age, waitingSince, whoseTurn, type Turn } from "@/lib/admin/attention";
import { placeOf, when } from "@/lib/admin/format";
import type { OpsApplication } from "@/lib/admin/ops";
import { List, Tag } from "./ui";

const CLOSED: Record<string, string> = { hired: "Hired", rejected: "Not selected", withdrawn: "Withdrew" };

export function turnLabel(a: OpsApplication, now: number): string {
  const wait = age(waitingSince(a), now);
  const labels: Record<Turn, string> = {
    office: `Waiting on the office, ${wait}`,
    applicant: `Waiting on the applicant, ${wait}`,
    interview: "Interview booked",
    talking: "In conversation",
    closed: a.withdrawn_at ? "Withdrew" : (CLOSED[a.stage_kind ?? ""] ?? "Closed"),
  };
  return labels[whoseTurn(a)];
}

function steps(a: OpsApplication, now: number) {
  const answered = a.answered_at
    ? age(a.created_at, new Date(a.answered_at).getTime())
    : null;
  const opened = Boolean(a.last_office_read) || Boolean(a.last_applicant_at);
  return [
    { label: "Applied", done: true, note: when(a.created_at, now) },
    { label: "Office answered", done: Boolean(answered), note: answered ? `in ${answered}` : "not yet" },
    {
      label: "Applicant opened it",
      done: opened,
      note: opened ? "yes" : a.last_office_at ? (a.last_office_emailed ? "emailed, not opened" : "email not sent") : "",
    },
    { label: "Interview", done: Boolean(a.interview_at), note: a.interview_at ? when(a.interview_at, now) : "" },
  ];
}

export function ApplicantRows({
  rows,
  now,
  showJob = true,
}: {
  rows: OpsApplication[];
  now: number;
  showJob?: boolean;
}) {
  return (
    <List>
      {rows.map((a) => {
        const turn = whoseTurn(a);
        const stuck = turn === "office" && now - new Date(waitingSince(a)).getTime() > 86_400_000;
        return (
          <li key={a.id} id={a.id} className="scroll-mt-24 px-5 py-5 target:bg-heritage/8">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
              <div className="min-w-0">
                <Link
                  href={`/admin/candidate/${a.candidate_id}`}
                  className="text-base font-bold text-ink underline-offset-4 hover:underline"
                >
                  {a.applicant}
                </Link>
                {showJob && (
                  <p className="mt-0.5 text-sm text-slate-body">
                    <Link href={`/admin/job/${a.job_id}`} className="underline-offset-4 hover:text-ink hover:underline">
                      {a.job_title}
                    </Link>
                    {placeOf(a.place) && `, ${placeOf(a.place)}`} · {a.dso_name}
                  </p>
                )}
              </div>
              <Tag tone={stuck ? "bad" : turn === "interview" || a.hired_at ? "good" : "plain"}>
                {turnLabel(a, now)}
              </Tag>
            </div>
            <ol className="mt-4 grid grid-cols-2 gap-y-4 sm:grid-cols-4">
              {steps(a, now).map((s) => (
                <li key={s.label} className="pr-3">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden
                      className={cn(
                        "inline-flex size-4 shrink-0 items-center justify-center border",
                        s.done ? "border-heritage bg-heritage text-ivory" : "border-[var(--rule-strong)] bg-ivory"
                      )}
                    >
                      {s.done && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span aria-hidden className="h-px flex-1 bg-[var(--rule-strong)]" />
                  </span>
                  <span className={cn("mt-2 block text-xs font-semibold", s.done ? "text-ink" : "text-slate-meta")}>
                    {s.label}
                    <span className="sr-only">{s.done ? ": done" : ": not yet"}</span>
                  </span>
                  <span className="block min-h-4 text-xs text-slate-meta">{s.note}</span>
                </li>
              ))}
            </ol>
          </li>
        );
      })}
    </List>
  );
}
