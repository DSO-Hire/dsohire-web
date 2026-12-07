import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeForLabel, forKey, buildDemoAccountIndex, demoKeysForAccount } from "./demo";

test("sanitizeForLabel: keeps names, normalizes separators", () => {
  assert.equal(sanitizeForLabel("Bridgeway+Dental"), "Bridgeway Dental");
  assert.equal(sanitizeForLabel("  Smile_Partners   DSO "), "Smile Partners DSO");
  assert.equal(sanitizeForLabel("O'Neil & Sons, P.C."), "O'Neil & Sons, P.C.");
});

test("sanitizeForLabel: strips markup and junk, rejects empties", () => {
  assert.equal(sanitizeForLabel("<script>alert(1)</script>"), "scriptalert1script");
  assert.equal(sanitizeForLabel("<>{}"), null);
  assert.equal(sanitizeForLabel(""), null);
  assert.equal(sanitizeForLabel(null), null);
  assert.equal(sanitizeForLabel("x".repeat(90))?.length, 60);
});

test("forKey: case and punctuation insensitive", () => {
  assert.equal(forKey("Bridgeway Dental"), "bridgeway-dental");
  assert.equal(forKey("bridgeway-dental"), "bridgeway-dental");
  assert.equal(forKey("  Bridgeway, Dental! "), "bridgeway-dental");
});


test("demo keys include the stored key and the name-derived key", () => {
  assert.deepEqual(
    demoKeysForAccount({ name: "Rising Tide Dental Partners", demo_for_key: null }),
    ["rising-tide-dental-partners"],
  );
  assert.deepEqual(
    demoKeysForAccount({ name: "Shared Practices Group", demo_for_key: "spg" }).sort(),
    ["shared-practices-group", "spg"],
  );
});

test("index matches a real open by name and rejects a scanner-mangled one", () => {
  const idx = buildDemoAccountIndex([
    { id: "a1", name: "Rising Tide Dental Partners", demo_for_key: null },
    { id: "a2", name: "Today's Dental Network", demo_for_key: null },
  ]);
  assert.equal(idx.get("rising-tide-dental-partners")?.id, "a1");
  assert.equal(idx.get("today-s-dental-network")?.id, "a2");
  assert.equal(idx.get("evfvat-gvef-efagby-cbegafef"), undefined);
});
