"use client";

/**
 * Guest apply form (E2.1 / Phase 5F, shipped 2026-05-11).
 *
 * Single-page form: email + name + phone + resume + cover letter +
 * screening Qs. Submits via submitGuestApplication server action.
 * Success state replaces the form with a "check your inbox to claim
 * your account" panel.
 */

import { ResumeNotice } from "@/components/practice-fit/resume-notice";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, CheckCircle2, Mail } from "lucide-react";
import {
  submitGuestApplication,
  type GuestApplyState,
} from "./actions";
import type {
  ScreeningQuestion,
  ScreeningQuestionOption,
  JobVerificationRequirement,
} from "../types";
import { getVerificationType } from "@/lib/verifications/types";
import { Eyebrow } from "@/components/brand/eyebrow";
import { prepareResume, SUBMIT_FAILED } from "@/lib/resume/prepare-resume";
import { withSourceParam } from "@/lib/analytics/source-param";

const initial: GuestApplyState = { ok: false };

interface GuestApplyFormProps {
  jobId: string;
  questions: ScreeningQuestion[];
  /**
   * 5G.e Tier 2 — verification requirements this job carries. Guests have
   * no profile credentials, so for v1 we render these as a stated FYI list
   * only; credential-linking + persistence happen after account creation.
   */
  verificationRequirements: JobVerificationRequirement[];
  /** Phase 5C — attribution channel from ?source= on the guest apply URL. */
  sourceTag?: string | null;
}

