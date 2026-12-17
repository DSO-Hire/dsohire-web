"use client";

/**
 * The board: pick a role on the left and its pay, week and benefits open
 * beside it, without leaving the page.
 *
 *  - Desktop (lg+): a click previews. A second click, or a modified click,
 *    opens the full listing. Up and Down walk the list.
 *  - Phone and tablet: rows are plain links to the listing.
 *  - Rows are real links in the server HTML, so search engines and
 *    no-JavaScript visitors get the whole board.
 *
 * Motion: rows glide to their new places when the order changes, the marker
 * slides to the chosen row, and the preview settles in. Nothing plays on
 * first paint, and reduced motion turns all of it off.
 */

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/brand/tag";
import { cn } from "@/lib/utils";
import { recordJobView } from "@/lib/analytics/record-view";
import { WEEK, weekLabel, type BoardJob } from "@/lib/jobs/board-view";

const SETTLE = "cubic-bezier(0.22, 1, 0.36, 1)";
const DAY_LETTER = ["M", "T", "W", "T", "F", "S", "S"];

export function BoardList({
  jobs,
  viewerId,
}: {
  jobs: BoardJob[];
  /** Signed-in viewer, if any: they apply with their profile. */
  viewerId: string | null;
}) {
  const [picked, setPicked] = React.useState<string | null>(null);
  // Arrow keys move faster than any transition, so keyboard picks are instant.
  const [byKey, setByKey] = React.useState(false);
  const selected = jobs.find((j) => j.id === picked) ?? jobs[0];
  const rows = React.useRef(new Map<string, HTMLAnchorElement>());
  const marker = React.useRef<HTMLSpanElement>(null);
  const order = jobs.map((j) => j.id).join();

  useGlide(rows, order);

  React.useLayoutEffect(() => {
    const row = rows.current.get(selected.id);
    const bar = marker.current;
    if (!row || !bar) return;
    const place = () => {
      bar.style.height = `${row.offsetHeight}px`;
      bar.style.transform = `translateY(${row.offsetTop}px)`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(row);
    return () => observer.disconnect();
  }, [selected.id, order]);

  const pick = (id: string, keyboard = false) => {
    if (id === selected.id) return;
    setPicked(id);
    setByKey(keyboard);
    // Reading the preview is reading the job, so the employer's view count
    // should include it.
    // A missed count must never disturb the page.
    recordJobView({ jobId: id, sourceParam: null, authenticatedUserId: viewerId }).catch(() => {});
  };

  return (
    <div className="grid items-start lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <ol className="relative lg:border-r lg:border-[var(--rule-strong)]">
        <span
          ref={marker}
          aria-hidden
          data-instant={byKey || undefined}
          className="jb-marker absolute left-0 top-0 z-10 hidden w-[3px] bg-heritage lg:block"
        />
        {jobs.map((job, i) => (
          <li key={job.id} className="border-b border-[var(--rule)]">
            <Link
              href={`/jobs/${job.id}`}
              ref={(el) => {
                if (el) rows.current.set(job.id, el);
                else rows.current.delete(job.id);
              }}
              aria-current={job.id === selected.id ? "true" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                if (!window.matchMedia("(min-width: 1024px)").matches) return;
                if (job.id === selected.id) return;
                e.preventDefault();
                pick(job.id);
              }}
              onKeyDown={(e) => {
                const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
                const next = step && jobs[i + step];
                if (!next) return;
                e.preventDefault();
                rows.current.get(next.id)?.focus();
                if (window.matchMedia("(min-width: 1024px)").matches) pick(next.id, true);
              }}
              className={cn(
                "group block py-6 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:bg-card lg:px-6",
                job.id === selected.id ? "lg:bg-card" : "lg:hover:bg-card/60",
              )}
            >
              <Row job={job} />
            </Link>
          </li>
        ))}
      </ol>
      <Preview job={selected} animate={picked !== null && !byKey} signedIn={viewerId !== null} />
    </div>
  );
}

function Row({ job }: { job: BoardJob }) {
  return (
    <>
      <span className="flex items-start justify-between gap-4">
        <span className="block min-w-0 text-lg font-extrabold leading-snug tracking-[-0.02em] text-ink">
          {job.title}
        </span>
        {job.pay && (
          <span className="tabular shrink-0 text-lg font-extrabold leading-snug tracking-[-0.02em] text-ink">
            {job.pay.prefix && (
              <span className="text-sm font-semibold tracking-normal text-slate-body">
                {job.pay.prefix}{" "}
              </span>
            )}
            {job.pay.figure}
          </span>
        )}
      </span>
      <span className="mt-1 flex items-baseline justify-between gap-4 text-sm text-slate-body">
        <span className="min-w-0">{job.employer}</span>
        {job.pay && (
          <span className="shrink-0 text-xs text-slate-meta">{job.pay.unit}</span>
        )}
      </span>
      <span className="mt-3 flex items-center justify-between gap-4 text-xs text-slate-meta">
        <span>
          {[job.place, job.employment, job.posted].filter(Boolean).join(" · ")}
        </span>
        {job.applied ? (
          <Tag tone="heritage">Applied</Tag>
        ) : job.isNew ? (
          <span className="font-bold text-heritage-deep">New</span>
        ) : null}
      </span>
    </>
  );
}

