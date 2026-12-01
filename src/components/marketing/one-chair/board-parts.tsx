/**
 * Markup for the one-chair story's object: a hiring board card, the board
 * header, and the hire receipt. Shared by the pinned scroll scene and the
 * static stacked snapshots so the two can never drift.
 */
import { MessageCircle } from "lucide-react";
import { PracticeFitMark } from "@/components/practice-fit/brand/practice-fit-mark";
import { STAGE_HEAT_CLASSES, stageHeatLevel } from "@/lib/applications/stages";
import { cn } from "@/lib/utils";
import type { StoryCard } from "./data";

/** Bucket tints, matching the employer board's PracticeFit chip. */
const FIT_TONE: Record<string, string> = {
  excellent: "bg-heritage/10 text-heritage-deep border-heritage/40 border-l-heritage",
  strong: "bg-heritage/[0.06] text-heritage-deep border-heritage/25 border-l-heritage/70",
  solid: "bg-ink/[0.04] text-slate-body border-[var(--rule-strong)] border-l-slate-meta",
  light: "bg-ink/[0.03] text-slate-meta border-[var(--rule)] border-l-[var(--rule-strong)]",
  low: "bg-ink/[0.03] text-slate-meta border-[var(--rule)] border-l-[var(--rule-strong)]",
};

export function CardFace({
  c,
  showFit = true,
  showComments = false,
  emphasis = false,
  scene = false,
}: {
  c: StoryCard;
  showFit?: boolean;
  showComments?: boolean;
  emphasis?: boolean;
  /** In the pinned scene, CSS custom properties drive these reveals. */
  scene?: boolean;
}) {
  const heat = stageHeatLevel(c.days);
  // The live board pulses "hot" pills; a marketing illustration never pulses.
  const heatClass = STAGE_HEAT_CLASSES[heat].replace("animate-pulse", "");
  return (
    <div
      className={cn(
        "h-full bg-card border border-[var(--rule)] border-l-[3px] border-l-heritage/70 px-2.5 py-2.5 flex flex-col justify-between",
        emphasis && "border-heritage ring-2 ring-heritage/30",
      )}
    >
      {/* Each annotated field is the rightmost item in its row, so the
          story's leader lines run straight out without crossing text. */}
      <div className="flex items-center justify-between gap-2 h-5">
        <span className="text-sm font-bold text-ink truncate leading-5">{c.name}</span>
        <span data-f="yrs" className="text-2xs text-slate-meta tabular-nums shrink-0">
          {c.years}y
        </span>
      </div>
      <div className="flex items-center justify-between gap-1.5 h-5">
        <span
          data-f="lic"
          className="inline-flex items-center px-1.5 h-5 text-2xs font-semibold whitespace-nowrap border border-[var(--rule-strong)] text-slate-body"
        >
          {c.license}
        </span>
        <span
          data-f="fit"
          className={cn(
            "ocs-fit inline-flex items-center gap-1 h-5 border border-l-2 px-1.5 text-2xs font-semibold whitespace-nowrap",
            FIT_TONE[c.bucket],
          )}
          style={scene || showFit ? undefined : { opacity: 0 }}
        >
          <PracticeFitMark className="h-2.5 w-2.5" />
          {c.fitLabel}
        </span>
      </div>
      <div className="flex items-center justify-between h-5">
        {c.comments ? (
          <span
            data-f="cmt"
            className="ocs-cmt inline-flex items-center gap-0.5 text-2xs text-slate-meta tabular-nums"
            style={scene || showComments ? undefined : { opacity: 0 }}
          >
            <MessageCircle className="h-3 w-3" />
            {c.comments.count}
          </span>
        ) : (
          <span />
        )}
        <span data-f="days" className={cn("text-2xs font-semibold px-1.5 py-0.5 tabular", heatClass)}>
          {c.days}d in stage
        </span>
      </div>
    </div>
  );
}

