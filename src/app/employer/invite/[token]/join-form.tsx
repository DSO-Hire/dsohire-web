"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { joinWithCode, sendInviteCode, type InviteCodeState } from "../actions";

const FIELD =
  "mt-2 w-full border border-[var(--rule-strong)] bg-card px-4 py-3.5 text-base text-ink outline-none transition-colors focus:border-heritage focus:ring-1 focus:ring-heritage";

/** For anyone who isn't signed in: name, then a code to the invited address. */
export function JoinForm({ token, email, teamName }: { token: string; email: string; teamName: string }) {
  const [sent, send, sending] = useActionState<InviteCodeState, FormData>(sendInviteCode, { ok: false });
  const [joined, join, joining] = useActionState<InviteCodeState, FormData>(joinWithCode, { ok: false });

  if (!sent.ok) {
    return (
      <form action={send} className="mt-8 max-w-[560px] space-y-5">
        <input type="hidden" name="token" value={token} />
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-ink">
            First name
            <input name="first_name" required maxLength={80} autoComplete="given-name" defaultValue={sent.first} className={FIELD} />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Last name
            <input name="last_name" required maxLength={80} autoComplete="family-name" defaultValue={sent.last} className={FIELD} />
          </label>
        </div>
        <p className="text-sm leading-relaxed text-slate-body">
          We&apos;ll email a code to{" "}
          <strong className="font-semibold text-ink [overflow-wrap:anywhere]">{email}</strong>. You
          don&apos;t need a password or a card.
        </p>
        {sent.error && <Problem>{sent.error}</Problem>}
        <Button type="submit" size="lg" disabled={sending} className="w-full sm:w-auto">
          {sending ? "Sending…" : "Email me a code"}
        </Button>
      </form>
    );
  }

  return (
    <div className="mt-8 max-w-[560px]">
      <p role="status" className="mb-6 text-base leading-relaxed text-ink">
        We sent a 6-digit code to <strong className="[overflow-wrap:anywhere]">{email}</strong>. It can
        take a minute, and it&apos;s worth checking spam.
      </p>
      <form action={join} className="space-y-5">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="first_name" value={sent.first ?? ""} />
        <input type="hidden" name="last_name" value={sent.last ?? ""} />
        <label className="block text-sm font-semibold text-ink">
          Code from the email
          <input
            type="text"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            maxLength={10}
            className={`${FIELD} tabular text-xl font-bold tracking-[0.3em]`}
          />
        </label>
        {joined.error && <Problem>{joined.error}</Problem>}
        <Button type="submit" size="lg" disabled={joining} className="w-full sm:w-auto">
          {joining ? "Joining…" : `Join ${teamName}`}
        </Button>
      </form>
      <form action={send} className="mt-5">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="first_name" value={sent.first ?? ""} />
        <input type="hidden" name="last_name" value={sent.last ?? ""} />
        <button
          type="submit"
          disabled={sending}
          className="text-sm font-semibold text-heritage-deep underline underline-offset-4 hover:text-ink disabled:opacity-60"
        >
          {sending ? "Sending…" : "Send a new code"}
        </button>
      </form>
    </div>
  );
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="border-l-4 border-danger bg-danger-bg p-4 text-sm text-danger">
      {children}
    </p>
  );
}
