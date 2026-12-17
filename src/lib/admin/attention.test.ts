import { test } from "node:test";
import assert from "node:assert/strict";
import { age, buildAttention, waitingSince, whoseTurn } from "./attention";
import type { Customer, OpsApplication, OpsJob } from "./ops";

const NOW = Date.parse("2026-12-17T21:00:00Z");
const ago = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

const app = (o: Partial<OpsApplication> = {}): OpsApplication => ({
  id: "a1", created_at: ago(2), job_id: "j1", job_title: "Dental Assistant", dso_id: "d1", dso_name: "Acorn",
  candidate_id: "c1", applicant: "Pat L.", guest: true, signed_in: false, source: null,
  place: { city: "Georgetown", state: "TX" }, stage: "New", stage_kind: "open", stage_entered_at: null,
  withdrawn_at: null, hired_at: null, has_resume: true, answered_at: null, last_office_at: null,
  last_office_read: null, last_office_emailed: null, last_applicant_at: null, last_applicant_read: null,
  interview_at: null, ...o,
});
const customer = (o: Partial<Customer> = {}): Customer => ({
  id: "d1", name: "Acorn", slug: "acorn", status: "active", created_at: ago(24 * 40), city: null, state: null,
  tier: "growth", sub_status: "active", current_period_end: null, cancelling: false, paying: true, live_jobs: 1,
  total_jobs: 1, applications: 0, locations: 3, team: 2, owner_name: null, owner_email: null, last_seen_at: ago(3),
  invites: [], duplicate_of: null, ...o,
});
const job = (o: Partial<OpsJob> = {}): OpsJob => ({
  id: "j1", title: "Dentist", status: "active", visibility: "public", confidential: false, distribution_enabled: true,
  role: "dentist", dso_id: "d1", dso_name: "Acorn", posted_at: ago(24 * 13), created_at: ago(24 * 13), city: "Little Rock",
  state: "AR", locations: 1, pay_shown: true, views: 9, views7: 2, spark: [], sources: [], starts: 1, applications: 0,
  waiting: 0, last_application_at: null, ...o,
});
const run = (o: Partial<Parameters<typeof buildAttention>[0]> = {}) =>
  buildAttention({ customers: [], jobs: [], applications: [], pulse: null, health: null, now: NOW, ...o });

test("whose turn follows the conversation", () => {
  assert.equal(whoseTurn(app()), "office");
  const sent = { answered_at: ago(1), last_office_at: ago(1), last_office_read: false };
  assert.equal(whoseTurn(app(sent)), "applicant");
  assert.equal(whoseTurn(app({ ...sent, last_office_read: true })), "talking");
  assert.equal(whoseTurn(app({ ...sent, last_applicant_at: ago(0.5) })), "office");
  assert.equal(whoseTurn(app({ ...sent, interview_at: ago(-24) })), "interview");
  assert.equal(whoseTurn(app({ stage_kind: "rejected" })), "closed");
});

test("a wait is measured from the last thing that happened", () => {
  assert.equal(
    waitingSince(app({ answered_at: ago(30), last_office_at: ago(30), last_applicant_at: ago(5) })),
    ago(5)
  );
});

test("a healthy day is an empty list", () => {
  assert.deepEqual(run({ customers: [customer()], applications: [app()], jobs: [job({ applications: 2 })] }), []);
});

test("an unanswered applicant shows after a day and turns urgent after three", () => {
  assert.equal(run({ applications: [app({ created_at: ago(30) })] })[0]?.tone, "soon");
  assert.equal(run({ applications: [app({ created_at: ago(80) })] })[0]?.tone, "now");
});

test("teammates locked out of a paying customer come first", () => {
  const invites = [
    { email: "a@x.com", role: "admin", sent_at: ago(400), expired: true, other_account: "Acorn" },
    { email: "b@x.com", role: "admin", sent_at: ago(10), expired: false, other_account: null },
  ];
  const items = run({ customers: [customer({ invites })], jobs: [job()] });
  assert.equal(items[0].key, "invites:d1");
  assert.equal(items[0].invites?.people.length, 1);
  assert.equal(items[1].key, "dry:j1");
});

test("a duplicate sign-up isn't reported as a lost sale", () => {
  const extra = { paying: false, sub_status: null, created_at: ago(48), live_jobs: 0 };
  assert.equal(run({ customers: [customer({ ...extra, duplicate_of: "d0" })] }).length, 0);
  assert.equal(run({ customers: [customer(extra)] })[0].key, "unpaid:d1");
});

test("ages read like a person said them", () => {
  assert.equal(age(ago(0.25), NOW), "15 minutes");
  assert.equal(age(ago(1), NOW), "1 hour");
  assert.equal(age(ago(72), NOW), "3 days");
});
