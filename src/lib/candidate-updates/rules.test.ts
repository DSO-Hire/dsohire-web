import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_TEMPLATES } from "@/lib/email/templates/defaults";
import {
  decideSettledMove,
  DEFAULT_REJECTION_MESSAGE,
  fillTokens,
  reachesCandidate,
  rejectionChoiceProblem,
  REJECTION_MESSAGE_MAX,
  templateToText,
  tellState,
  type SettledMove,
} from "./rules";

const move = (over: Partial<SettledMove> = {}): SettledMove => ({
  fromKind: "open",
  toKind: "screen",
  currentStageId: "b",
  toStageId: "b",
  jobFilled: false,
  hideStages: false,
  movedToAnotherJob: false,
  visibleKind: "open",
  alreadyToldReviewed: false,
  ...over,
});

test("first settled move forward sends one reviewed note", () => {
  for (const toKind of ["screen", "interview", "offer"] as const) {
    assert.deepEqual(decideSettledMove(move({ toKind })), { reviewed: true, officeRules: true });
  }
});

test("never a second reviewed note, nor after a real invite or letter", () => {
  assert.equal(decideSettledMove(move({ alreadyToldReviewed: true })).reviewed, false);
  assert.equal(decideSettledMove(move({ visibleKind: "interview" })).reviewed, false);
  assert.equal(decideSettledMove(move({ visibleKind: "offer" })).reviewed, false);
});

test("hired and back-to-new send no reviewed note", () => {
  assert.equal(decideSettledMove(move({ toKind: "hired" })).reviewed, false);
  assert.equal(decideSettledMove(move({ fromKind: "screen", toKind: "open" })).reviewed, false);
});

test("total silence for rejections, withdrawals and anything out of date", () => {
  const quiet = { reviewed: false, officeRules: false };
  for (const over of [
    { toKind: "rejected" },
    { toKind: "withdrawn" },
    { currentStageId: "c" },
    { jobFilled: true },
    { hideStages: true },
    { movedToAnotherJob: true },
  ] as Partial<SettledMove>[]) {
    assert.deepEqual(decideSettledMove(move(over)), quiet, JSON.stringify(over));
  }
});

test("only actions a candidate would see wait", () => {
  assert.ok(reachesCandidate("email_candidate"));
  assert.ok(reachesCandidate("inbox_system_message"));
  assert.ok(!reachesCandidate("add_tag"));
  assert.ok(!reachesCandidate("notify_teammate"));
});

test("tellState", () => {
  const now = Date.parse("2027-01-04T15:00:00Z");
  const n = (o: object) => ({ choice: null, send_at: null, told_at: null, ...o });
  assert.equal(tellState(null, now), "not_told");
  assert.equal(tellState(n({ choice: "later" }), now), "not_told");
  assert.equal(tellState(n({ choice: "email", send_at: "2027-01-05T15:00:00Z" }), now), "scheduled");
  assert.equal(tellState(n({ choice: "email", send_at: "2027-01-04T14:59:00Z" }), now), "sending");
  assert.equal(tellState(n({ choice: "self", told_at: "2027-01-04T14:00:00Z" }), now), "told");
});

test("nothing goes ahead without a choice", () => {
  assert.ok(rejectionChoiceProblem(null));
  assert.ok(rejectionChoiceProblem(undefined));
  assert.ok(rejectionChoiceProblem({ choice: "auto" } as never));
  assert.equal(rejectionChoiceProblem({ choice: "self" }), null);
  assert.equal(rejectionChoiceProblem({ choice: "later" }), null);
});

test("email choice: words, length, blanks, hidden names, time", () => {
  const now = Date.parse("2027-01-04T15:00:00Z");
  const p = (message: string, sendAt: string | null = null, hidden: string[] = []) =>
    rejectionChoiceProblem({ choice: "email", message, sendAt }, hidden, now);
  assert.equal(p(DEFAULT_REJECTION_MESSAGE), null);
  assert.ok(p("   "));
  assert.ok(p("x".repeat(REJECTION_MESSAGE_MAX + 1)));
  assert.equal(p("Hi {{candidate.first_name}}"), null);
  assert.match(p("Hi {{candidate.phone}}")!, /candidate\.phone/);
  assert.match(p("Thanks from Bluebird Dental Group", null, ["Bluebird Dental Group"])!, /hides/);
  assert.equal(p("ok", "2027-01-05T15:00:00Z"), null);
  assert.ok(p("ok", ""));
  assert.match(p("ok", "2027-01-03T15:00:00Z")!, /passed/);
  assert.match(p("ok", "2027-03-05T15:00:00Z")!, /within/);
});

test("fillTokens leaves unknown blanks visible", () => {
  assert.equal(
    fillTokens("{{ candidate.first_name }}, {{job.title}}", { "job.title": "Hygienist" }),
    "{{ candidate.first_name }}, Hygienist",
  );
});

test("a saved template becomes editable text, and ours matches the default", () => {
  assert.equal(templateToText("<p>Hi &amp; <strong>thanks</strong></p>\n<p>Bye<br>now</p>"), "Hi & thanks\n\nBye\nnow");
  assert.equal(
    templateToText(DEFAULT_TEMPLATES["candidate.application_rejected"].body_html),
    DEFAULT_REJECTION_MESSAGE,
  );
});
