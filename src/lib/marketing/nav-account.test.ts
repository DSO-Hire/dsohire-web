import assert from "node:assert/strict";
import test from "node:test";
import { hasSessionCookie, navAccountFor } from "./nav-account";

test("signed-out menu follows the page's audience", () => {
  assert.equal(navAccountFor("guest", "candidate").primaryCtaLabel, "Browse jobs");
  assert.equal(navAccountFor("guest", "dso").primaryCtaHref, "/pricing");
  assert.equal(navAccountFor("guest", "candidate").signInHref, "/sign-in");
});

test("a signed-in visitor's role beats the page's audience", () => {
  assert.equal(navAccountFor("employer", "candidate").primaryCtaHref, "/employer/jobs/new");
  assert.equal(navAccountFor("employer", "candidate").signInHref, "/employer/dashboard");
  assert.equal(navAccountFor("candidate", "dso").primaryCtaHref, "/jobs");
  assert.equal(navAccountFor("candidate", "dso").signInHref, "/candidate/dashboard");
});

test("session cookie check spots whole and split cookies only", () => {
  assert.equal(hasSessionCookie("theme=dark; sb-abc-auth-token=base64-x"), true);
  assert.equal(hasSessionCookie("sb-abc-auth-token.0=base64-x; sb-abc-auth-token.1=y"), true);
  assert.equal(hasSessionCookie(""), false);
  assert.equal(hasSessionCookie("theme=dark; sb-abc-auth-token-code-verifier=z"), false);
  assert.equal(hasSessionCookie("sb-abc-auth-token="), false);
});
