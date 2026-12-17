import { test } from "node:test";
import assert from "node:assert/strict";
import { hasFitSignal } from "./buckets";

test("a score built on zero factors is never shown as a verdict", () => {
  assert.equal(hasFitSignal({ coverage: { scored_count: 0 } }), false);
  assert.equal(hasFitSignal({ coverage: { scored_count: 1 } }), true);
  assert.equal(hasFitSignal({}), true);
});
