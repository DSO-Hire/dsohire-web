import { test } from "node:test";
import assert from "node:assert/strict";
import { guestApplyPath } from "./guest-apply-path";

const JOB = "/jobs/bc403ef4-d7d4-43be-bfed-a7e5c403e43b";

test("guestApplyPath sends an apply link to the guest form and keeps the source", () => {
  assert.equal(guestApplyPath(`${JOB}/apply`), `${JOB}/apply/guest`);
  assert.equal(
    guestApplyPath(`${JOB}/apply?source=careers-embed%3Aacme`),
    `${JOB}/apply/guest?source=careers-embed%3Aacme`
  );
});

test("guestApplyPath ignores anything else", () => {
  for (const next of [undefined, "", "/candidate/dashboard", JOB, `https://evil.example${JOB}/apply`, `/${JOB}/apply`, `${JOB}/apply/guest`]) {
    assert.equal(guestApplyPath(next), null, String(next));
  }
});
