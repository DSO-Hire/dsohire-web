/** /admin/candidates: real people who signed up or applied. */

import Link from "next/link";
import type { Metadata } from "next";
import { requireSuperadmin } from "@/lib/admin/gate";
import { lastSeenLabel } from "@/lib/admin/last-seen";
import { humanizeRole } from "@/lib/admin/liquidity";
import { nowMs, placeOf, shortDate } from "@/lib/admin/format";
import { loadCandidates, type OpsCandidate } from "@/lib/admin/ops";
import { Figures, List, LoadProblem, PageHead, Quiet, Tag } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Candidates · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminCandidates() {
  await requireSuperadmin("/admin/candidates");
  const rows = await loadCandidates();
  const now = nowMs();
  if (!rows) return <><PageHead title="Candidates" /><LoadProblem what="candidates" /></>;
  const n = (f: (c: OpsCandidate) => boolean) => String(rows.filter(f).length);
  const monthAgo = new Date(now - 30 * 86_400_000).toISOString();
  return (
    <>
      <PageHead title="Candidates">Our own accounts and test sign-ups are left out.</PageHead>
      <Figures
        items={[
          { label: "People", value: String(rows.length) },
          { label: "New in 30 days", value: n((c) => c.created_at > monthAgo) },
          { label: "Open to recruiters", value: n((c) => c.discoverable), note: "employers can find them" },
          { label: "Finished an assessment", value: n((c) => c.assessed) },
          { label: "Have applied", value: n((c) => c.applications > 0) },
        ]}
      />
      <div className="mt-10">
        {rows.length === 0 ? (
          <Quiet>Nobody has signed up yet.</Quiet>
        ) : (
          <List>
            {rows.map((c) => {
              const role = c.title ?? c.desired_roles?.slice(0, 2).map(humanizeRole).join(", ");
              return (
                <li key={c.id} className="relative flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 transition-colors hover:bg-ivory-deep/40">
                  <div className="min-w-[200px] flex-1">
                    <Link href={`/admin/candidate/${c.id}`} className="text-base font-bold text-ink after:absolute after:inset-0">
                      {c.name ?? "No name yet"}
                    </Link>
                    <p className="text-sm text-slate-body">{[role, placeOf(c)].filter(Boolean).join(" · ") || "Profile not filled in"}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.applications > 0 && <Tag tone="good">Applied</Tag>}
                    {c.guest ? <Tag>No account yet</Tag> : c.discoverable ? <Tag tone="good">Open to recruiters</Tag> : <Tag>Private</Tag>}
                    {c.assessed && <Tag>Assessed</Tag>}
                  </div>
                  <div className="w-full text-xs text-slate-meta sm:w-[150px] sm:text-right">
                    <span className="mr-3 sm:mr-0 sm:block">Joined {shortDate(c.created_at)}</span>
                    {!c.guest && <span>Seen: {lastSeenLabel(c.last_seen_at, new Date(now))}</span>}
                  </div>
                </li>
              );
            })}
          </List>
        )}
      </div>
    </>
  );
}
