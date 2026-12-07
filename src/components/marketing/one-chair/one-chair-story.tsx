"use client";

/**
 * OneChairStory: the /for-dental-groups scroll story ("One chair, filled").
 *
 * One object, a hiring board for one hygiene opening, changes as the reader
 * scrolls: it rises from flat, applicants land, PracticeFit sorts them, the
 * camera pushes in on the top card, the team moves her to Interview, and at
 * the hire the camera glides aside to the receipt with a $0 placement fee.
 *
 * Two layouts, one DOM:
 * - Stacked (default): each chapter is a caption plus a finished snapshot.
 *   This is what phones, reduced motion, no-JS and crawlers get. Nothing is
 *   ever hidden waiting for script.
 * - Pinned (html.ocs-live): a sticky stage, ~118svh per chapter. An inline
 *   script sets `ocs-live` before first paint (only when motion is
 *   allowed), so there is no layout swap after hydration. Desktop
 *   (>= 1024px) films the board with a camera; phones (2026-12-07) get the
 *   real mobile pipeline instead (PhonePipeline + createPhoneScene): stage
 *   tabs and one card list, driven by the same card paths so the counts
 *   always agree with the desktop board.
 *
 * Engine: subscribes to the shared scroll loop (scroll/scroll-loop.ts).
 * measure() reads layout on resize only; frame() turns the smoothed scroll
 * into chapter progress P, paced so a chapter builds in no less than 1.6s
 * forward and rewinds in 0.45s, then writes numbers (CSS custom properties,
 * a few textContents). No layout reads in the paint path.
 */

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Eyebrow } from "@/components/brand/eyebrow";
import { subscribeScene, ensureSceneLive, range, settle, pace, clamp01 } from "@/components/marketing/scroll/scroll-loop";
import {
  BOARD,
  BOARD_H,
  BOARD_W,
  CALLOUTS,
  CAMERA,
  CARDS,
  CHAPTERS,
  CHAPTER_COPY,
  COUNT_UP,
  FIT_REVEAL,
  HIDDEN_NEW,
  PUBLISHED_AT,
  RECEIPT,
  RECEIPT_LINES,
  RISE,
  SORT_SWITCH,
  STAGES,
  STAGE_TONE,
  TOAST,
  slotX,
  slotY,
  type StoryCard,
} from "./data";
import { BoardHeader, CardFace, Receipt } from "./board-parts";
import { MessageCircle } from "lucide-react";
import { PracticeFitMark } from "@/components/practice-fit/brand/practice-fit-mark";

/** Runs before first paint: opt into the pinned layout only when motion is allowed. */
export { SCENE_BOOT as OCS_BOOT } from "@/components/marketing/scroll/scroll-loop";

const FWD = 1 / 1.6; // chapters per second, forward
const BACK = 1 / 0.45; // chapters per second, rewinding

const hero = CARDS.find((c) => c.hero)!;

