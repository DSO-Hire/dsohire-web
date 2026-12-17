/** Live jobs with the numbers that say whether they're working. */

import Link from "next/link";
import { age } from "@/lib/admin/attention";
import { placeOf, plural } from "@/lib/admin/format";
import type { OpsJob } from "@/lib/admin/ops";
import { Bars, List, Tag } from "./ui";

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="w-[72px] shrink-0">
      <div className="text-xl font-extrabold leading-none tracking-[-0.02em] text-ink tabular">{n}</div>
      <div className="mt-1 text-xs text-slate-meta">{label}</div>
    </div>
  );
}

const STATUS: Record<string, string> = {
  draft: "Draft",
  paused: "Paused",
  filled: "Filled",
  expired: "Expired",
  archived: "Archived",
  closed: "Closed",
};

export function JobRows({ jobs, now }: { jobs: OpsJob[]; now: number }) {
  return (
    <List>
      {jobs.map((j) => (
        <li key={j.id} className="relative flex flex-wrap items-center gap-x-8 gap-y-4 px-5 py-5 transition-colors hover:bg-ivory-deep/40">
          <div className="min-w-[220px] flex-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <Link href={`/admin/job/${j.id}`} className="text-base font-bold text-ink after:absolute after:inset-0">
                {j.title}
              </Link>
              {j.status !== "active" && <Tag>{STATUS[j.status] ?? j.status}</Tag>}
              {j.waiting > 0 && <Tag tone="bad">{plural(j.waiting, "applicant")} waiting</Tag>}
            </div>
            <p className="mt-0.5 text-sm text-slate-body">
              {[placeOf(j), j.dso_name].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-0.5 text-xs text-slate-meta">
              {j.posted_at ? `Posted ${age(j.posted_at, now)} ago` : "Not posted yet"}
            </p>
          </div>
          <Bars
            data={j.spark}
            className="hidden w-[120px] md:flex"
            label={`Viewers per day over the last 14 days. ${plural(j.views, "viewer")} in total.`}
          />
          <div className="flex">
            <Stat n={j.views} label="looked" />
            <Stat n={j.starts} label="started" />
            <Stat n={j.applications} label="applied" />
          </div>
        </li>
      ))}
    </List>
  );
}
