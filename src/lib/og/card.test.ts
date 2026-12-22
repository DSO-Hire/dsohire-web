import assert from "node:assert/strict";
import { test } from "node:test";

import { renderOgCard } from "./card";

test("share image still renders when Google Fonts is unreachable", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("fetch failed");
  });

  const res = await renderOgCard({ eyebrow: "Test group", title: "Dental Hygienist" });
  const bytes = new Uint8Array(await res.arrayBuffer());

  assert.deepEqual([...bytes.slice(1, 4)], [0x50, 0x4e, 0x47], "expected a PNG");
});
