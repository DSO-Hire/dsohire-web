import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Candidates read `my_applications`, never the `applications` table. A slip
 * here doesn't error, it just comes back empty, so check the source.
 */
const DIRS = ["src/app/candidate", "src/app/jobs"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.tsx?$/.test(e.name) && !e.name.includes(".test.") ? [path] : [];
  });
}

test("candidate pages never read the applications table with the visitor's own access", () => {
  const bad = DIRS.flatMap(sources).flatMap((path) => {
    const code = readFileSync(path, "utf8");
    return [...code.matchAll(/(\w+)(\(\))?\s*\.from\("applications"\)/g)]
      .filter((m) => m[1] === "supabase")
      .map(() => path);
  });
  assert.deepEqual(bad, []);
});

test("the candidate view leaves out what belongs to the office", () => {
  const sql = readFileSync("supabase/migrations/20261223180000_my_applications.sql", "utf8");
  const view = sql.slice(sql.indexOf("create view public.my_applications"), sql.indexOf("comment on view"));
  for (const column of [
    "employer_notes",
    "knockout",
    "assigned_to",
    "moved_from",
    "pipeline_position",
    "stage_id",
    "stage_entered_at",
    "hired_at",
    "updated_at",
    "a.*",
  ]) {
    assert.ok(!view.includes(column), column);
  }
});
