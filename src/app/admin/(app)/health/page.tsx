/**
 * /admin/health: is everything running, and did every email arrive? Built so
 * a silent failure shows up here before a customer mentions it.
 */

import Link from "next/link";
import type { Metadata } from "next";
import { requireSuperadmin } from "@/lib/admin/gate";
import { age } from "@/lib/admin/attention";
import { BACKGROUND_JOBS } from "@/lib/admin/heartbeat";
import { nowMs, plural, when } from "@/lib/admin/format";
import { loadHealth } from "@/lib/admin/ops";
import { Figures, List, LoadProblem, PageHead, Quiet, Section, Tag } from "@/components/admin/ui";
import { ResetDemoCard } from "../reset-demo-card";

export const metadata: Metadata = { title: "Health · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const BROKEN: Record<string, string> = {
  applicant_confirmation: "An applicant never got their confirmation",
  employer_notice: "An office wasn't told about a new applicant",
  message_to_candidate: "An applicant wasn't told about a message",
  message_to_employer: "An office wasn't told about a reply",
  interview_offer: "An applicant wasn't told about interview times",
  email_failed: "An email bounced or failed",
  resume_missing: "A resume file is missing",
  account_deletion: "An account deletion didn't finish",
};

const EMAILS: Record<string, string> = {
  "application.message_received": "New message",
  "candidate.application_received": "Application confirmation",
  "candidate.application_received.guest": "Application confirmation, no account",
  "candidate.application_rejected": "Not selected",
  "candidate.interview_proposed": "Interview times offered",
  "candidate.stage_changed": "Application update",
  "employer.application_withdrawn": "Applicant withdrew",
  "employer.new_application": "New applicant",
  "employer.offer_letter": "Offer letter",
  "employer.team_invite": "Team invite",
  "employer.weekly_digest": "Weekly email to customers",
  "job_alert.match": "Job alert",
  "shared.interview_booked": "Interview booked",
  "shared.interview_cancelled": "Interview cancelled",
  "shared.interview_reminder": "Interview reminder",
  "admin.founder_pulse": "Your weekly numbers",
};

function emailName(template: string): string {
  if (EMAILS[template]) return EMAILS[template];
  if (template.startsWith("internal.")) return "Alert to you";
  const words = template.split(".").slice(1).join(" ").replace(/[_.]/g, " ");
  return words ? words[0].toUpperCase() + words.slice(1) : template;
}

export default async function AdminHealth() {
  await requireSuperadmin("/admin/health");
  const h = await loadHealth();
  const now = nowMs();
  if (!h) return <><PageHead title="Health" /><LoadProblem what="health checks" /></>;

  const late = BACKGROUND_JOBS.filter((j) => {
    const at = h.heartbeats[j.key];
    return at && now - new Date(at).getTime() > j.maxGapHours * 3_600_000;
  });
  const troubles = h.broken.length + h.problems + h.messages_unsent + h.alerts_waiting + late.length;
  const emails = h.by_kind.reduce<Map<string, { n: number; delivered: number; problems: number; last: string }>>((m, k) => {
    const name = emailName(k.template);
    const prev = m.get(name);
    m.set(name, {
      n: (prev?.n ?? 0) + k.n,
      delivered: (prev?.delivered ?? 0) + k.delivered,
      problems: (prev?.problems ?? 0) + k.problems,
      last: prev && prev.last > k.last_at ? prev.last : k.last_at,
    });
    return m;
  }, new Map());

  return (
    <>
      <PageHead title={troubles === 0 ? "Everything is running" : `${plural(troubles, "thing")} to look at`}>
        You also get an email starting with BROKEN when a step in a live application doesn&apos;t reach the
        other side.
      </PageHead>
      <Figures
        items={[
          { label: "Emails, 7 days", value: String(h.sent) },
          { label: "Confirmed delivered", value: String(h.delivered), note: h.stuck ? `${h.stuck} not confirmed` : undefined },
          { label: "Bounced or failed", value: String(h.problems) },
          { label: "Messages not emailed", value: String(h.messages_unsent) },
          { label: "Steps that broke, 14 days", value: String(h.broken.length) },
        ]}
      />

      <div className="mt-10 grid gap-10 xl:grid-cols-2">
        <Section title="Running in the background">
          <List>
            {BACKGROUND_JOBS.map((j) => {
              const at = h.heartbeats[j.key];
              const isLate = late.includes(j);
              return (
                <li key={j.key} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div>
                    <p className="text-sm font-semibold text-ink">{j.label}</p>
                    <p className="text-xs text-slate-meta">{j.cadence}</p>
                  </div>
                  {at ? (
                    <Tag tone={isLate ? "bad" : "good"}>
                      {isLate ? "Late, " : ""}
                      {age(at, now)} ago
                    </Tag>
                  ) : (
                    <Tag>Waiting for first check-in</Tag>
                  )}
                </li>
              );
            })}
          </List>
        </Section>

        <Section title="Emails, last 7 days">
          {emails.size === 0 ? (
            <Quiet>No emails in the last week.</Quiet>
          ) : (
            <List>
              {[...emails].map(([name, e]) => (
                <li key={name} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div>
                    <p className="text-sm font-semibold text-ink">{name}</p>
                    <p className="text-xs text-slate-meta">Last one: {when(e.last, now)}</p>
                  </div>
                  <Tag tone={e.problems ? "bad" : e.delivered === e.n ? "good" : "plain"}>
                    {e.problems ? `${e.problems} failed` : `${e.delivered} of ${e.n} delivered`}
                  </Tag>
                </li>
              ))}
            </List>
          )}
        </Section>
      </div>

      {(h.broken.length > 0 || h.recent_problems.length > 0) && (
        <Section title="What went wrong" className="mt-10">
          <List>
            {h.broken.map((b) => (
              <li key={b.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-4">
                <p className="text-sm font-semibold text-ink">
                  {BROKEN[b.chk ?? ""] ?? "A step in an application didn't go through"}
                  {b.title && <span className="font-normal text-slate-body"> ({b.title})</span>}
                </p>
                <p className="text-xs text-slate-meta">
                  {when(b.created_at, now)}
                  {b.application_id && (
                    <>
                      {" · "}
                      <Link href={`/admin/applications#${b.application_id}`} className="font-semibold text-heritage-deep hover:underline">
                        Open
                      </Link>
                    </>
                  )}
                </p>
              </li>
            ))}
            {h.recent_problems.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-4">
                <p className="text-sm text-slate-body">
                  <span className="font-semibold text-ink">{emailName(p.template)}</span> {p.status}
                  {p.error && `: ${p.error}`}
                </p>
                <p className="text-xs text-slate-meta">{when(p.created_at, now)}</p>
              </li>
            ))}
          </List>
        </Section>
      )}

      <ResetDemoCard />
    </>
  );
}
