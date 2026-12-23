import assert from "node:assert/strict";
import test from "node:test";
import { render } from "@react-email/components";
import { contactFormAlert, demoVisitAlert, killSwitchAlert, leadAlert } from "./internal-alerts";

const contact = (message: string) =>
  render(contactFormAlert({ name: "Pat <b>Lee</b>", email: "pat@example.com", message }));

test("a stranger's message is escaped and never becomes a link", async () => {
  const html = await contact(
    'Hi\nAccount: https://evil.example/login\n<img src=x onerror=alert(1)><a href="https://evil.example">go</a>',
  );
  assert.ok(html.includes("Hi\nAccount: https://evil.example/login"), "words and line breaks kept");
  assert.ok(html.includes("&lt;img src=x"));
  assert.ok(html.includes("Pat &lt;b&gt;Lee&lt;/b&gt;"));
  assert.ok(!html.includes('href="https://evil.example'));
  assert.ok(!html.includes("<img src=x"));
});

test("blank details are left out", async () => {
  const html = await render(
    leadAlert({ kindLabel: "Demo request", contact: "a@example.com", contactType: "email", name: null }),
  );
  assert.ok(html.includes("a@example.com (email)"));
  assert.ok(html.includes('href="https://dsohire.com/admin/leads"'));
  assert.ok(!html.includes(">Company<"));
});

test("demo visit keeps both links", async () => {
  const html = await render(
    demoVisitAlert({
      paragraphs: ["A opened it."],
      accountUrl: "https://dsohire.com/crm/accounts/1",
      allOpensUrl: "https://dsohire.com/crm/inbox?tab=demos",
    }),
  );
  assert.ok(html.includes("https://dsohire.com/crm/accounts/1"));
  assert.ok(html.includes("https://dsohire.com/crm/inbox?tab=demos"));
});

test("shutoff alert drops only the emoji from its headline", async () => {
  const show = (subject: string) =>
    render(killSwitchAlert({ subject, rows: [{ label: "Scope", value: "global" }], paragraphs: ["Frozen."] }));
  assert.ok((await show("🚨 [URGENT] Global switch tripped")).includes(">[URGENT] Global switch tripped<"));
  assert.ok((await show("⚠ Per-DSO switch tripped")).includes(">Per-DSO switch tripped<"));
});
