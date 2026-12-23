"use client";

/** For people already rejected: whether they've heard, and settling it. */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setRejectionChoice } from "@/app/employer/(app)/applications/rejection-actions";
import { useToast } from "@/components/app/toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { RejectionChoice, TellInfo } from "@/lib/candidate-updates/rules";
import { EMPTY_TELL, readTellDraft, RejectTellFields, type TellDraft } from "./reject-tell-fields";

const quietButton =
  "inline-flex min-h-11 items-center justify-center border border-[var(--rule-strong)] bg-card px-3 text-xs font-semibold text-ink hover:bg-cream focus:outline-none focus-visible:ring-2 focus-visible:ring-heritage focus-visible:ring-offset-2 disabled:opacity-50 sm:min-h-8";

export function TellRejectedButton({
  applicationIds,
  label,
  who,
}: {
  applicationIds: string[];
  label: string;
  /** "Dana Ruiz", or "4 people". */
  who: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={quietButton} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <TellDialog applicationIds={applicationIds} who={who} onClose={() => setOpen(false)} />}
    </>
  );
}

function TellDialog({ applicationIds, who, onClose }: { applicationIds: string[]; who: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<TellDraft>(EMPTY_TELL);
  const [error, setError] = useState<string | null>(null);
  const { tell } = readTellDraft(draft);
  const label =
    draft.choice === "self" ? "Mark as told" : draft.when === "later" ? "Schedule email" : "Send email";

  function save() {
    if (!tell) return;
    setError(null);
    start(async () => {
      const result = await setRejectionChoice(applicationIds, tell).catch(() => ({
        ok: false as const,
        error: "That didn’t save. Check your connection and try again.",
      }));
      if (!result.ok) return setError(result.error);
      toast({ kind: "commit", title: tellToast(tell) });
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && !pending && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Let {applicationIds.length > 1 ? "them" : "this person"} know</DialogTitle>
          <DialogDescription>{who}</DialogDescription>
        </DialogHeader>
        <RejectTellFields applicationIds={applicationIds} value={draft} onChange={setDraft} offerLater={false} />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
        <DialogFooter>
          <button type="button" className={quietButton} onClick={onClose} disabled={pending}>
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!tell || pending}
            className="inline-flex min-h-11 items-center justify-center bg-heritage px-4 text-xs font-semibold text-primary-foreground hover:bg-heritage-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-heritage focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-8"
          >
            {pending ? "Saving…" : label}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function tellToast(tell: RejectionChoice): string {
  if (tell.choice === "self") return "Marked as told. We didn’t email them.";
  if (tell.choice === "later") return "Nothing was sent. The card says “Not told yet”.";
  return tell.sendAt ? `Email scheduled for ${shortTime(tell.sendAt)}` : "The email is on its way";
}

export function shortTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** One short line for a card or row. Null when there is nothing to do. */
export function tellNote(info: TellInfo | undefined): string | null {
  if (!info || info.state === "told") return null;
  if (info.state === "not_told") return "Not told yet";
  if (info.state === "sending") return "Email on its way";
  return info.at ? `Email goes out ${shortTime(info.at)}` : "Email scheduled";
}

/** The small note on a rejected person's card or row. */
export function TellNote({ kind, info }: { kind: string; info: TellInfo | undefined }) {
  const note = kind === "rejected" ? tellNote(info) : null;
  if (!note) return null;
  return (
    <span
      suppressHydrationWarning
      className={`text-xs font-semibold ${info?.state === "not_told" ? "text-warning" : "text-slate-body"}`}
    >
      {note}
    </span>
  );
}

/** The line under the stage buttons on a rejected person's page. */
export function RejectionStatus({
  applicationId,
  name,
  info,
  canReject,
}: {
  applicationId: string;
  name: string;
  info: TellInfo;
  canReject: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const day = info.at ? new Date(info.at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : null;
  const told =
    info.how === "self" ? "Your team told them"
    : info.how === "filled" ? "They were told the job was filled"
    : "They were emailed";
  const text =
    info.state === "told" ? `${told}${day ? ` on ${day}` : ""}.`
    : info.state === "not_told" ? "Not told yet. They see no change on their side."
    : `${tellNote(info)}.`;

  function cancel() {
    setError(null);
    start(async () => {
      const r = await setRejectionChoice([applicationId], { choice: "later" }).catch(() => ({
        ok: false as const,
        error: "That didn’t save. Check your connection and try again.",
      }));
      if (!r.ok) return setError(r.error);
      toast({ kind: "commit", title: "Email canceled. Nothing was sent." });
      router.refresh();
    });
  }

  return (
    <div className="mt-3 border border-[var(--rule)] bg-cream/40 px-3 py-2.5">
      <p className="text-xs text-slate-body leading-relaxed" suppressHydrationWarning>{text}</p>
      {canReject && info.state === "not_told" && (
        <div className="mt-2">
          <TellRejectedButton applicationIds={[applicationId]} label="Let them know" who={name} />
        </div>
      )}
      {canReject && info.state === "scheduled" && (
        <button type="button" className={`${quietButton} mt-2`} onClick={cancel} disabled={pending}>
          {pending ? "Canceling…" : "Cancel this email"}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}