export function BoardHeader({ live = true, sorted = false, scene = false }: { live?: boolean; sorted?: boolean; scene?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 h-full px-4 border-b border-[var(--rule)] bg-card">
      <div className="min-w-0">
        <div className="text-base font-bold text-ink truncate">Dental hygienist · Cherry Creek</div>
        <div className="text-xs text-slate-meta truncate">Bridgeway Dental Partners · Full time · Sample board</div>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden sm:inline-flex items-center border border-[var(--rule)] text-2xs font-semibold">
          <span className="ocs-sort-a px-2 h-6 inline-flex items-center text-slate-meta">Sort: applied</span>
          <span
            className="ocs-sort-b px-2 h-6 inline-flex items-center bg-heritage/10 text-heritage-deep border-l border-[var(--rule)]"
            style={scene || sorted ? undefined : { opacity: 0.35 }}
          >
            PracticeFit
          </span>
        </span>
        <span data-f="status" className="relative inline-flex items-center h-6 px-2 text-2xs font-bold">
          <span className="ocs-draft absolute inset-0 inline-flex items-center px-2 bg-ink/5 text-slate-meta" style={scene ? undefined : live ? { opacity: 0 } : undefined}>
            Draft
          </span>
          <span className="ocs-live-pill inline-flex items-center gap-1.5 text-heritage-deep" style={scene || live ? undefined : { opacity: 0 }}>
            <span className="block h-1.5 w-1.5 rounded-full bg-heritage" />
            Published
          </span>
        </span>
      </div>
    </div>
  );
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function Receipt({ counted = true }: { counted?: boolean }) {
  return (
    <div className="h-full bg-card border border-[var(--rule)] px-7 py-7 flex flex-col">
      <div className="flex items-baseline justify-between gap-4">
        <div className="text-base font-bold text-ink">Hire summary</div>
        <div className="text-2xs text-slate-meta tabular">Sample hire</div>
      </div>
      <div className="text-xs text-slate-meta mt-0.5">Bridgeway Dental Partners · Cherry Creek</div>

      <dl className="mt-6 border-t border-[var(--rule)] text-sm">
        <Row k="Role" v="Dental hygienist" />
        <Row k="Hired" v="Renata Alves, RDH" />
        <Row k="First-year salary" v={<span data-n="salary">{usd(counted ? 98_100 : 0)}</span>} note="BLS median, May 2025" />
      </dl>

      <dl className="mt-5 border-t border-[var(--rule)] text-sm">
        <Row
          k="Agency fee at 20 to 30%"
          v={
            <span className="text-slate-meta">
              <span data-n="low">{usd(counted ? 19_620 : 0)}</span> to <span data-n="high">{usd(counted ? 29_430 : 0)}</span>
            </span>
          }
        />
        <div className="flex items-baseline justify-between gap-4 pt-5">
          <dt className="font-bold text-ink">DSO Hire placement fee</dt>
          <dd data-f="zero" className="relative text-4xl font-extrabold tracking-[-0.03em] text-ink tabular">
            $0
            <svg aria-hidden className="absolute left-0 -bottom-1.5 w-full h-2 overflow-visible" viewBox="0 0 100 4" preserveAspectRatio="none">
              <line x1="0" y1="2" x2="100" y2="2" pathLength={1} className="ocs-zero-line stroke-heritage" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            </svg>
          </dd>
        </div>
      </dl>

      <p className="mt-auto pt-6 text-2xs text-slate-meta leading-relaxed">
        Covered by your group’s flat monthly plan. No per-hire charge, at any tier.
      </p>
    </div>
  );
}

function Row({ k, v, note }: { k: string; v: React.ReactNode; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 border-b border-[var(--rule)]">
      <dt className="text-slate-body">
        {k}
        {note && <span className="block text-2xs text-slate-meta">{note}</span>}
      </dt>
      <dd className="font-semibold text-ink tabular text-right">{v}</dd>
    </div>
  );
}
