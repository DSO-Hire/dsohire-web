"use client";

/**
 * "How will they hear?" The office's choice each time it rejects someone.
 * Nothing is picked for them, and the email is shown in full and editable
 * before it can go anywhere. Used in the reject box and for people left on
 * "Not told yet".
 */

import { useEffect, useRef, useState } from "react";
import { getRejectPreview, type RejectPreview } from "@/app/employer/(app)/applications/rejection-actions";
import {
  REJECTION_MAX_DAYS,
  REJECTION_MESSAGE_MAX,
  rejectionChoiceProblem,
  type RejectionChoice,
} from "@/lib/candidate-updates/rules";

export interface TellDraft {
  choice: RejectionChoice["choice"] | null;
  message: string;
  when: "now" | "later";
  /** datetime-local value, in the viewer's own time zone. */
  at: string;
}

export const EMPTY_TELL: TellDraft = { choice: null, message: "", when: "now", at: "" };

/** The choice a draft stands for, or the reason it isn't ready yet. */
export function readTellDraft(d: TellDraft): { tell: RejectionChoice; problem: null } | { tell: null; problem: string } {
  let tell: RejectionChoice | null = null;
  if (d.choice === "email") {
    const at = d.when === "later" ? new Date(d.at) : null;
    tell = {
      choice: "email",
      message: d.message,
      sendAt: at ? (Number.isNaN(at.getTime()) ? "" : at.toISOString()) : null,
    };
  } else if (d.choice) {
    tell = { choice: d.choice };
  }
  const problem = rejectionChoiceProblem(tell);
  return tell && !problem ? { tell, problem: null } : { tell: null, problem: problem ?? "" };
}

function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** For the subject of a group email, which isn't editable here. */
function plainBlanks(text: string): string {
  return text
    .replace(/\{\{\s*candidate\.\w+\s*\}\}/g, "(their name)")
    .replace(/\{\{\s*job\.title\s*\}\}/g, "(their job)")
    .replace(/\{\{\s*dso\.name\s*\}\}/g, "(the practice)");
}

/** Tomorrow at 9 in the morning, their time. */
function defaultTime(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return toLocalInput(d);
}

