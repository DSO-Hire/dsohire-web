import assert from "node:assert/strict";
import { test } from "node:test";
import { processCandidateUpdates, type Deps, type MoveFacts, type NoticeRow, type QueueRow } from "./process";

const app = { applicationId: "a1", candidateId: "c1", dsoId: "d1", jobId: "j1", jobTitle: "Hygienist" };
const queue = (id: string) => ({ application_id: id }) as QueueRow;
const notice = (id: string) => ({ id }) as NoticeRow;
const facts = (over: Partial<MoveFacts["move"]> = {}): MoveFacts => ({
  ...app,
  fromLabel: "New",
  toLabel: "Screening",
  move: {
    fromKind: "open",
    toKind: "screen",
    currentStageId: "s",
    toStageId: "s",
    jobFilled: false,
    hideStages: false,
    movedToAnotherJob: false,
    visibleKind: "open",
    alreadyToldReviewed: false,
    ...over,
  },
});

function fake(over: Partial<Deps> = {}) {
  const log: string[] = [];
  const deps: Deps = {
    claimMoves: async () => [],
    claimRejections: async () => [],
    loadMove: async () => facts(),
    sendReviewed: async () => (log.push("reviewed"), true),
    runOfficeRules: async () => void log.push("rules"),
    finishMove: async (r) => void log.push(`finish ${r.application_id}`),
    loadRejection: async () => ({ ...app, message: "m" }),
    sendRejection: async () => (log.push("reject"), true),
    markTold: async (r) => void log.push(`told ${r.id}`),
    ...over,
  };
  return { deps, log };
}

test("a settled move: note, office rules, then done", async () => {
  const { deps, log } = fake({ claimMoves: async () => [queue("q")] });
  assert.deepEqual(await processCandidateUpdates(deps), { moves: 1, rejections: 0, failed: 0 });
  assert.deepEqual(log, ["reviewed", "rules", "finish q"]);
});

test("a rejected or put-back card closes quietly", async () => {
  for (const f of [facts({ toKind: "rejected" }), facts({ currentStageId: "x" }), null]) {
    const { deps, log } = fake({ claimMoves: async () => [queue("q")], loadMove: async () => f });
    await processCandidateUpdates(deps);
    assert.deepEqual(log, ["finish q"]);
  }
});

test("a note that didn't send is kept for another try, with no rules run", async () => {
  const { deps, log } = fake({ claimMoves: async () => [queue("q")], sendReviewed: async () => false });
  assert.equal((await processCandidateUpdates(deps)).failed, 1);
  assert.deepEqual(log, []);
});

test("told only after the rejection email really went", async () => {
  const ok = fake({ claimRejections: async () => [notice("n")] });
  await processCandidateUpdates(ok.deps);
  assert.deepEqual(ok.log, ["reject", "told n"]);

  const bad = fake({ claimRejections: async () => [notice("n")], sendRejection: async () => false });
  assert.equal((await processCandidateUpdates(bad.deps)).failed, 1);
  assert.deepEqual(bad.log, []);
});

test("a rejection the office took back sends nothing", async () => {
  const { deps, log } = fake({ claimRejections: async () => [notice("n")], loadRejection: async () => null });
  await processCandidateUpdates(deps);
  assert.deepEqual(log, []);
});

test("one failure doesn't stop the next person", async () => {
  let n = 0;
  const { deps, log } = fake({
    claimRejections: async () => [notice("1"), notice("2")],
    loadRejection: async () => {
      if (n++ === 0) throw new Error("read failed");
      return { ...app, message: "m" };
    },
  });
  assert.deepEqual(await processCandidateUpdates(deps), { moves: 0, rejections: 1, failed: 1 });
  assert.deepEqual(log, ["reject", "told 2"]);
});