function Preview({
  job,
  animate,
  signedIn,
}: {
  job: BoardJob;
  animate: boolean;
  signedIn: boolean;
}) {
  const week = weekLabel(job.days);
  const extras = [job.evenings && "some evenings", job.weekends && "some weekends"].filter(Boolean);
  const listing = `/jobs/${job.id}`;

  return (
    <aside
      aria-label={`Preview: ${job.title}`}
      className="sticky top-20 hidden max-h-[calc(100dvh-5rem)] flex-col bg-card lg:flex"
    >
      <div
        key={job.id}
        data-animate={animate || undefined}
        className="jb-preview dso-scroll min-h-0 flex-1 overflow-y-auto px-10 pb-8 pt-9 xl:px-12"
      >
        <header>
          <p className="text-sm font-semibold text-heritage-deep">
            {[job.employer, job.place].filter(Boolean).join(" · ")}
          </p>
          <h2 className="mt-2 text-3xl font-extrabold leading-tight tracking-[-0.03em] text-ink">
            {job.title}
          </h2>
        </header>

        <div className="mt-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
          <p>
            {job.pay ? (
              <>
                {job.pay.prefix && (
                  <span className="block text-sm text-slate-body">{job.pay.prefix}</span>
                )}
                <span className="tabular block text-5xl font-extrabold leading-none tracking-[-0.05em] text-ink">
                  {job.pay.figure}
                </span>
                <span className="mt-2.5 block text-sm text-slate-body">{job.pay.unit}</span>
              </>
            ) : (
              <span className="text-base text-slate-body">Pay is discussed with the office</span>
            )}
          </p>
          {week && (
            <div>
              <div aria-hidden className="flex gap-1">
                {WEEK.map((d, i) => {
                  const on = job.days.includes(d);
                  return (
                    <span
                      key={d}
                      className={cn(
                        "relative grid size-8 place-items-center overflow-hidden text-xs font-bold",
                        on
                          ? "text-primary-foreground"
                          : "border border-[var(--rule-strong)] text-slate-meta",
                      )}
                    >
                      {on && (
                        <span
                          className="jb-day absolute inset-0 bg-heritage-deep dark:bg-heritage"
                          style={{ "--i": i } as React.CSSProperties}
                        />
                      )}
                      <span className="relative">{DAY_LETTER[i]}</span>
                    </span>
                  );
                })}
              </div>
              <p className="mt-2.5 text-sm text-slate-body">
                {[week, ...extras].join(", ")}
              </p>
            </div>
          )}
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-2">
          {job.applied ? (
            <Button asChild size="lg" variant="outline">
              <Link href="/candidate/applications">View my application</Link>
            </Button>
          ) : (
            <Button asChild size="lg">
              <Link href={signedIn ? `${listing}/apply` : `${listing}/apply/guest`}>
                {signedIn ? "Apply" : "Quick apply, no account"}
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          )}
          <Button asChild size="lg" variant="ghost">
            <Link href={listing}>Full listing</Link>
          </Button>
        </div>

        {job.benefits.length > 0 && (
          <ul className="mt-9 grid gap-x-8 gap-y-2.5 border-t border-[var(--rule)] pt-8 text-sm text-ink sm:grid-cols-2">
            {job.benefits.slice(0, 8).map((b) => (
              <li key={b} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-heritage" aria-hidden />
                {b}
              </li>
            ))}
          </ul>
        )}

        {job.summary && (
          <p className="mt-8 max-w-[60ch] text-base leading-relaxed text-slate-body">
            {job.summary}
          </p>
        )}
      </div>
    </aside>
  );
}

/**
 * When the order of rows changes, each row glides from where it was to where
 * it is now, and new rows fade in. Skips the first paint.
 */
function useGlide(
  rows: React.RefObject<Map<string, HTMLAnchorElement>>,
  order: string,
) {
  const before = React.useRef<Map<string, number> | null>(null);
  React.useLayoutEffect(() => {
    const after = new Map<string, number>();
    rows.current.forEach((el, id) => after.set(id, el.offsetTop));
    const previous = before.current;
    before.current = after;
    if (!previous || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    rows.current.forEach((el, id) => {
      const from = previous.get(id);
      const to = after.get(id) ?? 0;
      if (from === undefined) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: SETTLE });
      } else if (from !== to) {
        el.animate(
          [{ transform: `translateY(${from - to}px)` }, { transform: "translateY(0)" }],
          { duration: 280, easing: SETTLE },
        );
      }
    });
  }, [rows, order]);
}
