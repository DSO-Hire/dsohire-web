import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alreadyToldJobFilled, defaultFillMessage, fillMessageProblem, isFillSource,
  noticeOnByDefault, showsFilledTag,
} from "./fill-notice";

test("someone with an offer is left out by default; they are probably the hire", () => {
  assert.equal(noticeOnByDefault("offer"), false);
  for (const k of ["open", "screen", "interview"]) assert.equal(noticeOnByDefault(k), true);
  for (const k of ["hired", "rejected", "withdrawn"]) assert.equal(noticeOnByDefault(k), false);
});

test("the filled tag never appears on a hired, offered or closed application", () => {
  assert.equal(showsFilledTag("filled", "open"), true);
  assert.equal(showsFilledTag("active", "open"), false);
  for (const k of ["hired", "offer", "rejected", "withdrawn"]) assert.equal(showsFilledTag("filled", k), false);
});

test("the default message has no em dash and passes its own check", () => {
  const m = defaultFillMessage("Dental Assistant");
  assert.ok(!m.includes("\u2014"));
  assert.equal(fillMessageProblem(m, ["Bridgeway Dental Partners"]), null);
});

test("a hidden group name can't go out in an edited message", () => {
  assert.match(fillMessageProblem("Thanks from all of us at Bridgeway!", ["Bridgeway Dental Partners"]) ?? "", /hides/);
  assert.equal(fillMessageProblem("Thanks from all of us at Bridgeway!", []), null);
});

test("a hidden practice name can't go out either", () => {
  const hidden = ["Bridgeway Dental Partners", "Riverfront Family Dental"];
  assert.match(fillMessageProblem("The team at Riverfront says thanks.", hidden) ?? "", /Riverfront/);
});

test("empty and oversized messages are refused", () => {
  assert.ok(fillMessageProblem("   ", []));
  assert.ok(fillMessageProblem("x".repeat(1001), []));
});

test("a later close-out doesn't email twice, unless the job was reopened", () => {
  const at = "2026-12-22T15:00:00.000Z";
  const told = { filled_at: "2026-12-22T15:00:00+00:00", notified_at: at };
  assert.equal(alreadyToldJobFilled({ status: "filled", filled_at: at }, told), true);
  assert.equal(alreadyToldJobFilled({ status: "active", filled_at: null }, told), false);
  assert.equal(alreadyToldJobFilled({ status: "filled", filled_at: "2027-01-05T15:00:00Z" }, told), false);
  assert.equal(alreadyToldJobFilled({ status: "filled", filled_at: at }, { ...told, notified_at: null }), false);
  assert.equal(alreadyToldJobFilled({ status: "filled", filled_at: at }, null), false);
});

test("only known answers are stored", () => {
  assert.equal(isFillSource("referral"), true);
  assert.equal(isFillSource("indeed"), false);
  assert.equal(isFillSource(null), false);
});
