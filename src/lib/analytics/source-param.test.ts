import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSourceTag, withSourceParam } from "./source-param";

test("withSourceParam carries the careers-embed tag to the apply links", () => {
  assert.equal(
    withSourceParam("/jobs/j1/apply", "careers-embed:secure-dentures-and-implants"),
    "/jobs/j1/apply?source=careers-embed%3Asecure-dentures-and-implants",
  );
  assert.equal(withSourceParam("/jobs/j1/apply/guest", "indeed"), "/jobs/j1/apply/guest?source=indeed");
  assert.equal(withSourceParam("/jobs/j1/apply?x=1", "indeed"), "/jobs/j1/apply?x=1&source=indeed");
});

test("no tag, no change", () => {
  assert.equal(withSourceParam("/jobs/j1/apply", null), "/jobs/j1/apply");
  assert.equal(withSourceParam("/jobs/j1/apply", "   "), "/jobs/j1/apply");
});

test("cleanSourceTag matches the apply pages (trim, 64 max)", () => {
  assert.equal(cleanSourceTag("  linkedin  "), "linkedin");
  assert.equal(cleanSourceTag("x".repeat(80))?.length, 64);
  assert.equal(cleanSourceTag(undefined), null);
});

test("the sign-up return link with a source still passes the allowlist", () => {
  const NEXT_ALLOWLIST = /^\/(candidate\/|jobs(\/|\?|$))/; // candidate sign-up/sign-in
  assert.match(withSourceParam("/jobs/j1/apply", "careers-embed:acme"), NEXT_ALLOWLIST);
});
