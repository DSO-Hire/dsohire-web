import { test } from "node:test";
import assert from "node:assert/strict";
import { candidateAccountExists } from "./account-exists";

function fakeAdmin(result: { data: unknown; error: { message: string } | null }, calls: unknown[] = []) {
  return {
    rpc: async (name: string, args: unknown) => {
      calls.push([name, args]);
      return result;
    },
  } as never;
}

test("finds an account by login email, however it was typed", async () => {
  const calls: unknown[] = [];
  assert.equal(await candidateAccountExists(fakeAdmin({ data: true, error: null }, calls), "  Me@Example.com "), true);
  assert.deepEqual(calls, [["candidate_login_exists", { p_email: "me@example.com" }]]);
});

test("no account means they can apply as a guest", async () => {
  assert.equal(await candidateAccountExists(fakeAdmin({ data: false, error: null }), "new@example.com"), false);
});

test("a failed lookup never blocks an application", async () => {
  assert.equal(await candidateAccountExists(fakeAdmin({ data: null, error: { message: "down" } }), "me@example.com"), false);
});
