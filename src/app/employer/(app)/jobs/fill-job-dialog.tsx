"use client";

/**
 * The confirm step before a job is marked filled. Telling the other
 * applicants is on by default and asked every time: the body unmounts on
 * close, so an opt-out is never remembered. Cancel changes nothing.
 */

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { useToast } from "@/components/app/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { FILL_MESSAGE_MAX, FILL_SOURCES, noticeOnByDefault } from "@/lib/jobs/fill-notice";
import { cn } from "@/lib/utils";
import { fillJob, getFillPreview, type FillPreview } from "./fill-actions";

interface FillJobDialogProps {
  jobId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFilled?: () => void;
}

const TEXTAREA =
  "block w-full resize-y border border-[var(--rule-strong)] bg-card px-3 py-2.5 text-sm leading-relaxed text-ink outline-none transition-colors duration-150 focus:border-heritage focus:ring-1 focus:ring-heritage";
const TEXT_BUTTON =
  "inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-heritage-deep underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring";

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export function FillJobDialog({ jobId, open, onOpenChange, onFilled }: FillJobDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        <FillJobBody
          jobId={jobId}
          onBusy={setBusy}
          onClose={() => onOpenChange(false)}
          onFilled={onFilled}
        />
      </DialogContent>
    </Dialog>
  );
}

