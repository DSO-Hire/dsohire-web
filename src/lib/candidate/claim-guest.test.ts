/**
 * A guest's emailed links must keep working for as long as their
 * application is on file, even past the 90-day claim window.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { guestStillClaimable } from "./claim-guest";

const now = new Date("2027-06-01T12:00:00Z");
const past = "2027-03-17T00:00:00Z"; // 90-day window already over
const future = "2027-08-01T00:00:00Z";

test("within the window: claimable", () => {
  assert.equal(guestStillClaimable(future, true, now), true);
  assert.equal(guestStillClaimable(future, false, now), true);
});

test("window over but the office is still in touch about an application: claimable", () => {
  assert.equal(guestStillClaimable(past, true, now), true);
});

test("window over and no application on file: not claimable", () => {
  assert.equal(guestStillClaimable(past, false, now), false);
});

test("no window recorded: claimable", () => {
  assert.equal(guestStillClaimable(null, false, now), true);
});
