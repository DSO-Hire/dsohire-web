/**
 * /admin/analytics: real people only. What counts as a person is decided in
 * the analytics.people view: US or Canada, not a known bot pattern, not us,
 * and they did something a person does (came from somewhere, opened a second
 * page, or scrolled, tapped or typed).
 */

import Link from "next/link";
import type { Metadata } from "next";
import { requireSuperadmin } from "@/lib/admin/gate";
import { changeNote, plural } from "@/lib/admin/format";
import { loadPulse, weekOverWeek } from "@/lib/admin/ops";
import {
  goalVisitors,
  loadVantageChannels,
  loadVantageGoals,
  loadVantageLoop,
  loadVantageOverview,
  loadVantageTopPages,
} from "@/lib/analytics/vantage-dashboard";
import { Bars, Figures, List, PageHead, Quiet, Section } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Traffic · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const CHANNELS: Record<string, string> = {
  Direct: "Typed in or unknown",
  "Organic Search": "Google and other search",
  "Organic Social": "LinkedIn and social",
  "AI Assistant": "ChatGPT and other AI",
  Referral: "Other websites",
  Partner: "Partners and directories",
};

export default async function Traffic({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireSuperadmin("/admin/analytics");
  const days = (await searchParams).days === "7" ? 7 : 30;
  const [overview, channels, pages, goals, loop, pulse] = await Promise.all([
    loadVantageOverview(),
    loadVantageChannels(days),
    loadVantageTopPages(days, 12),
    loadVantageGoals(days),
    loadVantageLoop(),
    loadPulse(),
  ]);
  const series = pulse?.days ?? [];
  const week = weekOverWeek(series, "people");
  const visitors = days === 7 ? overview.last7.visitors : overview.last30.visitors;
  // Until 2026-12-17 a sign-up only recorded the page before it, which was
  // always one of ours. Those can't be told apart, so say "unknown".
  const known = [...loop]
    .reduce<typeof loop>((rows, r) => {
      const channel = ["(unknown)", "Referral", "Direct"].includes(r.channel) ? "Direct" : r.channel;
      const same = rows.find((x) => x.channel === channel);
      if (!same) return [...rows, { ...r, channel }];
      same.employer_signups += r.employer_signups;
      same.employer_paying += r.employer_paying;
      same.candidate_signups += r.candidate_signups;
      return rows;
    }, []);
  const total = channels.reduce((n, c) => n + c.visitors, 0) || 1;

  return (
    <>
      <PageHead
        title="Traffic"
        actions={
          <nav aria-label="Period" className="flex border border-[var(--rule-strong)]">
            {[7, 30].map((d) => (
              <Link
                key={d}
                href={`/admin/analytics?days=${d}`}
                aria-current={days === d ? "true" : undefined}
                className={`px-4 py-2 text-xs font-bold transition-colors ${days === d ? "bg-primary text-primary-foreground" : "bg-card text-slate-body hover:text-ink"}`}
              >
                {d} days
              </Link>
            ))}
          </nav>
        }
      >
        {overview.filtered30 > 0 && (
          <>
            Real people only. {plural(overview.filtered30, "visit")} from bots, scrapers and us in the last
            30 days {overview.filtered30 === 1 ? "is" : "are"} left out.
          </>
        )}
      </PageHead>

      <Figures
        items={[
          { label: "On the site now", value: String(overview.live5min) },
          { label: "Today", value: String(overview.today.visitors) },
          { label: "Last 7 days", value: String(overview.last7.visitors), ...changeNote(week.now, week.before) },
          { label: "Last 30 days", value: String(overview.last30.visitors) },
          {
            label: "Pages each",
            value: overview.last30.visitors
              ? (overview.last30.pageviews / overview.last30.visitors).toFixed(1)
              : "0",
            note: "30-day average",
          },
        ]}
      />

      {series.length > 0 && (
        <Section title="People per day, last 4 weeks" className="mt-10">
          <div className="border border-[var(--rule-strong)] bg-card px-5 py-5">
            <Bars
              data={series.map((d) => d.people)}
              className="h-28"
              label={`People per day for 28 days: ${series.map((d) => d.people).join(", ")}`}
            />
            <div className="mt-2 flex justify-between text-xs text-slate-meta">
              <span>4 weeks ago</span>
              <span>Busiest day: {Math.max(...series.map((d) => d.people))}</span>
              <span>Today</span>
            </div>
          </div>
        </Section>
      )}

      <div className="mt-10 grid gap-10 xl:grid-cols-2">
        <Section title="Where they came from">
          {channels.length === 0 ? (
            <Quiet>Nobody yet in this period.</Quiet>
          ) : (
            <List>
              {channels.map((c) => (
                <li key={c.channel} className="px-5 py-3.5">
                  <div className="flex justify-between gap-4 text-sm">
                    <span className="font-semibold text-ink">{CHANNELS[c.channel] ?? c.channel}</span>
                    <span className="text-slate-body tabular">
                      <strong className="font-bold text-ink">{c.visitors}</strong>, {Math.round((c.visitors / total) * 100)}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 bg-ivory-deep">
                    <div className="h-full bg-heritage" style={{ width: `${(c.visitors / total) * 100}%` }} />
                  </div>
                </li>
              ))}
            </List>
          )}
        </Section>

        <Section title="What they did">
          <List>
            {[
              ["Visited", visitors],
              ["Candidates who signed up", goalVisitors(goals, "signup_candidate")],
              ["Finished an assessment", goalVisitors(goals, "assessment_complete")],
              ["Applied to a job", goalVisitors(goals, "apply_submit")],
              ["Groups that signed up", goalVisitors(goals, "signup_employer")],
              ["Reached checkout", goalVisitors(goals, "checkout_start")],
              ["Paid", goalVisitors(goals, "checkout_success")],
            ].map(([label, n]) => (
              <li key={label} className="flex justify-between gap-4 px-5 py-3.5 text-sm">
                <span className="text-slate-body">{label}</span>
                <span className="font-bold text-ink tabular">{n}</span>
              </li>
            ))}
          </List>
        </Section>

        <Section title="Most visited pages">
          {pages.length === 0 ? (
            <Quiet>Nobody yet in this period.</Quiet>
          ) : (
            <List>
              {pages.map((p) => (
                <li key={p.path} className="flex justify-between gap-4 px-5 py-3 text-sm">
                  <span className="min-w-0 truncate text-slate-body">{p.path === "/" ? "Home page" : p.path}</span>
                  <span className="shrink-0 font-bold text-ink tabular">{p.visitors}</span>
                </li>
              ))}
            </List>
          )}
        </Section>

        <Section title="Sign-ups by source, all time">
          <div className="overflow-x-auto border border-[var(--rule-strong)] bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--rule-strong)] text-left text-xs text-slate-meta">
                  <th className="px-5 py-3 font-normal">Source</th>
                  <th className="px-3 py-3 text-right font-normal">Groups</th>
                  <th className="px-3 py-3 text-right font-normal">Paying</th>
                  <th className="px-5 py-3 text-right font-normal">Candidates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rule-strong)]">
                {known.map((r) => (
                  <tr key={r.channel}>
                    <td className="px-5 py-3 text-slate-body">
                      {CHANNELS[r.channel] ?? r.channel}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-ink tabular">{r.employer_signups}</td>
                    <td className="px-3 py-3 text-right font-bold text-heritage-deep tabular">{r.employer_paying}</td>
                    <td className="px-5 py-3 text-right font-bold text-ink tabular">{r.candidate_signups}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </div>

      <p className="mt-10 max-w-[680px] text-xs leading-relaxed text-slate-meta">
        A visitor is counted once a day with a code that changes daily, so someone who comes back tomorrow
        counts again. No cookies, and nothing here is linked to a person&apos;s account.
      </p>
    </>
  );
}
