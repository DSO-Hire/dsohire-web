import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { allFounderInboxes, founderAlertEmails } from "./recipients";

const original = process.env.FOUNDER_ALERT_EMAILS;
afterEach(() => {
  if (original === undefined) delete process.env.FOUNDER_ALERT_EMAILS;
  else process.env.FOUNDER_ALERT_EMAILS = original;
});

test("with nothing configured, both inboxes are used", () => {
  delete process.env.FOUNDER_ALERT_EMAILS;
  assert.deepEqual(allFounderInboxes(), ["cam@dsohire.com", ...founderAlertEmails()]);
  assert.equal(allFounderInboxes().length, 2);
});

test("an inbox listed twice only gets one copy", () => {
  process.env.FOUNDER_ALERT_EMAILS = "cam@dsohire.com, other@example.com";
  assert.deepEqual(allFounderInboxes(), ["cam@dsohire.com", "other@example.com"]);
});
