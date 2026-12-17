"use client";

/**
 * Shown on both application forms before anything is sent. The marker field
 * travels with it, so an application is only ever scored from its resume if
 * the applicant had this in front of them (see readResumeFitChoice).
 */

export function ResumeNotice({
  checked,
  onChange,
}: {
  /** Controlled by the wizard; the guest form leaves these off. */
  checked?: boolean;
  onChange?: (optOut: boolean) => void;
}) {
  return (
    <div className="border border-[var(--rule-strong)] bg-card p-4 text-sm leading-relaxed text-slate-body">
      <input type="hidden" name="resume_fit_notice" value="1" />
      <p>
        If you attach a resume, our software uses AI to read it, so the office can see a summary and how it
        lines up with this job. It never turns anyone down. If a resume doesn&apos;t say enough, we
        don&apos;t score it.
      </p>
      <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-ink">
        <input
          type="checkbox"
          name="resume_fit_opt_out"
          value="1"
          {...(onChange ? { checked: checked ?? false, onChange: (e) => onChange(e.target.checked) } : {})}
          className="mt-1 size-4 shrink-0 accent-[var(--heritage)]"
        />
        Don&apos;t score how my resume lines up with this job
      </label>
    </div>
  );
}
