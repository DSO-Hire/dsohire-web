/**
 * /admin/dsos: customers first, then everyone who signed up without paying.
 * Verify, suspend and the rest live on each customer's own page.
 */

import Link from "next/link";
import type { Metadata } from "next";
import { lastSeenLabel } from "@/lib/admin/last-seen";
import { dollars, nowMs, placeOf, plural, shortDate } from "@/lib/admin/format";
import { loadCustomers, monthlyRevenue, type Customer } from "@/lib/admin/ops";
import { PRICING_TIERS, isPricingTier } from "@/lib/stripe/prices";
import { Figures, List, LoadProblem, PageHead, Quiet, Section, Tag } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Customers · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminCustomers() {
  const rows = await loadCustomers();
  const now = nowMs();
  if (!rows) return <><PageHead title="Customers" /><LoadProblem what="customers" /></>;
  const paying = rows.filter((c) => c.paying);
  const rest = rows.filter((c) => !c.paying);
  const revenue = monthlyRevenue(rows);
  return (
    <>
      <PageHead title="Customers" />
      <Figures
        items={[
          { label: "Paying groups", value: String(paying.length) },
          { label: "Monthly revenue", value: dollars(revenue), note: "at list price" },
          { label: "Yearly pace", value: dollars(revenue * 12) },
          { label: "Their locations", value: String(paying.reduce((n, c) => n + c.locations, 0)) },
          { label: "Their live jobs", value: String(paying.reduce((n, c) => n + c.live_jobs, 0)) },
        ]}
      />
      <Section title="Paying" className="mt-10">
        {paying.length ? <Rows rows={paying} now={now} /> : <Quiet>No paying groups yet.</Quiet>}
      </Section>
      {rest.length > 0 && (
        <Section title="Signed up, not paying" className="mt-10">
          <Rows rows={rest} now={now} />
        </Section>
      )}
    </>
  );
}

function plan(c: Customer): string {
  return isPricingTier(c.tier) ? PRICING_TIERS[c.tier].name : "No plan";
}

function Rows({ rows, now }: { rows: Customer[]; now: number }) {
  return (
    <List>
      {rows.map((c) => {
        const open = c.invites.filter((i) => i.expired || i.other_account).length;
        return (
          <li key={c.id} className="relative flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-5 transition-colors hover:bg-ivory-deep/40">
            <div className="min-w-[240px] flex-1">
              <Link href={`/admin/dso/${c.id}`} className="text-base font-bold text-ink after:absolute after:inset-0">
                {c.name}
              </Link>
              <p className="mt-0.5 text-sm text-slate-body">
                {[placeOf(c), c.owner_name].filter(Boolean).join(" · ")}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Tag tone={c.paying ? "good" : "plain"}>{plan(c)}</Tag>
                {c.status !== "active" && <Tag>{c.status}</Tag>}
                {c.cancelling && <Tag tone="bad">Set to cancel</Tag>}
                {["past_due", "unpaid", "incomplete"].includes(c.sub_status ?? "") && <Tag tone="bad">Payment problem</Tag>}
                {open > 0 && <Tag tone="bad">{plural(open, "teammate")} locked out</Tag>}
                {c.duplicate_of && <Tag>Duplicate</Tag>}
              </div>
            </div>
            <dl className="grid grid-cols-3 gap-x-6 text-sm">
              {[
                ["Live jobs", c.live_jobs],
                ["Applicants", c.applications],
                ["Team", c.team],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-slate-meta">{k}</dt>
                  <dd className="text-xl font-extrabold tracking-[-0.02em] text-ink tabular">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="w-full text-xs leading-relaxed text-slate-meta sm:w-[150px] sm:text-right">
              <div>Seen: {lastSeenLabel(c.last_seen_at, new Date(now))}</div>
              <div>
                {c.paying && c.current_period_end
                  ? `${c.cancelling ? "Ends" : "Renews"} ${shortDate(c.current_period_end)}`
                  : `Joined ${shortDate(c.created_at)}`}
              </div>
            </div>
          </li>
        );
      })}
    </List>
  );
}