export function OneChairStory() {
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    // Pinned at every width (phones get their own layout and camera);
    // reduced motion never gets ocs-live, so it keeps the stacked snapshots.
    if (!ensureSceneLive()) return;
    return subscribeScene(createStory(root));
  }, []);

  return (
    <section ref={rootRef} className="ocs ocb" aria-labelledby="ocs-title" style={{ "--n": CHAPTERS } as React.CSSProperties}>
      <div className="ocs-track">
        <div className="ocs-sticky">
          <div className="ocs-captions">
            <div className="ocs-head">
              <Eyebrow as="h2" id="ocs-title" className="text-heritage-deep">
                One hire, start to finish
              </Eyebrow>
              <div className="ocs-steps" aria-hidden>
                {CHAPTER_COPY.map((_, i) => (
                  <span key={i} className="ocs-step">
                    <span />
                  </span>
                ))}
              </div>
            </div>
            <ol className="ocs-chapters">
              {CHAPTER_COPY.map((ch, i) => (
                <li key={i} className="ocs-chapter">
                  <div className="ocs-copy">
                    <h3 className="ocs-chapter-title text-3xl sm:text-4xl font-extrabold tracking-[-0.03em] leading-[1.08] text-ink text-balance">
                      {ch.title}
                    </h3>
                    <p className="mt-4 text-base sm:text-lg text-slate-body leading-relaxed text-pretty max-w-[34rem]">
                      {ch.body}
                    </p>
                    {i === CHAPTERS - 1 && (
                      <p className="mt-4 text-sm">
                        <Link
                          href="/research/dental-staffing-agency-costs-2026"
                          className="text-heritage-deep underline underline-offset-4 decoration-heritage/40 hover:decoration-heritage"
                        >
                          How we sourced the agency figures
                        </Link>
                      </p>
                    )}
                  </div>
                  <Snapshot chapter={i} />
                </li>
              ))}
            </ol>
          </div>

          <div className="ocs-frame" aria-hidden>
            <div className="ocs-cam">
              <div className="ocs-tilt">
                <PinnedBoard />
              </div>
              <div className="ocs-receipt" style={{ left: RECEIPT.x, top: RECEIPT.y, width: RECEIPT.w, height: RECEIPT.h }}>
                <Receipt counted={false} />
              </div>
            </div>
            <svg className="ocs-lines">
              {CALLOUTS.map((c) => (
                <g key={c.id} data-callout={c.id}>
                  <line pathLength={1} />
                  <circle r="3" />
                </g>
              ))}
            </svg>
            {CALLOUTS.map((c) => (
              <span key={c.id} data-label={c.id} className="ocs-label">
                {c.label}
              </span>
            ))}
            <div className="ocs-toast">
              <span className="block h-1.5 w-1.5 rounded-full bg-heritage" />
              <span>
                <b className="font-semibold text-ink">Dr. Imani Brooks</b> moved Megan Hale to Interview
              </span>
              <span className="text-slate-meta">just now</span>
            </div>
          </div>
          <PhonePipeline />
        </div>
      </div>
      <p className="ocs-footnote text-2xs text-slate-meta">Sample board and names. Fee math from BLS OEWS May 2025 and a published agency rate card.</p>
    </section>
  );
}


/* ── Phone pipeline (< 1024px): the real mobile pipeline, not a camera ── */

const FIT_TONE_M: Record<string, string> = {
  excellent: "bg-ink text-ivory border-ink",
  strong: "bg-ink/15 text-ink border-ink/40",
  solid: "bg-ink/5 text-ink/80 border-ink/20",
  light: "bg-ink/10 text-ink/70 border-ink/20",
  low: "bg-ink/5 text-ink/50 border-ink/15",
};

function PhoneCard({ c }: { c: StoryCard }) {
  return (
    <div className="ocm-cardface">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-sm font-bold text-ink truncate">
          {c.name} <span className="text-2xs font-normal text-slate-meta tabular-nums">· {c.years}y</span>
        </span>
        <span className="text-2xs text-slate-meta tabular-nums shrink-0">{c.days}d in stage</span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="inline-flex items-center px-1.5 h-5 text-2xs font-semibold whitespace-nowrap border border-[var(--rule-strong)] text-slate-body">
          {c.license}
        </span>
        <span className={`ocm-fit inline-flex items-center gap-0.5 h-5 border border-l-2 px-1 text-2xs font-semibold whitespace-nowrap ${FIT_TONE_M[c.bucket]}`}>
          <PracticeFitMark className="h-2.5 w-2.5" />
          {c.fitLabel}
        </span>
        {c.comments && (
          <span className="ocm-cmt ml-auto inline-flex items-center gap-0.5 text-2xs text-slate-meta tabular-nums">
            <MessageCircle className="h-3 w-3" />
            {c.comments.count}
          </span>
        )}
      </div>
    </div>
  );
}

