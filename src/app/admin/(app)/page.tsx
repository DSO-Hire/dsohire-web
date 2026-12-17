/**
 * /admin: the one page to open in the morning.
 *
 * In order: how far to the goal, what needs you, who to contact, how the
 * jobs are doing, what just happened. Real customers only.
 */

import Link from "next/link";
import type { Metadata } from "next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSuperadminEmail } from "@/lib/admin/gate";
import {
  loadActivity,
  loadApplications,
  loadCustomers,
  loadGoals,
  loadHealth,
  loadJobs,
  loadPulse,
  monthlyRevenue,
  weekOverWeek,
  type Activity,
  type Goals,
} from "@/lib/admin/ops";
import { buildAttention, type AttentionItem } from "@/lib/admin/attention";
import { changeNote, daysUntil, dollars, longDate, nowMs, plural, shortDate, when } from "@/lib/admin/format";
import { loadSales, type SalesToday } from "@/lib/admin/sales";
import { Figures, List, LoadProblem, PageHead, Quiet, Section, TextLink } from "@/components/admin/ui";
import { JobRows } from "@/components/admin/job-rows";
import { GoalEditor, LogTouch, ResendInvite } from "@/components/admin/client";

export const metadata: Metadata = { title: "Today · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminToday() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!isSuperadminEmail(user?.email)) {
    return (
      <PageHead title="Admin">
        Pick a page from the menu. Business numbers are only shown to the founder.
      </PageHead>
    );
  }

  const now = nowMs();
  const [customers, jobs, applications, pulse, activity, health, goals, sales] = await Promise.all([
    loadCustomers(),
    loadJobs(),
    loadApplications(),
    loadPulse(),
    loadActivity(14),
    loadHealth(),
    loadGoals(),
    loadSales(now),
  ]);

  const paying = (customers ?? []).filter((c) => c.paying).length;
  const revenue = monthlyRevenue(customers ?? []);
  const live = (jobs ?? []).filter((j) => j.status === "active");
  const items = buildAttention({
    customers: customers ?? [],
    jobs: jobs ?? [],
    applications: applications ?? [],
    pulse,
    health,
    now,
  });
  const complete = customers && jobs && applications && pulse && health;
  const days = pulse?.days ?? [];
  const people = weekOverWeek(days, "people");
  const applied = weekOverWeek(days, "applications");
  const joined = weekOverWeek(days, "candidates");

  return (
    <>
      <PageHead title={longDate(now)} />

      <Goal goals={goals} paying={customers ? paying : null} revenue={revenue} now={now} />

      <div className="mt-8">
        {customers && jobs && pulse ? (
          <Figures
            items={[
              { label: "Paying groups", value: String(paying), note: `${dollars(revenue)} a month`, href: "/admin/dsos" },
              {
                label: "Live jobs",
                value: String(live.length),
                note: plural(live.reduce((n, j) => n + j.views7, 0), "viewer") + " this week",
                href: "/admin/jobs",
              },
              {
                label: "Applicants, 7 days",
                value: String(applied.now),
                ...changeNote(applied.now, applied.before),
                href: "/admin/applications",
              },
              {
                label: "Candidates",
                value: String(pulse.candidates_total),
                note: joined.now > 0 ? `${joined.now} new this week` : `${pulse.discoverable} open to recruiters`,
                good: joined.now > 0,
                href: "/admin/candidates",
              },
              {
                label: "Real visitors, 7 days",
                value: String(people.now),
                ...changeNote(people.now, people.before),
                href: "/admin/analytics",
              },
            ]}
          />
        ) : (
          <LoadProblem what="your numbers" />
        )}
      </div>

      <div className="mt-12 grid gap-x-10 gap-y-12 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Section title="Needs you">
          {!complete && (
            <div className="mb-3">
              <LoadProblem what="part of this list" />
            </div>
          )}
          {items.length === 0 ? (
            complete && <Quiet>Nothing is stuck. Customers, applicants and emails are all moving.</Quiet>
          ) : (
            <List>
              {items.map((i) => (
                <Item key={i.key} item={i} />
              ))}
            </List>
          )}
        </Section>
        <Outreach sales={sales} goals={goals} now={now} />
      </div>

      <div className="mt-12 grid gap-x-10 gap-y-12 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Section title="Live jobs" aside={<TextLink href="/admin/jobs">All jobs</TextLink>}>
          {!jobs ? (
            <LoadProblem what="jobs" />
          ) : live.length === 0 ? (
            <Quiet>No live jobs right now.</Quiet>
          ) : (
            <JobRows jobs={live.slice(0, 6)} now={now} />
          )}
        </Section>
        <Section title="Just happened">
          {activity ? <Feed rows={activity} now={now} /> : <LoadProblem what="recent activity" />}
        </Section>
      </div>
    </>
  );
}

