/**
 * What we show instead of a score when a score wouldn't be fair: nothing to
 * go on, a thin resume, or a weak result from someone who hasn't taken the
 * assessment. It never hints at which, because all three mean the same
 * thing: we don't know enough to judge.
 *
 * The office still gets what the resume does show, and what to ask about.
 */

import Link from "next/link";
import { Check } from "lucide-react";
import { FitWordmark } from "@/components/practice-fit/brand/fit-wordmark";
import type { FitDimension, FitResult } from "@/lib/practice-fit/types";

const GOOD_SIGN = 70;

export function NotScored({ fit, audience }: { fit: FitResult; audience: "candidate" | "employer" }) {
  const dims = Object.values(fit.dimensions) as FitDimension[];
  const shows = dims.filter((d) => d.scored && d.raw >= GOOD_SIGN);
  const ask = dims.filter((d) => d.not_on_resume);
  const fromResume = fit.basis === "resume";

  return (
    <section className="border border-[var(--rule-strong)] bg-card px-4 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <FitWordmark product={fit.product} surface="inherit" className="text-sm text-ink" />
        <span className="text-sm font-semibold text-ink">Not scored yet</span>
      </div>
      {audience === "candidate" ? (
        <p className="mt-2 max-w-[640px] text-sm leading-relaxed text-slate-body">
          We won&apos;t guess how well you fit from {fromResume ? "a resume" : "part of a profile"}.{" "}
          <Link
            href="/candidate/assessment"
            className="font-semibold text-heritage-deep underline underline-offset-4 hover:text-ink"
          >
            Take the PracticeFit assessment
          </Link>{" "}
          (about 5 minutes) to see how this role matches the way you like to work.
        </p>
      ) : (
        <p className="mt-2 max-w-[640px] text-sm leading-relaxed text-slate-body">
          {fromResume
            ? "A resume only tells part of the story, and this one doesn't give us enough for a fair score."
            : "They haven't taken the PracticeFit assessment, so we don't have enough for a fair score."}{" "}
          This isn&apos;t a mark against them. Their application stands on its own.
        </p>
      )}
      {audience === "employer" && (shows.length > 0 || ask.length > 0) && (
        <div className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {shows.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-ink">
                {fromResume ? "What their resume shows" : "What we know"}
              </h4>
              <ul className="mt-1.5 space-y-1.5">
                {shows.map((d) => (
                  <li key={d.label} className="flex gap-2 text-sm leading-snug text-slate-body">
                    <Check aria-hidden className="mt-0.5 size-3.5 shrink-0 text-heritage" />
                    {d.detail_employer}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {ask.length > 0 && <WorthAsking dims={ask} />}
        </div>
      )}
    </section>
  );
}

/** Things the job needs that the resume doesn't mention. Questions, not faults. */
export function WorthAsking({ dims }: { dims: FitDimension[] }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-ink">Worth asking about</h4>
      <ul className="mt-1.5 space-y-1.5">
        {dims.map((d) => (
          <li key={d.label} className="text-sm leading-snug text-slate-body">
            {d.detail_employer}
          </li>
        ))}
      </ul>
    </div>
  );
}
