import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadNationalSalary, loadStateMetros, loadStateSalary } from "./salary";

/** A client whose every query resolves to `result`. */
function client(result: { data: unknown; error: unknown }): SupabaseClient {
  const q = { select: () => q, eq: () => q, then: (ok: (r: unknown) => unknown) => Promise.resolve(result).then(ok) };
  return { from: () => q } as unknown as SupabaseClient;
}

// Salary pages are saved for days. A failed query must throw, so the last good
// copy stays up, and never look like "no data", which would save a 404.
test("a failed query throws instead of reading as no data", async () => {
  const down = client({ data: null, error: { message: "timeout" } });
  await assert.rejects(loadNationalSalary(down, "29-1292"), /timeout/);
  await assert.rejects(loadStateSalary(down, "29-1292", "CO"), /timeout/);
  await assert.rejects(loadStateMetros(down, "29-1292", "CO"), /timeout/);
});

test("genuinely missing data is still just missing", async () => {
  const empty = client({ data: [], error: null });
  assert.equal(await loadNationalSalary(empty, "29-1292"), null);
  assert.deepEqual(await loadStateMetros(empty, "29-1292", "CO"), []);
});
