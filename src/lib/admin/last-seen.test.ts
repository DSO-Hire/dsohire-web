import { test } from "node:test";
import assert from "node:assert/strict";
import { lastSeenLabel } from "./last-seen";

test("lastSeenLabel", () => {
  const now = new Date("2026-12-17T18:40:00Z");
  assert.equal(lastSeenLabel(null, now), "Never");
  assert.equal(lastSeenLabel("2026-12-17T18:13:11Z", now), "In the last hour");
  assert.equal(lastSeenLabel("2026-12-17T10:00:00Z", now), "8h ago");
  assert.equal(lastSeenLabel("2026-12-16T12:00:00Z", now), "Yesterday");
  assert.equal(lastSeenLabel("2026-12-08T18:20:57Z", now), "9 days ago");
  assert.equal(lastSeenLabel("2026-10-01T18:00:00Z", now), "Oct 1, 2026");
});
