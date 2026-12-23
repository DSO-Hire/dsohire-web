/**
 * The corporate function list lives in functions.ts, but the database rule and
 * the matching engine each need their own copy. The database copy once fell
 * four behind, and jobs of those types could not be saved.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CORPORATE_FUNCTIONS, CORPORATE_FUNCTION_SLUGS } from "./functions";
import { CORPORATE_FUNCTION_LABELS } from "@/lib/practice-fit/corporate-function";

const sorted = (list: Iterable<string>) => [...list].sort();

test("the database accepts exactly the corporate functions the form offers", () => {
  const dir = join(process.cwd(), "supabase", "migrations");
  const rules = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8").replace(/--.*$/gm, ""))
    .flatMap((sql) => [
      ...sql.matchAll(/add constraint jobs_corporate_function_check\s+check\s*\(([\s\S]*?)\)\s*\)/gi),
    ]);
  const newest = rules.at(-1);
  assert.ok(newest, "no migration defines jobs_corporate_function_check");
  const allowed = [...newest[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(sorted(allowed), sorted(CORPORATE_FUNCTION_SLUGS));
});

test("the matching engine knows every corporate function by the same name", () => {
  assert.deepEqual(
    CORPORATE_FUNCTION_LABELS,
    Object.fromEntries(CORPORATE_FUNCTIONS.map((f) => [f.slug, f.label])),
  );
});

test("the job save code uses the shared list, not its own", () => {
  const src = readFileSync(
    join(process.cwd(), "src/app/employer/(app)/jobs/actions.ts"),
    "utf8",
  );
  assert.match(src, /CORPORATE_FUNCTION_SLUGS\.includes\(rawCorpFn\)/);
});
