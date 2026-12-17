"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { verifySignInCandidate, type CandidateSignInState } from "../sign-in/actions";
import { sendClaimCode, type ClaimState } from "./actions";

const FIELD =
  "mt-2 w-full border border-[var(--rule-strong)] bg-card px-4 py-3.5 text-base text-ink outline-none transition-colors focus:border-heritage focus:ring-1 focus:ring-heritage";

export function ClaimForm({ email, next }: { email: string; next: string }) {
  const [sent, send, sending] = useActionState<ClaimState, FormData>(sendClaimCode, { ok: false });
  const [verified, verify, verifying] = useActionState<CandidateSignInState, FormData>(
    verifySignInCandidate,
    { ok: false, step: "verify" }
  );
  const address = sent.email ?? email;

  if (!sent.ok) {
    return (
      <form action={send} className="space-y-5">
        <label className="block text-sm font-semibold text-ink">
          Email you applied with
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            defaultValue={address}
            className={FIELD}
          />
        </label>
        {sent.error && <Problem>{sent.error}</Problem>}
        <Button type="submit" size="lg" disabled={sending} className="w-full sm:w-auto">
          {sending ? "Sending…" : "Email me a code"}
        </Button>
      </form>
    );
  }

  return (
    <div>
      <p role="status" className="mb-6 text-base leading-relaxed text-ink">
        If <strong className="[overflow-wrap:anywhere]">{address}</strong>{" "}has an application with us, a 6-digit code is on its way.
        It can take a minute, and it&apos;s worth checking spam.
      </p>
      <form action={verify} className="space-y-5">
        <input type="hidden" name="email" value={address} />
        <input type="hidden" name="next" value={next} />
        <label className="block text-sm font-semibold text-ink">
          Code from the email
          <input
            type="text"
            name="token"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            maxLength={10}
            className={`${FIELD} tabular text-xl font-bold tracking-[0.3em]`}
          />
        </label>
        {verified.error && <Problem>{verified.error}</Problem>}
        <Button type="submit" size="lg" disabled={verifying} className="w-full sm:w-auto">
          {verifying ? "Checking…" : "Open my application"}
        </Button>
      </form>
      <form action={send} className="mt-5">
        <input type="hidden" name="email" value={address} />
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