function FillJobBody({
  jobId,
  onBusy,
  onClose,
  onFilled,
}: {
  jobId: string;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onFilled?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const fieldId = useId();
  const [preview, setPreview] = useState<FillPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [tell, setTell] = useState(true);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [included, setIncluded] = useState<ReadonlySet<string>>(new Set());
  /** Applicant id to their own wording. Absent = the shared message. */
  const [personal, setPersonal] = useState<Record<string, string>>({});
  const [source, setSource] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    getFillPreview(jobId)
      .then((result) => {
        if (!live) return;
        if (!result.ok) return setLoadError(result.error);
        setPreview(result.preview);
        setMessage(result.preview.defaultMessage);
        setIncluded(
          new Set(
            result.preview.people.filter((p) => noticeOnByDefault(p.kind)).map((p) => p.applicationId),
          ),
        );
      })
      .catch(() => {
        if (live) setLoadError("We couldn't load this job's applicants. Check your connection and try again.");
      });
    return () => {
      live = false;
    };
  }, [jobId, attempt]);

  const everyone = preview?.people ?? [];
  const count = tell ? included.size : 0;
  const leftOut = everyone.filter((p) => p.kind === "offer" && !included.has(p.applicationId));

  const toggle = (id: string) =>
    setIncluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const submit = () => {
    setError(null);
    onBusy(true);
    startTransition(async () => {
      try {
        const result = await fillJob({
          jobId,
          source,
          notices: tell
            ? [...included].map((id) => ({ applicationId: id, message: personal[id] ?? message }))
            : [],
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast(
          result.warning
            ? { kind: "error", title: "Job filled, message not sent", body: result.warning }
            : {
                title: "Job marked filled",
                body: result.notified
                  ? `${people(result.notified)} will hear from you shortly.`
                  : "No applicants were messaged.",
              },
        );
        onFilled?.();
        onClose();
        router.refresh();
      } catch {
        setError("We couldn't reach DSO Hire. Refresh to check the job before trying again.");
      } finally {
        onBusy(false);
      }
    });
  };

  return (
    <>
      <div className="border-b border-[var(--rule)] px-6 pt-6 pb-5 pr-12">
        <DialogTitle className="text-xl font-extrabold leading-tight tracking-tight text-ink">
          {preview ? `Mark ${preview.jobTitle} as filled?` : "Mark this job as filled?"}
        </DialogTitle>
        <DialogDescription className="mt-2 text-sm leading-relaxed text-slate-body">
          The listing comes down right away and new applications stop. You can reopen it later.
          {preview && preview.openings > 1
            ? ` This closes all ${preview.openings} openings on it.`
            : ""}
        </DialogDescription>
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
        {loadError ? (
          <div role="alert" className="space-y-3">
            <p className="text-sm text-danger">{loadError}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadError(null);
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Button>
          </div>
        ) : !preview ? (
          <div aria-busy="true" aria-label="Loading applicants" className="space-y-3">
            <div className="h-5 w-2/3 bg-ink/5" />
            <div className="h-20 bg-ink/5" />
            <div className="h-9 bg-ink/5" />
          </div>
        ) : (
          <>
            {everyone.length === 0 ? (
              <p className="text-sm leading-relaxed text-slate-body">
                No one else is waiting to hear about this job, so no messages will go out.
              </p>
            ) : (
              <section>
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={tell}
                    disabled={pending}
                    onChange={(e) => setTell(e.target.checked)}
                    className="mt-0.5 size-5 shrink-0 accent-heritage"
                  />
                  <span>
                    <span className="block text-sm font-bold text-ink">
                      Let the other applicants know
                    </span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-slate-body">
                      {tell
                        ? `${people(count)} will get an email and a message in their DSO Hire inbox.`
                        : "No one will be messaged. Applicants still see “Position filled” when they sign in."}
                    </span>
                  </span>
                </label>

                {tell && (
                  <div className="mt-4 sm:pl-8">
                    {editing ? (
                      <>
                        <label htmlFor={`${fieldId}-all`} className="mb-1.5 block text-xs font-semibold text-ink">
                          Message to everyone
                        </label>
                        <textarea
                          id={`${fieldId}-all`}
                          autoFocus
                          rows={4}
                          maxLength={FILL_MESSAGE_MAX}
                          value={message}
                          disabled={pending}
                          onChange={(e) => setMessage(e.target.value)}
                          className={TEXTAREA}
                        />
                      </>
                    ) : (
                      <p className="whitespace-pre-line bg-cream px-4 py-3 text-sm leading-relaxed text-ink">
                        {message}
                      </p>
                    )}

                    <div className="mt-1 flex flex-wrap gap-x-5">
                      {!editing ? (
                        <button type="button" className={TEXT_BUTTON} onClick={() => setEditing(true)}>
                          Edit message
                        </button>
                      ) : message !== preview.defaultMessage ? (
                        <button
                          type="button"
                          className={TEXT_BUTTON}
                          onClick={() => setMessage(preview.defaultMessage)}
                        >
                          Use the original wording
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-expanded={choosing}
                        className={TEXT_BUTTON}
                        onClick={() => setChoosing((v) => !v)}
                      >
                        Choose people or write to one
                        <ChevronDown
                          className={cn(
                            "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
                            choosing && "rotate-180",
                          )}
                        />
                      </button>
                    </div>

                    {leftOut.length > 0 && !choosing && (
                      <p className="mt-1 text-xs leading-relaxed text-slate-body">
                        {leftOut.length === 1
                          ? `${leftOut[0]!.name} has an offer, so we left them out.`
                          : `${leftOut.length} people have offers, so we left them out.`}
                      </p>
                    )}

                    {choosing && (
                      <ul className="mt-2 max-h-72 overflow-y-auto border border-[var(--rule)]">
                        {everyone.map((p) => {
                          const on = included.has(p.applicationId);
                          const own = personal[p.applicationId];
                          return (
                            <li
                              key={p.applicationId}
                              className="border-b border-[var(--rule)] px-3 py-1.5 last:border-b-0"
                            >
                              <div className="flex items-center gap-3">
                                <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3">
                                  <input
                                    type="checkbox"
                                    checked={on}
                                    disabled={pending}
                                    onChange={() => toggle(p.applicationId)}
                                    className="size-4 shrink-0 accent-heritage"
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-semibold text-ink">
                                      {p.name}
                                    </span>
                                    <span className="block truncate text-xs text-slate-body">
                                      {p.stage}
                                    </span>
                                  </span>
                                </label>
                                {on && (
                                  <button
                                    type="button"
                                    className={cn(TEXT_BUTTON, "shrink-0")}
                                    aria-label={
                                      own === undefined
                                        ? `Write a personal message to ${p.name}`
                                        : `Send ${p.name} the shared message instead`
                                    }
                                    onClick={() =>
                                      setPersonal((prev) => {
                                        const next = { ...prev };
                                        if (own === undefined) next[p.applicationId] = message;
                                        else delete next[p.applicationId];
                                        return next;
                                      })
                                    }
                                  >
                                    {own === undefined ? "Personalize" : "Use shared message"}
                                  </button>
                                )}
                              </div>
                              {on && own !== undefined && (
                                <textarea
                                  aria-label={`Message to ${p.name}`}
                                  autoFocus
                                  rows={3}
                                  maxLength={FILL_MESSAGE_MAX}
                                  value={own}
                                  disabled={pending}
                                  onChange={(e) =>
                                    setPersonal((prev) => ({
                                      ...prev,
                                      [p.applicationId]: e.target.value,
                                    }))
                                  }
                                  className={cn(TEXTAREA, "mb-2 mt-1")}
                                />
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </section>
            )}

            <fieldset disabled={pending}>
              <legend className="text-sm font-bold text-ink">
                Where did you find your hire?{" "}
                <span className="font-normal text-slate-body">Optional</span>
              </legend>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {FILL_SOURCES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    aria-pressed={source === s.value}
                    onClick={() => setSource((cur) => (cur === s.value ? null : s.value))}
                    className={cn(
                      "min-h-10 border px-3 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-ring",
                      source === s.value
                        ? "border-heritage bg-heritage/10 text-heritage-deep"
                        : "border-[var(--rule-strong)] bg-card text-ink hover:border-heritage",
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}
      </div>

      <div className="border-t border-[var(--rule)] px-6 py-4">
        {error && (
          <p role="alert" className="mb-3 text-sm leading-relaxed text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="heritage" disabled={pending || !preview} onClick={submit}>
            {pending
              ? "Marking filled…"
              : count > 0
                ? `Mark filled and tell ${people(count)}`
                : "Mark filled"}
          </Button>
        </div>
      </div>
    </>
  );
}