function Goal({ goals, paying, revenue, now }: { goals: Goals; paying: number | null; revenue: number; now: number }) {
  const { target, dueOn } = goals.payingDsos;
  const left = dueOn ? daysUntil(dueOn, now) : null;
  const have = paying ?? 0;
  const gap = target - have;
  const sentence =
    paying === null
      ? "Couldn't load your customers."
      : gap <= 0
        ? `You reached ${plural(target, "paying group")}. Time for a bigger number.`
        : left === null
          ? `${plural(gap, "more group")} to reach ${target}.`
          : left < 0
            ? `The date passed with ${gap} to go. Set a new one.`
            : `${plural(gap, "more group")} in ${left === 0 ? "the last day" : plural(left, "day")}.`;
  return (
    <section aria-label="Goal" className="bg-hero px-6 py-6 text-hero-foreground sm:px-8 sm:py-7">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div>
          <p className="text-2xl font-extrabold leading-tight tracking-[-0.025em] sm:text-3xl">{sentence}</p>
          <p className="mt-1.5 text-sm text-hero-foreground/70">
            {have} of {target} paying{dueOn ? ` by ${shortDate(`${dueOn}T18:00:00Z`)}` : ""}, {dollars(revenue)} a month
          </p>
        </div>
        {target <= 24 && (
          <div aria-hidden className="flex flex-wrap gap-1.5">
            {Array.from({ length: target }, (_, i) => (
              <span
                key={i}
                className={`size-7 border sm:size-9 ${i < have ? "border-heritage-bright bg-heritage-bright" : "border-hero-foreground/35"}`}
              />
            ))}
          </div>
        )}
      </div>
      <div className="mt-4 [&_input]:text-ink [&_label]:text-hero-foreground/70 [&_summary]:text-heritage-bright">
        <GoalEditor target={target} dueOn={dueOn} />
      </div>
    </section>
  );
}

function Item({ item }: { item: AttentionItem }) {
  return (
    <li className={`border-l-4 px-5 py-4 ${item.tone === "now" ? "border-l-danger" : "border-l-transparent"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="min-w-0 flex-1 basis-[260px] text-base font-bold leading-snug text-ink">
          {item.tone === "now" && <span className="sr-only">Urgent: </span>}
          {item.title}
        </h3>
        <TextLink href={item.href}>{item.linkLabel}</TextLink>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-slate-body [overflow-wrap:anywhere]">{item.detail}</p>
      {item.invites && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {item.invites.people.map((p) => (
            <ResendInvite key={p.email} dsoId={item.invites!.dsoId} email={p.email} />
          ))}
        </div>
      )}
    </li>
  );
}

function Outreach({ sales, goals, now }: { sales: SalesToday; goals: Goals; now: number }) {
  if (sales.locked) {
    return (
      <Section title="Reach out today">
        <Quiet>
          Prospects stay locked until you confirm your sign-in code.{" "}
          <Link href="/crm" className="font-semibold text-heritage-deep underline underline-offset-4">
            Open Sales
          </Link>{" "}
          to unlock them here too.
        </Quiet>
      </Section>
    );
  }
  return (
    <Section
      title="Reach out today"
      aside={`${sales.touchesThisWeek} of ${goals.weeklyTouches.target} sent this week`}
    >
      {sales.due.length === 0 ? (
        <Quiet>
          No follow-ups due. {plural(sales.untouched, "strong-fit group")} in{" "}
          <Link href="/crm/accounts" className="font-semibold text-heritage-deep underline underline-offset-4">
            Sales
          </Link>{" "}
          have never heard from you.
        </Quiet>
      ) : (
        <>
          <List>
            {sales.due.map((s) => (
              <li key={s.accountId} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                  <div className="min-w-0 flex-1 basis-[200px]">
                    <Link href={`/crm/accounts/${s.accountId}`} className="text-base font-bold text-ink underline-offset-4 hover:underline">
                      {s.account}
                    </Link>
                    {s.contact && (
                      <p className="mt-0.5 text-sm text-slate-body">
                        {s.contact.linkedin ? (
                          <a
                            href={s.contact.linkedin}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-heritage-deep underline-offset-4 hover:underline"
                          >
                            {s.contact.name}
                          </a>
                        ) : (
                          <span className="font-semibold text-ink">{s.contact.name}</span>
                        )}
                        {s.contact.title && `, ${s.contact.title}`}
                      </p>
                    )}
                    <p className="mt-0.5 text-sm text-slate-meta">
                      {s.step}
                      {daysUntil(s.due, now) < 0 && ` (was due ${shortDate(`${s.due}T18:00:00Z`)})`}
                    </p>
                  </div>
                  <LogTouch
                    accountId={s.accountId}
                    contactId={s.contact?.id ?? null}
                    kind={/email/i.test(s.step) ? "email" : "linkedin"}
                  />
                </div>
              </li>
            ))}
          </List>
          <p className="mt-3 text-xs text-slate-meta">
            {sales.dueTotal > sales.due.length && `${sales.dueTotal - sales.due.length} more are due. `}
            {plural(sales.untouched, "strong-fit group")} you&apos;ve never contacted.{" "}
            <Link href="/crm" className="font-semibold text-heritage-deep underline-offset-4 hover:underline">
              Open Sales
            </Link>
          </p>
        </>
      )}
    </Section>
  );
}

const BIG = new Set(["paid", "dso", "application", "hired", "job"]);

function Feed({ rows, now }: { rows: Activity[]; now: number }) {
  return (
    <List>
      {rows.map((r, i) => (
        <li key={`${r.kind}${r.at}${i}`} className="relative flex items-baseline gap-4 px-5 py-3 transition-colors hover:bg-ivory-deep/40">
          <span className="w-[68px] shrink-0 text-xs text-slate-meta tabular">{when(r.at, now)}</span>
          <span className="min-w-0 flex-1 text-sm leading-snug">
            <Link
              href={r.href}
              className={`after:absolute after:inset-0 ${BIG.has(r.kind) ? "font-bold text-ink" : "text-slate-body"}`}
            >
              {r.detail}
            </Link>
            <span className="block truncate text-xs text-slate-meta">{r.title}</span>
          </span>
        </li>
      ))}
    </List>
  );
}
