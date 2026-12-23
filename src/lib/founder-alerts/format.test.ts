import { test } from "node:test";
import assert from "node:assert/strict";
import { alertEyebrow, formatFounderAlert, type FounderAlertRow } from "./format";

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
  for (const kind of ["subscription_started", "subscription_cancel_scheduled", "payment_failed", "dso_signup", "job_posted", "job_filled", "job_paused", "job_deleted", "application"]) {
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

test("a filled job says who was waiting, whether a hire was recorded, and the source", () => {
  const a = formatFounderAlert(
    row("job_filled", {
      dso_name: "Elm Dental", title: "Dental Assistant", job_id: "j1",
      open_applicants: 1, hired_here: 0, filled_source: "other_site",
    }),
    SITE,
  );
  assert.equal(a.subject, "JOB FILLED: Dental Assistant at Elm Dental");
  assert.match(a.text, /1 applicant was still open/);
  assert.match(a.text, /recorded on the board: No/);
  assert.match(a.text, /Another job site/);
});

test("a pause caused by the plan limit doesn't read as the customer's choice", () => {
  const byPlan = formatFounderAlert(row("job_paused", { dso_name: "X", title: "T", auto_reason: "plan_downgrade" }), SITE);
  const byThem = formatFounderAlert(row("job_paused", { dso_name: "X", title: "T", auto_reason: null }), SITE);
  assert.match(byPlan.text, /automatically/);
  assert.match(byThem.text, /X paused/);
});

test("confidential jobs are never named in a filled, paused or deleted push", () => {
  for (const kind of ["job_filled", "job_paused", "job_deleted"]) {
    const a = formatFounderAlert(row(kind, { dso_name: "X", title: "Secret CFO", confidential: true }), SITE);
    assert.doesNotMatch(a.pushTitle + a.pushMessage, /Secret CFO/);
  }
});

test("the label above the headline reads naturally for every alert", () => {
  const expected: Record<string, string> = {
    subscription_started: "Paid",
    subscription_tier_changed: "Plan change",
    subscription_cancel_scheduled: "Cancel",
    subscription_canceled: "Canceled",
    payment_failed: "Payment failed",
    dso_signup: "New sign-up",
    job_posted: "Job live",
    job_filled: "Job filled",
    job_paused: "Job paused",
    job_deleted: "Job deleted",
    application: "Application",
    broken: "Broken",
    system_test: "DSO Hire alert",
  };
  for (const [kind, label] of Object.entries(expected)) {
    assert.equal(alertEyebrow(formatFounderAlert(row(kind, { dso_name: "X" }), SITE).subject), label);
  }
});
