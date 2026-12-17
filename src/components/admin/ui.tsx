/**
 * Building blocks for the founder admin. Server-safe, no hooks.
 *
 * The look: numbers and names do the talking on plain paper, separated by
 * hairlines. One green for "good or go", one red for "act now", nothing else.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function PageHead({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-3xl font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-4xl">
          {title}
        </h1>
        {children && (
          <p className="mt-2 max-w-[680px] text-sm leading-relaxed text-slate-body">{children}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export interface Figure {
  label: string;
  value: string;
  note?: string;
  /** Colours the note: green for up, muted otherwise. */
  good?: boolean;
  href?: string;
}

/** One ruled strip of numbers, not a wall of cards. */
export function Figures({ items }: { items: Figure[] }) {
  return (
    <dl className="grid grid-cols-2 border-l border-t border-[var(--rule-strong)] bg-card sm:grid-cols-3 xl:grid-cols-[repeat(var(--n),minmax(0,1fr))]" style={{ "--n": items.length } as React.CSSProperties}>
      {items.map((f) => {
        const body = (
          <>
            <dt className="text-xs text-slate-meta">{f.label}</dt>
            <dd className="mt-1.5 text-2xl font-extrabold leading-none tracking-[-0.03em] text-ink sm:text-3xl">
              {f.value}
            </dd>
            {f.note && (
              <dd className={cn("mt-2 text-xs", f.good ? "font-semibold text-heritage-deep" : "text-slate-meta")}>
                {f.note}
              </dd>
            )}
          </>
        );
        const cell =
          "relative border-b border-r border-[var(--rule-strong)] px-4 py-4 last:odd:col-span-2 sm:px-5 sm:last:odd:col-span-1";
        return f.href ? (
          <div key={f.label} className={cn(cell, "transition-colors hover:bg-ivory-deep/50")}>
            {body}
            <Link href={f.href} className="absolute inset-0" aria-label={`${f.label}: ${f.value}. Open.`} />
          </div>
        ) : (
          <div key={f.label} className={cell}>
            {body}
          </div>
        );
      })}
    </dl>
  );
}

export function Section({
  title,
  aside,
  children,
  className,
  id,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("min-w-0", className)}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-bold tracking-[-0.015em] text-ink">{title}</h2>
        {aside && <div className="shrink-0 text-xs text-slate-meta">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function List({ children }: { children: ReactNode }) {
  return (
    <ul className="divide-y divide-[var(--rule-strong)] border border-[var(--rule-strong)] bg-card">
      {children}
    </ul>
  );
}

export function Quiet({ children }: { children: ReactNode }) {
  return (
    <p className="border border-[var(--rule-strong)] bg-card px-5 py-6 text-sm leading-relaxed text-slate-body">
      {children}
    </p>
  );
}

export function LoadProblem({ what }: { what: string }) {
  return (
    <p role="alert" className="border-l-4 border-danger bg-danger-bg px-5 py-4 text-sm text-danger">
      Couldn&apos;t load {what}. Refresh to try again. This is a loading problem, not a zero.
    </p>
  );
}

type Tone = "good" | "bad" | "plain";
export function Tag({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap px-2 py-0.5 text-xs font-semibold",
        tone === "good" && "bg-heritage/12 text-heritage-deep",
        tone === "bad" && "bg-danger-bg text-danger",
        tone === "plain" && "bg-ivory-deep text-slate-body"
      )}
    >
      {children}
    </span>
  );
}

/** Daily bars. Zero days keep a hairline so the gap reads as "none", not "missing". */
export function Bars({
  data,
  label,
  className,
}: {
  data: number[];
  label: string;
  className?: string;
}) {
  const max = Math.max(1, ...data);
  return (
    <div role="img" aria-label={label} className={cn("flex h-8 items-end gap-[3px]", className)}>
      {data.map((n, i) => (
        <span
          key={i}
          className={cn("min-w-[3px] flex-1", n > 0 ? "bg-heritage" : "bg-[var(--rule-strong)]")}
          style={{ height: n > 0 ? `${Math.max(12, (n / max) * 100)}%` : "1px" }}
        />
      ))}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-sm font-semibold text-heritage-deep underline-offset-4 hover:text-ink hover:underline"
    >
      {children}
    </Link>
  );
}
