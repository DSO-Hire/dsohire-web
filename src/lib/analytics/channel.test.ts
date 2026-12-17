import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyChannel } from "./channel";

const none = { source: null, medium: null, campaign: null, term: null, content: null };
const from = (host: string | null) => classifyChannel(host, none);

test("ChatGPT is not a social network", () => {
  // "chatgpt.com" contains "t.co", which used to file it under Twitter.
  assert.equal(from("chatgpt.com"), "AI Assistant");
  assert.equal(from("www.perplexity.ai"), "AI Assistant");
});

test("short domains only match themselves", () => {
  assert.equal(from("t.co"), "Organic Social");
  assert.equal(from("x.com"), "Organic Social");
  assert.equal(from("www.netflix.com"), "Referral");
});

test("our own pages are not referrals", () => {
  assert.equal(from("dsohire.com"), "Direct");
  assert.equal(from("www.dsohire.com"), "Direct");
});

test("the usual channels still work", () => {
  assert.equal(from("www.google.com"), "Organic Search");
  assert.equal(from("com.linkedin.android"), "Organic Social");
  assert.equal(from(null), "Direct");
  assert.equal(classifyChannel(null, { ...none, source: "linkedin" }), "Organic Social");
});