export function GuestApplyForm({
  jobId,
  questions,
  verificationRequirements,
  sourceTag,
}: GuestApplyFormProps) {
  // `action` only covers a tap before the page has finished loading. After
  // that, handleSubmit takes over: React empties a form once its action
  // returns, and an error must never cost someone what they typed.
  const [fallbackState, fallbackAction] = useActionState(
    submitGuestApplication,
    initial
  );
  const [result, setResult] = useState<GuestApplyState | null>(null);
  const [submitting, startSubmit] = useTransition();
  const state = result ?? fallbackState;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    const formData = new FormData(e.currentTarget);
    startSubmit(async () => {
      try {
        const problem = await prepareResume(formData, { jobId, guest: true });
        setResult(
          problem
            ? { ok: false, error: problem }
            : await submitGuestApplication(initial, formData)
        );
      } catch {
        setResult({ ok: false, error: SUBMIT_FAILED });
      }
    });
  };

  // The confirmation replaces a long form, so a phone that was at the Submit
  // button ends up in the footer. Bring the panel into view and focus it so
  // screen readers announce it too.
  const confirmationRef = useRef<HTMLElement>(null);
  const submitted = Boolean(state.ok && state.email);
  useEffect(() => {
    if (!submitted) return;
    const panel = confirmationRef.current;
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "start" });
  }, [submitted]);

  if (state.ok && state.email) {
    return (
      <section
        ref={confirmationRef}
        tabIndex={-1}
        className="scroll-mt-32 border-l-4 border-heritage bg-cream p-8 max-w-[640px] focus:outline-none"
      >
        <CheckCircle2
          className="h-8 w-8 text-heritage-deep mb-4"
          aria-hidden
        />
        <h2 className="text-2xl font-extrabold tracking-[-0.5px] text-ink mb-3">
          Application submitted
        </h2>
        <p className="text-sm text-ink leading-relaxed mb-4">
          We&apos;ve sent a confirmation to{" "}
          <strong>{state.email}</strong>. We&apos;ll email you there when the
          office sends you a message, an interview invite or an offer, so keep
          an eye on your inbox and spam folder.
        </p>
        <p className="text-xs text-slate-body leading-relaxed">
          <Mail className="inline h-4 w-4 mr-1 -mt-0.5 text-heritage-deep" />
          Want to check in before then? Use the button in that email. There&apos;s
          no password: we send you a code.
        </p>
      </section>
    );
  }

  return (
    <form action={fallbackAction} onSubmit={handleSubmit} className="space-y-8">
      <input type="hidden" name="job_id" value={jobId} />
      {sourceTag && <input type="hidden" name="source" value={sourceTag} />}
      <div className="hidden" aria-hidden>
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      {/* Identity */}
      <fieldset className="space-y-5">
        <Eyebrow as="legend" className="mb-4">About you</Eyebrow>

        <div>
          <Eyebrow
            as="label"
            htmlFor="guest-first-name"
            className="block text-slate-body mb-2"
          >
            First name <span className="text-heritage">*</span>
          </Eyebrow>
          <input
            id="guest-first-name"
            type="text"
            name="first_name"
            required
            autoComplete="given-name"
            placeholder="Jordan"
            className="w-full px-4 py-3.5 bg-cream border border-[var(--rule-strong)] text-ink text-sm placeholder:text-slate-meta focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
          />
        </div>

        <div>
          <Eyebrow
            as="label"
            htmlFor="guest-last-name"
            className="block text-slate-body mb-2"
          >
            Last name <span className="text-heritage">*</span>
          </Eyebrow>
          <input
            id="guest-last-name"
            type="text"
            name="last_name"
            required
            autoComplete="family-name"
            placeholder="Bailey"
            className="w-full px-4 py-3.5 bg-cream border border-[var(--rule-strong)] text-ink text-sm placeholder:text-slate-meta focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
          />
        </div>

        <div>
          <Eyebrow
            as="label"
            htmlFor="guest-email"
            className="block text-slate-body mb-2"
          >
            Email <span className="text-heritage">*</span>
          </Eyebrow>
          <input
            id="guest-email"
            type="email"
            name="email"
            required
            autoComplete="email"
            placeholder="you@email.com"
            className="w-full px-4 py-3.5 bg-cream border border-[var(--rule-strong)] text-ink text-sm placeholder:text-slate-meta focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
          />
          <p className="mt-1.5 text-xs text-slate-meta">
            We&apos;ll send your confirmation and any updates here.
          </p>
        </div>

        <div>
          <Eyebrow
            as="label"
            htmlFor="guest-phone"
            className="block text-slate-body mb-2"
          >
            Phone <span className="text-slate-meta font-medium normal-case tracking-normal text-2xs">(optional)</span>
          </Eyebrow>
          <input
            id="guest-phone"
            type="tel"
            name="phone"
            autoComplete="tel"
            placeholder="(555) 123-4567"
            className="w-full px-4 py-3.5 bg-cream border border-[var(--rule-strong)] text-ink text-sm placeholder:text-slate-meta focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
          />
        </div>
      </fieldset>

      {/* Resume */}
      <fieldset className="space-y-3">
        <Eyebrow as="legend" className="mb-3">Resume</Eyebrow>
        <Eyebrow
          as="label"
          htmlFor="guest-resume"
          className="block text-slate-body mb-2"
        >
          Resume <span className="text-slate-meta font-medium normal-case tracking-normal text-2xs">(optional, PDF or Word, up to 10&nbsp;MB)</span>
        </Eyebrow>
        <input
          id="guest-resume"
          type="file"
          name="resume"
          accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="block w-full text-sm text-ink file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-xs file:font-semibold file:text-primary-foreground hover:file:bg-primary/90"
        />
        <ResumeNotice />
      </fieldset>

      {/* Cover letter */}
      <fieldset className="space-y-3">
        <Eyebrow as="legend" className="mb-3">Cover letter <span className="text-slate-meta font-medium normal-case tracking-normal text-2xs">(optional)</span></Eyebrow>
        <textarea
          name="cover_letter"
          rows={5}
          placeholder="A short note to the hiring team — what brings you to this role, what excites you about the practice."
          className="w-full px-4 py-3 bg-cream border border-[var(--rule-strong)] text-ink text-sm placeholder:text-slate-meta focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors leading-relaxed resize-y"
        />
      </fieldset>

      {/* Screening questions */}
      {questions.length > 0 && (
        <fieldset className="space-y-5 pt-2 border-t border-[var(--rule)]">
          <Eyebrow as="legend" className="mt-4 mb-3">Screening questions</Eyebrow>
          {questions.map((q) => (
            <ScreeningField key={q.id} question={q} />
          ))}
        </fieldset>
      )}

      {/* Verification requirements — FYI only for guests (5G.e Tier 2).
          Guests have no profile credentials, so v1 just states what the
          role expects. There is nowhere to confirm them after applying, so
          don't promise it, and no asterisk: it would read as a field to
          fill in. No fields submitted, nothing persisted here. */}
      {verificationRequirements.length > 0 && (
        <fieldset className="space-y-3 pt-2 border-t border-[var(--rule)]">
          <Eyebrow as="legend" className="mt-4 mb-3">What this role requires</Eyebrow>
          <p className="text-xs text-slate-body leading-relaxed">
            For your information: there&apos;s nothing to fill in here, and
            you don&apos;t need an account to apply. The hiring team may ask
            you about these later.
          </p>
          <ul className="space-y-2">
            {verificationRequirements.map((req) => {
              const vt = getVerificationType(req.verification_type);
              return (
                <li
                  key={req.verification_type}
                  className="flex items-start gap-2.5 text-sm text-ink"
                >
                  <span
                    className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-heritage"
                    aria-hidden
                  />
                  <span>
                    <span className="font-semibold">
                      {vt?.label ?? req.verification_type}
                    </span>
                    {vt?.candidateHint && (
                      <span className="block text-xs text-slate-body leading-relaxed">
                        {vt.candidateHint}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}

      {state.error && !submitting && (
        <div role="alert" className="bg-danger-bg border-l-4 border-danger p-4">
          <p className="text-sm text-danger">{state.error}</p>
          {state.hasAccount && (
            <Link
              href={`/candidate/sign-in?next=${encodeURIComponent(withSourceParam(`/jobs/${jobId}/apply`, sourceTag))}`}
              className="mt-2 inline-block text-sm font-semibold text-ink underline underline-offset-2 hover:text-heritage-deep"
            >
              Sign in to apply
            </Link>
          )}
        </div>
      )}

      <div className="pt-4 border-t border-[var(--rule)]">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2.5 px-9 py-4 bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {submitting ? "Submitting…" : "Submit application"}
          {!submitting && <ArrowRight className="h-4 w-4" />}
        </button>
        <p className="mt-3 text-xs text-slate-meta leading-relaxed max-w-[480px]">
          By submitting, you agree to our{" "}
          <Link href="/legal/candidate-terms/" className="underline">
            Candidate Terms
          </Link>{" "}
          and{" "}
          <Link href="/legal/privacy/" className="underline">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </form>
  );
}

function ScreeningField({ question }: { question: ScreeningQuestion }) {
  const name = `q__${question.id}`;
  const labelId = `${name}-label`;
  const options: ScreeningQuestionOption[] = question.options ?? [];

  return (
    <div>
      <label
        id={labelId}
        htmlFor={name}
        className="block text-xs font-bold text-ink mb-1.5"
      >
        {question.prompt}
        {question.required ? (
          <span className="text-heritage ml-1">*</span>
        ) : (
          <span className="ml-1 text-2xs font-medium text-slate-meta">(optional)</span>
        )}
      </label>
      {question.helper_text && (
        <p className="text-xs text-slate-meta mb-2 leading-relaxed">
          {question.helper_text}
        </p>
      )}

      {question.kind === "short_text" && (
        <input
          id={name}
          type="text"
          name={name}
          required={question.required}
          className="w-full px-3 py-2.5 bg-cream border border-[var(--rule-strong)] text-ink text-sm focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
        />
      )}
      {question.kind === "long_text" && (
        <textarea
          id={name}
          name={name}
          rows={3}
          required={question.required}
          className="w-full px-3 py-2.5 bg-cream border border-[var(--rule-strong)] text-ink text-sm focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors leading-relaxed resize-y"
        />
      )}
      {question.kind === "yes_no" && (
        <div className="flex gap-3" role="radiogroup" aria-labelledby={labelId}>
          {["yes", "no"].map((v) => (
            <label
              key={v}
              className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink"
            >
              <input
                type="radio"
                name={name}
                value={v}
                required={question.required}
                className="h-4 w-4"
              />
              {v === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </div>
      )}
      {question.kind === "single_select" && (
        <select
          id={name}
          name={name}
          required={question.required}
          defaultValue=""
          className="w-full px-3 py-2.5 bg-cream border border-[var(--rule-strong)] text-ink text-sm focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
        >
          <option value="" disabled>
            Select one…
          </option>
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
      {question.kind === "multi_select" && (
        <div className="space-y-1.5">
          {options.map((opt) => (
            <label
              key={opt.id}
              className="flex items-center gap-2 cursor-pointer text-sm text-ink"
            >
              <input type="checkbox" name={name} value={opt.id} className="h-4 w-4" />
              {opt.label}
            </label>
          ))}
        </div>
      )}
      {question.kind === "number" && (
        <input
          id={name}
          type="number"
          name={name}
          required={question.required}
          step="1"
          className="w-44 px-3 py-2.5 bg-cream border border-[var(--rule-strong)] text-ink text-sm focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
        />
      )}
    </div>
  );
}
