"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  logTouch,
  markInternalDevice,
  resendInvite,
  saveGoal,
  type ActionResult,
} from "@/app/admin/(app)/actions";

const IDLE: ActionResult = { ok: false };

/** Rendered only on a founder's device that isn't marked yet. */
export function MarkDevice() {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void markInternalDevice();
  }, []);
  return null;
}

function Note({ state }: { state: ActionResult }) {
  if (!state.message) return null;
  return (
    <span role="status" className={`text-xs font-semibold ${state.ok ? "text-heritage-deep" : "text-danger"}`}>
      {state.message}
    </span>
  );
}

export function ResendInvite({ dsoId, email }: { dsoId: string; email: string }) {
  const [state, action, pending] = useActionState(resendInvite, IDLE);
  if (state.ok) return <Note state={{ ok: true, message: `Sent to ${email}` }} />;
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="dso_id" value={dsoId} />
      <input type="hidden" name="email" value={email} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Sending…" : `Re-invite ${email.split("@")[0]}`}
      </Button>
      <Note state={state} />
    </form>
  );
}

export function LogTouch({ accountId, contactId, kind }: { accountId: string; contactId: string | null; kind: "linkedin" | "email" }) {
  const [state, action, pending] = useActionState(logTouch, IDLE);
  if (state.ok) return <Note state={state} />;
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-3">
      <input type="hidden" name="account_id" value={accountId} />
      <input type="hidden" name="contact_id" value={contactId ?? ""} />
      <input type="hidden" name="kind" value={kind} />
      <Note state={state} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Saving…" : "Sent it"}
      </Button>
    </form>
  );
}

export function GoalEditor({ target, dueOn }: { target: number; dueOn: string | null }) {
  const [state, action, pending] = useActionState(saveGoal, IDLE);
  const field =
    "mt-1 block border border-[var(--rule-strong)] bg-card px-3 py-2 text-sm text-ink outline-none focus:border-heritage";
  return (
    <details className="group text-sm">
      <summary className="cursor-pointer list-none text-xs font-semibold text-heritage-deep underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden">
        Change goal
      </summary>
      <form action={action} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-meta">
          Paying groups
          <input name="target" type="number" min={1} max={10000} required defaultValue={target} className={`${field} w-24`} />
        </label>
        <label className="text-xs text-slate-meta">
          By
          <input name="due_on" type="date" required defaultValue={dueOn ?? ""} className={field} />
        </label>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Note state={state} />
      </form>
    </details>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 2000);
      }}
    >
      {state === "done" ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-live="polite">
        {state === "done" ? "Copied" : state === "failed" ? "Couldn't copy" : label}
      </span>
    </Button>
  );
}