export function RejectTellFields({
  applicationIds,
  value,
  onChange,
  offerLater = true,
}: {
  applicationIds: string[];
  value: TellDraft;
  onChange: (next: TellDraft) => void;
  offerLater?: boolean;
}) {
  const many = applicationIds.length > 1;
  const [preview, setPreview] = useState<RejectPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [limits] = useState(() => ({
    min: toLocalInput(new Date()),
    max: toLocalInput(new Date(Date.now() + REJECTION_MAX_DAYS * 86_400_000)),
  }));
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });

  const key = applicationIds.join(",");
  useEffect(() => {
    let live = true;
    getRejectPreview(key.split(","))
      .then((r) => {
        if (!live) return;
        if (!r.ok) return setLoadError(r.error);
        setPreview(r.preview);
        const { value: v, onChange: change } = latest.current;
        if (!v.message) change({ ...v, message: r.preview.message });
      })
      .catch(() => live && setLoadError("We couldn’t load the email. Close this and try again."));
    return () => {
      live = false;
    };
  }, [key]);

  const options: Array<{ id: RejectionChoice["choice"]; label: string; note: string }> = [
    {
      id: "email",
      label: "Send an email",
      note: many ? "Read it first, change anything you like." : "You see it first and can change anything.",
    },
    {
      id: "self",
      label: many ? "We’ll tell them ourselves" : "I’ll tell them myself",
      note: "We send nothing. Their application page will say “Not selected”.",
    },
    ...(offerLater
      ? [{
          id: "later" as const,
          label: "Decide later",
          note: "We send nothing, and they see no change. Your team sees “Not told yet” on the card.",
        }]
      : []),
  ];
  const problem = value.choice === "email" && touched ? readTellDraft(value).problem : null;

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-semibold text-ink">
        {many ? `How will these ${applicationIds.length} people hear?` : "How will they hear?"}
      </legend>
      {preview && preview.toldFilled > 0 && (
        <p className="border border-[var(--rule)] bg-cream/60 px-3 py-2 text-xs text-slate-body leading-relaxed">
          {many
            ? `${preview.toldFilled} of them ${preview.toldFilled === 1 ? "was" : "were"} already told this job was filled.`
            : "They were already told this job was filled, so an email here would be a second one."}
        </p>
      )}
      <div className="border border-[var(--rule-strong)] divide-y divide-[var(--rule)]">
        {options.map((o) => (
          <div key={o.id} className={value.choice === o.id ? "bg-cream/60" : "bg-card"}>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2.5">
              <input
                type="radio"
                name="reject-tell"
                checked={value.choice === o.id}
                onChange={() => onChange({ ...value, choice: o.id })}
                className="mt-1 accent-heritage"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{o.label}</span>
                <span className="block text-xs text-slate-meta leading-relaxed">{o.note}</span>
              </span>
            </label>
            {o.id === "email" && value.choice === "email" && (
              <div className="grid gap-3 px-3 pb-3">
                {loadError ? (
                  <p role="alert" className="text-xs text-danger">{loadError}</p>
                ) : !preview ? (
                  <p className="text-xs text-slate-meta">Loading the email…</p>
                ) : (
                  <>
                    <div className="border border-[var(--rule)] bg-card">
                      <p className="border-b border-[var(--rule)] px-3 py-2 text-xs text-slate-body">
                        <span className="text-slate-meta">Subject: </span>
                        {plainBlanks(preview.subject)}
                      </p>
                      <p className="px-3 pt-3 text-sm font-semibold text-ink">
                        {preview.greeting ?? "Thank you, (their first name)"}
                      </p>
                      <textarea
                        aria-label="Email message"
                        aria-invalid={problem ? true : undefined}
                        aria-describedby="reject-tell-help"
                        value={value.message}
                        onChange={(e) => {
                          setTouched(true);
                          onChange({ ...value, message: e.target.value.slice(0, REJECTION_MESSAGE_MAX) });
                        }}
                        rows={7}
                        className="block w-full resize-y bg-card px-3 py-2 text-sm text-ink leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-heritage focus-visible:ring-inset"
                      />
                    </div>
                    <p id="reject-tell-help" className="text-xs text-slate-meta leading-relaxed">
                      The job, the practice name they applied to and a link to open jobs go below your words.
                      The reason and note your team records are never included.
                      {value.message.includes("{{") && " Anything in {{ }} is filled in for each person."}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                      {(["now", "later"] as const).map((w) => (
                        <label key={w} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink sm:min-h-8">
                          <input
                            type="radio"
                            name="reject-when"
                            checked={value.when === w}
                            onChange={() => onChange({ ...value, when: w, at: w === "later" ? value.at || defaultTime() : value.at })}
                            className="accent-heritage"
                          />
                          {w === "now" ? "Send it now" : "Pick a time"}
                        </label>
                      ))}
                      {value.when === "later" && (
                        <input
                          type="datetime-local"
                          aria-label="When to send it, in your time zone"
                          value={value.at}
                          min={limits.min}
                          max={limits.max}
                          onChange={(e) => {
                            setTouched(true);
                            onChange({ ...value, at: e.target.value });
                          }}
                          className="min-h-11 border border-[var(--rule-strong)] bg-card px-2 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-heritage sm:min-h-8"
                        />
                      )}
                    </div>
                    {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </fieldset>
  );
}

/** What the main button does, in its own words. */
export function rejectButtonLabel(d: TellDraft, count: number): string {
  if (d.choice !== "email") return count > 1 ? `Reject ${count} people` : "Reject";
  if (d.when === "later") return "Reject and schedule email";
  return count > 1 ? `Reject and email ${count} people` : "Reject and send email";
}