function PhonePipeline() {
  return (
    <div className="ocm" aria-hidden>
      <div className="ocm-stage">
        <div className="ocm-head">
          <div className="min-w-0">
            <div className="text-sm font-bold text-ink truncate">Dental hygienist</div>
            <div className="text-2xs text-slate-meta truncate">Cherry Creek · Bridgeway Dental Partners</div>
          </div>
          <span className="ocm-status">
            <span className="ocm-draft">Draft</span>
            <span className="ocm-live">
              <span className="block h-1.5 w-1.5 rounded-full bg-heritage" />
              Published
            </span>
          </span>
        </div>
        <div className="ocm-tabs">
          {/* Same pattern as the live mobile pipeline (mobile-stage-tabs.tsx):
              full labels in a strip that slides to keep the active stage in view. */}
          <div className="ocm-strip">
            {STAGES.map((label, i) => (
              <span key={label} className="ocm-tab" data-mtab={i}>
                <span>{label}</span>
                <b data-mcount={i} className="tabular-nums">0</b>
              </span>
            ))}
            <span className="ocm-ul" />
          </div>
        </div>
        <div className="ocm-tools">
          <span>Sort</span>
          <span className="ocm-sort-a">Applied</span>
          <span className="ocm-sort-b">
            <PracticeFitMark className="h-2.5 w-2.5" />
            PracticeFit
          </span>
        </div>
        <div className="ocm-list">
          {CARDS.map((c) => (
            <div key={c.id} className="ocm-card" data-mcard={c.id}>
              <PhoneCard c={c} />
            </div>
          ))}
          <div className="ocm-more">+{HIDDEN_NEW} more applicants</div>
          <div className="ocm-empty">Applicants appear here as they apply.</div>
        </div>
        <div className="ocm-toast">
          <span className="block h-1.5 w-1.5 rounded-full bg-heritage shrink-0" />
          <span>
            <b className="font-semibold text-ink">Dr. Imani Brooks</b> moved Megan Hale to Interview
          </span>
        </div>
        <div className="ocm-receipt">
          <Receipt counted={false} />
        </div>
      </div>
    </div>
  );
}

/* ── Pinned board: columns + absolutely positioned cards on slots ── */

function PinnedBoard() {
  return (
    <div className="ocs-board" style={{ width: BOARD_W, height: BOARD_H }}>
      <div style={{ height: BOARD.header }}>
        <BoardHeader scene />
      </div>
      {STAGES.map((label, col) => (
        <div
          key={label}
          className="ocs-col"
          style={{ left: slotX(col), top: BOARD.header + BOARD.pad, width: BOARD.colW, height: BOARD_H - BOARD.header - BOARD.pad * 2 }}
        >
          <div className={`flex items-center justify-between px-2.5 border-t-2 border-current ${STAGE_TONE[col].bg} ${STAGE_TONE[col].text}`} style={{ height: BOARD.colHead }}>
            <span className="flex items-center gap-1.5">
              <span className={`block w-1.5 h-1.5 rounded-full ${STAGE_TONE[col].dot}`} />
              <span className="text-2xs font-bold uppercase tracking-[1.2px]">{label}</span>
            </span>
            <span data-f={`count${col}`} data-count={col} className="text-2xs font-bold tabular-nums">
              0
            </span>
          </div>
        </div>
      ))}
      <div className="ocs-more text-2xs font-semibold text-slate-meta" style={{ left: slotX(0) + 10, top: slotY(BOARD.slots) - 2 }}>
        +{HIDDEN_NEW} more
      </div>
      {CARDS.map((c) => (
        <div key={c.id} data-card={c.id} className="ocs-card" style={{ width: BOARD.colW, height: BOARD.cardH }}>
          <CardFace c={c} scene />
        </div>
      ))}
    </div>
  );
}

/* ── Stacked snapshots: each chapter's finished state, composed for a column ── */

function SnapColumn({ col, count, cards, sorted, emphasizeHero }: { col: number; count: number; cards: StoryCard[]; sorted?: boolean; emphasizeHero?: boolean }) {
  return (
    <div className="bg-card border border-[var(--rule)]">
      <div className={`flex items-center justify-between px-3 h-9 border-t-2 border-current ${STAGE_TONE[col].bg} ${STAGE_TONE[col].text}`}>
        <span className="flex items-center gap-1.5">
          <span className={`block w-1.5 h-1.5 rounded-full ${STAGE_TONE[col].dot}`} />
          <span className="text-2xs font-bold uppercase tracking-[1.2px]">{STAGES[col]}</span>
        </span>
        <span className="flex items-center gap-2 text-2xs font-bold tabular-nums">
          {sorted && <span className="font-semibold normal-case text-heritage-deep">Sorted by PracticeFit</span>}
          {count}
        </span>
      </div>
      <div className="p-2 space-y-2">
        {cards.map((c) => (
          <div key={c.id} style={{ height: BOARD.cardH }}>
            <CardFace c={c} showFit={sorted || col > 0} showComments={col >= 2} emphasis={emphasizeHero && c.hero} />
          </div>
        ))}
        {col === 0 && <div className="px-1 pt-1 text-2xs font-semibold text-slate-meta">+{HIDDEN_NEW} more</div>}
      </div>
    </div>
  );
}

