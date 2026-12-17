/** The Applicants screen. Data comes in as props. */

import { age, waitingSince, whoseTurn, type Turn } from "@/lib/admin/attention";
import type { OpsApplication } from "@/lib/admin/ops";
import { ApplicantRows } from "@/components/admin/applicant-rows";
import { Figures, LoadProblem, PageHead, Quiet, Section } from "@/components/admin/ui";


const GROUPS: { turn: Turn; title: string }[] = [
  { turn: "office", title: "Waiting on the office" },
  { turn: "applicant", title: "Waiting on the applicant" },
  { turn: "interview", title: "Interview booked" },
  { turn: "talking", title: "In conversation" },
  { turn: "closed", title: "Closed" },
];

function medianReply(rows: OpsApplication[]): string {
  const ms = rows
    .filter((r) => r.answered_at)
    .map((r) => new Date(r.answered_at!).getTime() - new Date(r.created_at).getTime())
    .sort((a, b) => a - b);
  if (ms.length === 0) return "None yet";
  return age(new Date(0).toISOString(), ms[Math.floor(ms.length / 2)]);
}

export function ApplicantsView({ rows, now }: { rows: OpsApplication[] | null; now: number }) {
  if (!rows) return <><PageHead title="Applicants" /><LoadProblem what="applicants" /></>;
  const hired = rows.filter((r) => r.hired_at || r.stage_kind === "hired").length;
  return (
    <>
      <PageHead title="Applicants">
        Names are shortened, and what people write to each other is never shown here.
      </PageHead>
      <Figures
        items={[
          { label: "All time", value: String(rows.length) },
          { label: "Waiting on an office", value: String(rows.filter((r) => whoseTurn(r) === "office").length) },
          { label: "Typical first reply", value: medianReply(rows) },
          { label: "Interviews coming up", value: String(rows.filter((r) => r.interview_at).length) },
          { label: "Hired", value: String(hired) },
        ]}
      />
      {rows.length === 0 && (
        <div className="mt-10">
          <Quiet>No applications yet.</Quiet>
        </div>
      )}
      {GROUPS.map((g) => {
        const list = rows
          .filter((r) => whoseTurn(r) === g.turn)
          .sort((a, b) =>
            g.turn === "closed"
              ? b.created_at.localeCompare(a.created_at)
              : waitingSince(a).localeCompare(waitingSince(b))
          );
        if (list.length === 0) return null;
        return (
          <Section key={g.turn} title={g.title} aside={String(list.length)} className="mt-10">
            <ApplicantRows rows={list} now={now} />
          </Section>
        );
      })}
    </>
  );
}
