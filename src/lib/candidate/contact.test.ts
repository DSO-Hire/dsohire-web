import { test } from "node:test";
import assert from "node:assert/strict";
import { candidateLink, resolveCandidateContact } from "./contact";

type Row = Record<string, unknown> | null;
function fakeAdmin(row: Row, authEmail: string | null = null) {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: row, error: null }) };
  return {
    from: () => query,
    auth: { admin: { getUserById: async () => ({ data: { user: authEmail ? { email: authEmail } : null } }) } },
  } as never;
}

test("a guest is reached at the email they applied with", async () => {
  const c = await resolveCandidateContact(
    fakeAdmin({ id: "c1", auth_user_id: null, email: "guest@example.com", is_guest: true, deleted_at: null }),
    "c1",
  );
  assert.deepEqual(c, { candidateId: "c1", email: "guest@example.com", userId: null });
});

test("an account holder is reached at their login email", async () => {
  const c = await resolveCandidateContact(
    fakeAdmin({ id: "c1", auth_user_id: "u1", email: null, is_guest: false, deleted_at: null }, "me@example.com"),
    "c1",
  );
  assert.deepEqual(c, { candidateId: "c1", email: "me@example.com", userId: "u1" });
});

test("deleted or unreachable candidates get nothing", async () => {
  const base = { id: "c1", auth_user_id: null, email: "x@example.com", is_guest: true };
  assert.equal(await resolveCandidateContact(fakeAdmin({ ...base, deleted_at: "2026-01-01" }), "c1"), null);
  assert.equal(await resolveCandidateContact(fakeAdmin({ ...base, email: null, deleted_at: null }), "c1"), null);
  assert.equal(await resolveCandidateContact(fakeAdmin(null), "c1"), null);
  assert.equal(await resolveCandidateContact(fakeAdmin(null), null), null);
});

test("guest links go through the claim page, account links go straight there", () => {
  assert.equal(
    candidateLink({ email: "a+b@example.com", userId: null }, "/candidate/applications/1"),
    "https://dsohire.com/candidate/claim?email=a%2Bb%40example.com&next=%2Fcandidate%2Fapplications%2F1",
  );
  assert.equal(
    candidateLink({ email: "a@example.com", userId: "u" }, "/candidate/applications/1"),
    "https://dsohire.com/candidate/applications/1",
  );
});