const BY_ARRIVAL = [...CARDS].sort((a, b) => a.path[0].slot - b.path[0].slot);
const BY_FIT = [...CARDS].sort((a, b) => a.path[1].slot - b.path[1].slot);

function Snapshot({ chapter }: { chapter: number }) {
  const notes = CALLOUTS.filter((c) => Math.floor(c.from) === chapter);
  let body: React.ReactNode;
  if (chapter === 0) {
    body = (
      <div className="bg-card border border-[var(--rule)]">
        <div className="h-[72px]">
          <BoardHeader live />
        </div>
        <div className="grid grid-cols-5 gap-1.5 p-2">
          {STAGES.map((s, i) => (
            <div key={s} className={`h-7 border-t-2 border-current ${STAGE_TONE[i].bg} ${STAGE_TONE[i].text} text-2xs font-bold px-1.5 flex items-center justify-between`}>
              <span className="truncate">{s}</span>
              <span>0</span>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (chapter === 1) {
    body = <SnapColumn col={0} count={COUNT_UP.total} cards={BY_ARRIVAL} />;
  } else if (chapter === 2) {
    body = <SnapColumn col={0} count={COUNT_UP.total} cards={BY_FIT} sorted emphasizeHero />;
  } else if (chapter === 3) {
    body = (
      <div className="space-y-3">
        <SnapColumn col={2} count={1} cards={[hero]} />
        <div className="ocs-toast-static">
          <span className="block h-1.5 w-1.5 rounded-full bg-heritage shrink-0" />
          <span>
            <b className="font-semibold text-ink">Dr. Imani Brooks</b> moved Megan Hale to Interview
          </span>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="max-w-[380px]">
        <Receipt />
      </div>
    );
  }
  return (
    <div className="ocs-snap" aria-hidden>
      {body}
      {notes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {notes.map((n) => (
            <li key={n.id} className="flex items-center gap-2 text-xs text-slate-body">
              <span className="block h-px w-5 bg-heritage" />
              {n.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   Scene engine
═══════════════════════════════════════════════════════ */

interface Pt {
  x: number;
  y: number;
}

function offsetWithin(el: HTMLElement, ancestor: HTMLElement): Pt {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== ancestor) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

function cardPos(c: StoryCard, P: number): { x: number; y: number; o: number; lift: number; col: number } {
  const first = c.path[0];
  const o = range(P, first.from, first.at);
  let x = slotX(first.col);
  let y = slotY(first.slot) - 14 * (1 - settle(o));
  let lift = 0;
  let col = first.col;
  for (let i = 1; i < c.path.length; i++) {
    const w = c.path[i];
    if (P <= w.from) break;
    const t = settle(range(P, w.from, w.at));
    const px = x;
    const py = y;
    x = px + (slotX(w.col) - px) * t;
    y = py + (slotY(w.slot) - py) * t;
    if (t < 1) lift = Math.max(lift, Math.sin(Math.PI * range(P, w.from, w.at)));
    if (t > 0.5) col = w.col;
  }
  return { x, y, o, lift, col: o > 0.5 ? col : -1 };
}

function camAt(P: number) {
  let a = CAMERA[0];
  let b = CAMERA[CAMERA.length - 1];
  for (let i = 0; i < CAMERA.length - 1; i++) {
    if (P >= CAMERA[i].at && P <= CAMERA[i + 1].at) {
      a = CAMERA[i];
      b = CAMERA[i + 1];
      break;
    }
  }
  const t = a === b ? 1 : settle(range(P, a.at, b.at));
  return {
    fx: a.fx + (b.fx - a.fx) * t,
    fy: a.fy + (b.fy - a.fy) * t,
    zoom: a.zoom + (b.zoom - a.zoom) * t,
  };
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function createScene(root: HTMLElement) {
  const q = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const track = q<HTMLElement>(".ocs-track");
  const frameEl = q<HTMLElement>(".ocs-frame");
  const cam = q<HTMLElement>(".ocs-cam");
  const board = q<HTMLElement>(".ocs-board");
  const tilt = q<HTMLElement>(".ocs-tilt");
  const svg = q<SVGSVGElement>(".ocs-lines");
  const toast = q<HTMLElement>(".ocs-toast");
  const receipt = q<HTMLElement>(".ocs-receipt");
  const chapters = Array.from(root.querySelectorAll<HTMLElement>(".ocs-chapter"));
  const steps = Array.from(root.querySelectorAll<HTMLElement>(".ocs-step > span"));
  const cards = CARDS.map((c) => ({ c, el: q<HTMLElement>(`[data-card="${c.id}"]`) }));
  const heroEl = q<HTMLElement>(`[data-card="${hero.id}"]`);
  const counts = Array.from(root.querySelectorAll<HTMLElement>("[data-count]"));
  const more = q<HTMLElement>(".ocs-more");
  // Scoped to the pinned receipt: the stacked snapshot carries the same fields.
  const nums = {
    salary: receipt.querySelector<HTMLElement>('[data-n="salary"]')!,
    low: receipt.querySelector<HTMLElement>('[data-n="low"]')!,
    high: receipt.querySelector<HTMLElement>('[data-n="high"]')!,
  };
  const callouts = CALLOUTS.map((c) => ({
    c,
    g: q<SVGGElement>(`[data-callout="${c.id}"]`),
    line: q<SVGLineElement>(`[data-callout="${c.id}"] line`),
    dot: q<SVGCircleElement>(`[data-callout="${c.id}"] circle`),
    label: q<HTMLElement>(`[data-label="${c.id}"]`),
    w: 0,
    h: 0,
  }));

  // Measured state (layout reads live only in measure()).
  let trackTop = 0;
  let trackSpan = 1;
  let fw = 0;
  let fh = 0;
  let fit = 1;
  const fieldOffsets: Record<string, Pt> = {};

  let P = -1; // displayed progress (paced)
  let lastText: string[] = [];

  const measure = () => {
    const r = track.getBoundingClientRect();
    trackTop = r.top + window.scrollY;
    trackSpan = Math.max(1, track.offsetHeight - window.innerHeight);
    fw = frameEl.clientWidth;
    fh = frameEl.clientHeight;
    fit = Math.min((fw - 64) / BOARD_W, (fh - 96) / BOARD_H);
    svg.setAttribute("viewBox", `0 0 ${fw} ${fh}`);
    // Card fields anchor at their right edge (each is rightmost in its row).
    for (const k of ["fit", "yrs", "days", "cmt"]) {
      const el = heroEl.querySelector<HTMLElement>(`[data-f="${k}"]`);
      if (el) {
        const o = offsetWithin(el, heroEl);
        const edge = k === "cmt" ? el.offsetWidth / 2 : el.offsetWidth;
        fieldOffsets[`card:${k}`] = { x: o.x + edge, y: o.y + el.offsetHeight / 2 };
      }
    }
    for (const k of ["status", "count0"]) {
      const el = board.querySelector<HTMLElement>(`[data-f="${k}"]`);
      if (el) {
        const o = offsetWithin(el, board);
        fieldOffsets[`board:${k}`] = { x: o.x + el.offsetWidth / 2, y: o.y + el.offsetHeight / 2 };
      }
    }
    for (const co of callouts) {
      co.w = co.label.offsetWidth;
      co.h = co.label.offsetHeight;
    }
    P = -1; // force a full write after re-measure
  };

  const write = (p: number) => {
    // Camera
    const k = camAt(p);
    const s = fit * k.zoom;
    const tx = fw / 2 - k.fx * s;
    const ty = fh / 2 - k.fy * s + 24;
    cam.style.setProperty("--tx", tx.toFixed(2));
    cam.style.setProperty("--ty", ty.toFixed(2));
    cam.style.setProperty("--s", s.toFixed(4));
    const rise = settle(range(p, RISE.from, RISE.to));
    tilt.style.setProperty("--rx", (RISE.tilt * (1 - rise)).toFixed(2));
    tilt.style.setProperty("--rise", rise.toFixed(3));

    // Board state
    board.style.setProperty("--pub", range(p, PUBLISHED_AT, PUBLISHED_AT + 0.06).toFixed(3));
    board.style.setProperty("--sorted", range(p, SORT_SWITCH, SORT_SWITCH + 0.05).toFixed(3));
    more.style.opacity = range(p, COUNT_UP.from + 0.4, COUNT_UP.to).toFixed(3);

    const colCount = [0, 0, 0, 0, 0];
    const heroPos = { x: 0, y: 0 };
    cards.forEach(({ c, el }, i) => {
      const pos = cardPos(c, p);
      el.style.setProperty("--x", pos.x.toFixed(1));
      el.style.setProperty("--y", pos.y.toFixed(1));
      el.style.setProperty("--o", pos.o.toFixed(3));
      el.style.setProperty("--lift", pos.lift.toFixed(3));
      el.style.zIndex = pos.lift > 0.01 ? "3" : "1";
      const f = range(p, FIT_REVEAL.from + i * 0.04, FIT_REVEAL.from + i * 0.04 + 0.12);
      el.style.setProperty("--fit", f.toFixed(3));
      if (c.comments) el.style.setProperty("--cmt", range(p, c.comments.at, c.comments.at + 0.08).toFixed(3));
      if (pos.col >= 0) colCount[pos.col]++;
      if (c.hero) {
        heroPos.x = pos.x;
        heroPos.y = pos.y;
      }
    });
    colCount[0] += Math.round(HIDDEN_NEW * range(p, COUNT_UP.from + 0.3, COUNT_UP.to));
    const text = colCount.map(String);
    counts.forEach((el, i) => {
      if (lastText[i] !== text[i]) el.textContent = text[i];
    });
    lastText = text;

    // Receipt
    const rc = settle(range(p, RECEIPT_LINES.countFrom, RECEIPT_LINES.countTo));
    nums.salary.textContent = usd(RECEIPT_LINES.salary * rc);
    nums.low.textContent = usd(RECEIPT_LINES.agencyLow * rc);
    nums.high.textContent = usd(RECEIPT_LINES.agencyHigh * rc);
    receipt.style.setProperty("--zero", settle(range(p, RECEIPT_LINES.zeroDraw.from, RECEIPT_LINES.zeroDraw.to)).toFixed(3));
    receipt.style.setProperty("--in", range(p, 4.4, 4.62).toFixed(3));

    // Toast
    toast.style.setProperty("--a", (range(p, TOAST.from, TOAST.from + 0.04) * (1 - range(p, TOAST.to - 0.04, TOAST.to))).toFixed(3));

    // Callouts: board-local target -> screen via the camera, then the label offset.
    for (const co of callouts) {
      const { c } = co;
      const a = range(p, c.from, c.from + 0.1) * (1 - range(p, c.to - 0.05, c.to));
      co.g.style.opacity = a > 0 ? "1" : "0";
      co.label.style.opacity = clamp01(a * 1.6 - 0.4).toFixed(3);
      if (a <= 0) continue;
      const off = fieldOffsets[c.target];
      if (!off) continue;
      const base = c.target.startsWith("card:") ? heroPos : { x: 0, y: 0 };
      const sx = tx + (base.x + off.x) * s;
      const sy = ty + (base.y + off.y) * s;
      const lx = c.beside ? tx + (heroPos.x + BOARD.colW) * s + 44 : sx + c.dx;
      const ly = sy + c.dy;
      // Label sits beside its anchor; the line meets the label's near edge.
      const right = c.beside || c.dx >= 0;
      const ax = lx;
      co.label.style.transform = `translate3d(${(right ? lx + 6 : lx - co.w - 6).toFixed(1)}px, ${(ly - co.h / 2).toFixed(1)}px, 0)`;
      co.line.setAttribute("x1", sx.toFixed(1));
      co.line.setAttribute("y1", sy.toFixed(1));
      co.line.setAttribute("x2", ax.toFixed(1));
      co.line.setAttribute("y2", ly.toFixed(1));
      co.line.style.strokeDashoffset = (1 - settle(clamp01(a * 1.25))).toFixed(3);
      co.dot.setAttribute("cx", sx.toFixed(1));
      co.dot.setAttribute("cy", sy.toFixed(1));
    }

    // Captions crossfade + step bar
    chapters.forEach((el, i) => {
      // Crossfade straddles the chapter boundary so each caption holds for
      // nearly its whole chapter.
      const inW = i === 0 ? 1 : range(p, i - 0.02, i + 0.06);
      const outW = i === CHAPTERS - 1 ? 0 : range(p, i + 0.94, i + 1.0);
      const w = inW * (1 - outW);
      el.style.setProperty("--w", w.toFixed(3));
      el.style.setProperty("--dir", (p < i + 0.5 ? 1 : -1).toString());
    });
    steps.forEach((el, i) => el.style.setProperty("--f", clamp01(p - i).toFixed(3)));
  };

  return {
    measure,
    frame(y: number, dt: number) {
      const target = clamp01((y - trackTop) / trackSpan) * CHAPTERS;
      if (P < 0) {
        P = target;
        write(P);
        return false;
      }
      const next = pace(P, target, dt, FWD, BACK);
      const moving = next !== P;
      if (moving) {
        P = next;
        write(P);
      }
      return moving || Math.abs(target - P) > 1e-4;
    },
  };
}

/* ── Phone scene (< 1024px) ──
   Reads the same card paths as the desktop board (cardPos), so a card's
   column and slot, the stage counts and every timing match. The visible
   tab follows the hero: it's New until she leaves, then her column. A
   card shows when its column is the visible tab; between columns it
   slides sideways and fades. JS writes custom properties and a few
   textContents only. */

const colOf = (x: number) => (x - BOARD.pad) / (BOARD.colW + BOARD.gap);
const slotOf = (y: number) => (y - slotY(0)) / (BOARD.cardH + BOARD.cardGap);

function createPhoneScene(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>(".ocm")!;
  const q = <T extends Element>(s: string) => stage.querySelector<T>(s)!;
  const track = root.querySelector<HTMLElement>(".ocs-track")!;
  const head = q<HTMLElement>(".ocm-head");
  const tools = q<HTMLElement>(".ocm-tools");
  const tabEls = STAGES.map((_, i) => q<HTMLElement>(`[data-mtab="${i}"]`));
  const counts = STAGES.map((_, i) => q<HTMLElement>(`[data-mcount="${i}"]`));
  const cards = CARDS.map((c) => ({ c, el: q<HTMLElement>(`[data-mcard="${c.id}"]`) }));
  const more = q<HTMLElement>(".ocm-more");
  const empty = q<HTMLElement>(".ocm-empty");
  const toast = q<HTMLElement>(".ocm-toast");
  const receipt = q<HTMLElement>(".ocm-receipt");
  const nums = {
    salary: receipt.querySelector<HTMLElement>('[data-n="salary"]')!,
    low: receipt.querySelector<HTMLElement>('[data-n="low"]')!,
    high: receipt.querySelector<HTMLElement>('[data-n="high"]')!,
  };
  const chapters = Array.from(root.querySelectorAll<HTMLElement>(".ocs-chapter"));
  const steps = Array.from(root.querySelectorAll<HTMLElement>(".ocs-step > span"));

  const ul = q<HTMLElement>(".ocm-ul");
  const strip = q<HTMLElement>(".ocm-strip");
  let stripMax = 0;
  let viewW = 0;
  let trackTop = 0;
  let trackSpan = 1;
  let P = -1;
  let lastText: string[] = [];
  let tabBox: { x: number; w: number }[] = [];

  const measure = () => {
    trackTop = track.getBoundingClientRect().top + window.scrollY;
    trackSpan = Math.max(1, track.offsetHeight - window.innerHeight);
    tabBox = tabEls.map((el) => ({ x: el.offsetLeft, w: el.offsetWidth }));
    viewW = strip.parentElement!.clientWidth;
    stripMax = Math.max(0, strip.scrollWidth - viewW);
    P = -1;
  };

  const write = (p: number) => {
    head.style.setProperty("--pub", range(p, PUBLISHED_AT, PUBLISHED_AT + 0.06).toFixed(3));
    tools.style.setProperty("--sorted", range(p, SORT_SWITCH, SORT_SWITCH + 0.05).toFixed(3));

    const heroPos = cardPos(hero, p);
    const tab = Math.max(0, colOf(heroPos.x));
    // Underline glides between the measured tab boxes (columns differ in width).
    const t0 = Math.min(STAGES.length - 1, Math.floor(tab));
    const t1 = Math.min(STAGES.length - 1, t0 + 1);
    const ft = tab - t0;
    if (tabBox.length) {
      const ux = tabBox[t0].x + (tabBox[t1].x - tabBox[t0].x) * ft;
      const uw = tabBox[t0].w + (tabBox[t1].w - tabBox[t0].w) * ft;
      ul.style.setProperty("--ul-x", ux.toFixed(1));
      ul.style.setProperty("--ul-w", uw.toFixed(1));
      // Narrow screens: slide the strip so the active tab stays centered-ish.
      const shift = Math.min(stripMax, Math.max(0, ux + uw / 2 - viewW / 2));
      strip.style.setProperty("--strip-x", (-shift).toFixed(1));
    }
    tabEls.forEach((el, i) => el.style.setProperty("--on", clamp01(1 - Math.abs(i - tab)).toFixed(3)));

    const colCount = [0, 0, 0, 0, 0];
    cards.forEach(({ c, el }, i) => {
      const pos = cardPos(c, p);
      const col = colOf(pos.x);
      const vis = clamp01(1 - Math.abs(col - tab) * 1.6);
      el.style.setProperty("--slot", slotOf(pos.y).toFixed(3));
      el.style.setProperty("--dx", ((col - tab) * 56).toFixed(1));
      el.style.setProperty("--o", (pos.o * vis).toFixed(3));
      el.style.setProperty("--lift", pos.lift.toFixed(3));
      el.style.setProperty("--fit", range(p, FIT_REVEAL.from + i * 0.04, FIT_REVEAL.from + i * 0.04 + 0.12).toFixed(3));
      if (c.comments) el.style.setProperty("--cmt", range(p, c.comments.at, c.comments.at + 0.08).toFixed(3));
      if (c.hero) el.style.setProperty("--hl", (range(p, 3.0, 3.1) * (1 - range(p, 4.4, 4.5))).toFixed(3));
      if (pos.col >= 0) colCount[pos.col]++;
    });
    colCount[0] += Math.round(HIDDEN_NEW * range(p, COUNT_UP.from + 0.3, COUNT_UP.to));
    const text = colCount.map(String);
    counts.forEach((el, i) => {
      if (lastText[i] !== text[i]) el.textContent = text[i];
    });
    lastText = text;

    const onNew = clamp01(1 - tab * 1.6);
    more.style.opacity = (range(p, COUNT_UP.from + 0.4, COUNT_UP.to) * onNew).toFixed(3);
    empty.style.opacity = (range(p, 0.7, 0.8) * (1 - range(p, 1.0, 1.1))).toFixed(3);
    toast.style.setProperty("--a", (range(p, TOAST.from, TOAST.from + 0.04) * (1 - range(p, TOAST.to - 0.04, TOAST.to))).toFixed(3));

    const rc = settle(range(p, RECEIPT_LINES.countFrom, RECEIPT_LINES.countTo));
    nums.salary.textContent = usd(RECEIPT_LINES.salary * rc);
    nums.low.textContent = usd(RECEIPT_LINES.agencyLow * rc);
    nums.high.textContent = usd(RECEIPT_LINES.agencyHigh * rc);
    receipt.style.setProperty("--zero", settle(range(p, RECEIPT_LINES.zeroDraw.from, RECEIPT_LINES.zeroDraw.to)).toFixed(3));
    receipt.style.setProperty("--in", settle(range(p, 4.5, 4.66)).toFixed(3));

    chapters.forEach((el, i) => {
      const inW = i === 0 ? 1 : range(p, i - 0.02, i + 0.06);
      const outW = i === CHAPTERS - 1 ? 0 : range(p, i + 0.94, i + 1.0);
      el.style.setProperty("--w", (inW * (1 - outW)).toFixed(3));
      el.style.setProperty("--dir", (p < i + 0.5 ? 1 : -1).toString());
    });
    steps.forEach((el, i) => el.style.setProperty("--f", clamp01(p - i).toFixed(3)));
  };

  return {
    measure,
    frame(y: number, dt: number) {
      const target = clamp01((y - trackTop) / trackSpan) * CHAPTERS;
      if (P < 0) {
        P = target;
        write(P);
        return false;
      }
      const next = pace(P, target, dt, FWD, BACK);
      const moving = next !== P;
      if (moving) {
        P = next;
        write(P);
      }
      return moving || Math.abs(target - P) > 1e-4;
    },
  };
}

/** Desktop camera scene or phone pipeline scene for the current width; re-picks on resize. */
function createStory(root: HTMLElement) {
  const desktop = createScene(root);
  const phone = createPhoneScene(root);
  const mq = window.matchMedia("(max-width: 1023.98px)");
  let active = mq.matches ? phone : desktop;
  return {
    measure() {
      active = mq.matches ? phone : desktop;
      active.measure();
    },
    frame(y: number, dt: number) {
      return active.frame(y, dt);
    },
  };
}
