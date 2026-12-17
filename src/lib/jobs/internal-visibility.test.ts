/**
 * E1.22 guard: internal-only jobs must never show on a public discovery
 * surface. The rule was lost once when search_jobs_public was rebuilt from an
 * older copy, so this checks the NEWEST migration that defines the function,
 * plus every discovery query that reads the jobs table directly.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

test("the newest search_jobs_public definition hides internal-only jobs", () => {
  const latest = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .filter((f) =>
      /create (or replace )?function public\.search_jobs_public/i.test(
        readFileSync(join(MIGRATIONS, f), "utf8"),
      ),
    )
    .at(-1);
  assert.ok(latest, "no migration defines search_jobs_public");
  const sql = readFileSync(join(MIGRATIONS, latest), "utf8").replace(/--.*$/gm, "");
  assert.match(sql, /and j\.visibility = 'public'/, `${latest} dropped the internal-only rule`);
});

const DISCOVERY_FILES = [
  "src/app/candidate/(app)/jobs/page.tsx",
  "src/app/corporate-roles/[function]/page.tsx",
  "src/app/companies/page.tsx",
  "src/app/companies/[slug]/page.tsx",
  "src/lib/practice-fit/roles-that-fit.ts",
  "src/lib/candidate/search-action.ts",
  "src/lib/marketing/home-live.ts",
  "src/lib/marketing/market-pulse.ts",
];

for (const file of DISCOVERY_FILES) {
  test(`${file}: every active-jobs query filters to public jobs`, () => {
    const source = readFileSync(join(process.cwd(), file), "utf8");
    // One chunk per jobs query: from .from("jobs") to the next .from( call.
    const queries = source
      .split(/(?=\.from\(")/)
      .filter((q) => q.startsWith('.from("jobs")') && q.includes('.eq("status", "active")'));
    assert.ok(queries.length > 0, "no active-jobs query found; update this list");
    for (const q of queries) assert.match(q, /\.eq\("visibility", "public"\)/);
  });
}
