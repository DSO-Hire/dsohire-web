import { test } from "node:test";
import assert from "node:assert/strict";
import { formatFounderAlert, type FounderAlertRow } from "./format";

const SITE = "https://dsohire.com";
const row = (kind: string, payload: Record<string, unknown>, dso_id: string | null = "d1"): FounderAlertRow => ({
  id: "a1", kind, dso_id, payload, created_at: "2026-12-04T15:04:54Z",
});

test("new paid subscription is loud and names the tier", () => {
  const a = formatFounderAlert(row("subscription_started", { dso_name: "Secure Dentures", tier: "growth", status: "active" }), SITE);
  assert.equal(a.subject, "PAID: Secure Dentures subscribed to Growth");
  assert.equal(a.priority, 5);
  assert.equal(a.url, "https://dsohire.com/admin/dso/d1");
});

test("trialing subscriptions are labeled as trials", () => {
  const a = formatFounderAlert(row("subscription_started", { dso_name: "X", tier: "solo", status: "trialing" }), SITE);
  assert.match(a.subject, /\(trial\)$/);
});

test("job posted links to the public listing", () => {
  const a = formatFounderAlert(row("job_posted", { dso_name: "X", title: "Associate Dentist", job_id: "j9" }), SITE);
  assert.equal(a.subject, "JOB LIVE: Associate Dentist at X");
  assert.equal(a.url, "https://dsohire.com/jobs/j9");
});

test("sign-up detail joins location and practice count", () => {
  const a = formatFounderAlert(row("dso_signup", { dso_name: "X", city: "Little Rock", state: "AR", practice_count: 1 }), SITE);
  assert.equal(a.subject, "NEW SIGN-UP: X (Little Rock, AR · 1 practice)");
});

test("application alerts carry no candidate details", () => {
  const a = formatFounderAlert(row("application", { dso_name: "X", title: "Hygienist", job_id: "j1", application_id: "ap1" }), SITE);
  assert.doesNotMatch(a.text + a.pushMessage, /ap1/);
});

test("copy has no em dashes in the alert bodies", () => {
  for (const kind of ["subscription_started", "subscription_cancel_scheduled", "payment_failed", "dso_signup", "job_posted", "application"]) {
    const a = formatFounderAlert(row(kind, { dso_name: "X", tier: "growth", title: "T", job_id: "j" }), SITE);
    assert.doesNotMatch(a.subject + a.pushMessage, /—/);
  }
});

test("unknown kinds still produce an alert", () => {
  const a = formatFounderAlert(row("mystery", {}, null), SITE);
  assert.equal(a.url, "https://dsohire.com/admin");
});

test("a broken alert says what failed and carries no applicant details", () => {
  const a = formatFounderAlert(
    {
      id: "1",
      kind: "broken",
      dso_id: "d1",
      created_at: "2026-12-17T19:40:00Z",
      payload: { check: "message_to_candidate", dso_name: "Elm Dental", title: "Hygienist", application_id: "app-1" },
    },
    "https://dsohire.com",
  );
  assert.equal(a.subject, "BROKEN: Hygienist at Elm Dental");
  assert.match(a.text, /applicant was never emailed/);
  assert.equal(a.priority, 5);
});
