"use client";

/**
 * FitStory: the /practicefit scroll story ("Two sets of answers, one ring").
 *
 * The object is the match itself: the candidate's assessment sheet on the left,
 * the practice's profile on the right, one row per factor so every answer
 * pair sits on the same line.
 *   1. Her answers type out (camera close on her sheet).
 *   2. The practice's answers type out (camera glides across).
 *   3. Pull back: a hairline joins each pair and a bar fills between them.
 *      Bar length = the factor's live weight; fill = how well they agree.
 *   4. The practice skipped one question; its bar drops out and the rest
 *      re-normalise to close the gap.
 *   5. The bars lift off their rows, line up end to end and curl into one
 *      ring. The score counts up inside it, with the reason line.
 *
 * Layout and engine mirror one-chair-story.tsx: stacked chapters with
 * finished snapshots for reduced motion / no JS; a pinned stage under
 * html.ocs-live, driven by the shared scroll loop, paced to 1.6s per chapter
 * forward and 0.45s back. Desktop (>= 1024px): caption band above a
 * full-width stage with a camera over two sheets. Phones (< 1024px,
 * 2026-12-07): their own object, a three-column match sheet that fills the
 * screen (PhoneStage + createPhoneScene). The camera crop of the desktop
 * scene it replaces left text tiny and never showed both sides at once.
 */

import { useEffect, useRef } from "react";
import { PracticeFitMark } from "@/components/practice-fit/brand/practice-fit-mark";
import { PracticeFitWordmark } from "@/components/practice-fit/brand/practice-fit-wordmark";
import { subscribeScene, ensureSceneLive, range, settle, pace, clamp01 } from "@/components/marketing/scroll/scroll-loop";
import { cn } from "@/lib/utils";
import {
  BAR_W,
  CAMERA,
  CHAPTERS,
  CHAPTER_COPY,
  CX,
  RING_CY,
  RING_R,
  ROWS,
  ROW_H,
  ROW_TOP,
  SCORE,
  SHEET_H,
  SHEET_W,
  SKIPPED,
  T,
  WHY,
  WORLD_H,
  WORLD_W,
  W_ALL,
  W_SCORED,
  RING_LABELED,
  STRIP_L,
  PHONE_DIM,
  TP,
  W_MAX,
  barPoints,
  ringLabel,
  rowCY,
  stripSpan,
} from "./data";

const FWD = 1 / 1.6;
const BACK = 1 / 0.45;

/* ── Sheets ── */

function Sheet({ side, typed = true }: { side: "cand" | "prac"; typed?: boolean }) {
  const cand = side === "cand";
  return (
    <div className="h-full bg-card border border-[var(--rule-strong)] flex flex-col">
      <div className="px-5 flex flex-col justify-center border-b border-[var(--rule)]" style={{ height: ROW_TOP - 12 }}>
        {cand ? (
          <>
            <PracticeFitWordmark className="h-4 w-auto self-start" />
            <div className="mt-1.5 text-xs text-slate-meta">Assessment · Dental hygienist</div>
          </>
        ) : (
          <>
            <div className="text-sm font-bold text-ink">Practice profile</div>
            <div className="mt-0.5 text-xs text-slate-meta">Multi-location group · Cherry Creek office</div>
          </>
        )}
      </div>
      <ol className="pt-3">
        {ROWS.map((r, i) => {
          const skipped = !cand && r.raw === null;
          return (
            <li
              key={r.key}
              data-row={i}
              className="pfs-row px-5 flex flex-col justify-center items-start border-b border-[var(--rule)] last:border-b-0"
              style={{ height: ROW_H }}
            >
              <span className="text-2xs text-slate-meta leading-tight">{cand ? r.candQ : r.pracQ}</span>
              <span
                data-type={`${side}-${i}`}
                data-full={cand ? r.candA : r.pracA}
                className={cn("text-sm font-semibold leading-snug min-h-5", skipped ? "text-slate-meta font-normal" : "text-ink")}
              >
                {typed ? (cand ? r.candA : r.pracA) : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ── Ring (static, for the stacked snapshot) ── */

function StaticRing() {
  const pad = 40;
  const vb = `${CX - RING_R - pad} ${RING_CY - RING_R - pad} ${(RING_R + pad) * 2} ${(RING_R + pad) * 2}`;
  return (
    <div className="relative mx-auto w-full max-w-[320px] aspect-square">
      <svg viewBox={vb} className="absolute inset-0 w-full h-full" aria-hidden>
        {ROWS.map((r, i) =>
          r.raw === null ? null : (
            <g key={r.key}>
              <path d={barPoints(i, W_SCORED, 1, 1, 0, 1)} className="stroke-[var(--rule-strong)]" strokeWidth={BAR_W} fill="none" />
              <path d={barPoints(i, W_SCORED, 1, 1, 0, r.raw / 100)} className="stroke-ink" strokeWidth={BAR_W} fill="none" />
            </g>
          ),
        )}
      </svg>
      <ScoreCenter className="absolute inset-0" />
    </div>
  );
}

function ScoreCenter({ className, live = false }: { className?: string; live?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", className)}>
      <span data-score className="text-6xl font-extrabold tracking-[-0.04em] text-ink tabular leading-none">
        {live ? 0 : SCORE}
      </span>
      <span data-chip className="mt-3 inline-flex items-center gap-1.5 bg-ink text-ivory px-2.5 py-1 text-xs font-semibold">
        <PracticeFitMark className="h-3 w-3" />
        Excellent fit
      </span>
    </div>
  );
}

/* ── Stacked snapshots ── */

function LedgerRow({ i, dropped = false }: { i: number; dropped?: boolean }) {
  const r = ROWS[i];
  const skipped = r.raw === null;
  return (
    <li className={cn("py-3 border-b border-[var(--rule)]", dropped && "opacity-60")}>
      <div className="flex items-baseline justify-between gap-3 text-2xs">
        <span className="font-semibold text-ink">{r.dim}</span>
        <span className="text-slate-meta tabular">{skipped ? "Drops out" : `Weight ${r.weight}`}</span>
      </div>
      <div className="mt-1.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
        <span className="text-slate-body truncate">{r.candA}</span>
        <span className="block h-px w-6 bg-heritage" />
        <span className={cn("truncate text-right", skipped ? "text-slate-meta" : "text-slate-body")}>{r.pracA}</span>
      </div>
      <div className="mt-2 h-2 bg-[var(--rule)]" style={{ width: `${(r.weight / 14) * 100}%` }}>
        {!skipped && <div className="h-full bg-ink" style={{ width: `${r.raw}%` }} />}
      </div>
    </li>
  );
}

function Snapshot({ chapter }: { chapter: number }) {
  let body: React.ReactNode;
  if (chapter === 0) body = <div className="max-w-[380px]" style={{ height: SHEET_H }}><Sheet side="cand" /></div>;
  else if (chapter === 1) body = <div className="max-w-[380px]" style={{ height: SHEET_H }}><Sheet side="prac" /></div>;
  else if (chapter === 2)
    body = (
      <ol className="bg-card border border-[var(--rule)] px-4">
        {ROWS.slice(0, 6).map((_, i) => (
          <LedgerRow key={i} i={i} />
        ))}
        <li className="py-2.5 text-2xs text-slate-meta">and {ROWS.length - 6} more factors</li>
      </ol>
    );
  else if (chapter === 3)
    body = (
      <ol className="bg-card border border-[var(--rule)] px-4">
        <LedgerRow i={SKIPPED - 1} />
        <LedgerRow i={SKIPPED} dropped />
      </ol>
    );
  else
    body = (
      <div className="bg-card border border-[var(--rule)] px-6 py-8">
        <StaticRing />
        <p className="mt-6 text-sm text-slate-body text-center text-pretty">{WHY}</p>
      </div>
    );
  return (
    <div className="ocs-snap" aria-hidden>
      {body}
    </div>
  );
}


/* ── Phone stage (< 1024px) ── */

function PhoneStage() {
  const pad = 26;
  const vb = `${CX - RING_R - pad} ${RING_CY - RING_R - pad} ${(RING_R + pad) * 2} ${(RING_R + pad) * 2}`;
  return (
    <div className="pfm" aria-hidden>
      <div className="pfm-sheet">
        <div className="pfm-head">
          <span className="pfm-h pfm-h-dim">Factor</span>
          <span className="pfm-h" data-phead="cand">
            Her answers
          </span>
          <span className="pfm-h" data-phead="prac">
            The practice
          </span>
        </div>
        <ol className="pfm-rows">
          {ROWS.map((r, i) => {
            const skipped = r.raw === null;
            return (
              <li key={r.key} className="pfm-row" data-prow={i}>
                <span className="pfm-dim">
                  <span className="pfm-dim-name">{PHONE_DIM[r.key] ?? r.dim}</span>
                  <span className="pfm-meta" data-pmeta={i}>
                    {skipped ? "Skipped" : `${r.raw}% match`}
                  </span>
                </span>
                <span className="pfm-ans" data-ptype={`cand-${i}`} data-full={r.candA} />
                <span className={cn("pfm-ans", skipped && "pfm-ans-skip")} data-ptype={`prac-${i}`} data-full={r.pracA} />
                <span className="pfm-bar" style={{ width: `calc(var(--ans-w) * ${(r.weight / W_MAX).toFixed(4)})` }}>
                  {!skipped && <span className="pfm-fill" style={{ transform: `scaleX(calc(var(--f, 0) * ${(r.raw! / 100).toFixed(2)}))` }} />}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="pfm-readout" data-preadout>
          11 of 11 factors scored · weight {W_ALL}
        </p>
      </div>
      <div className="pfm-finale">
        <div className="pfm-ring">
          <svg viewBox={vb} className="absolute inset-0 w-full h-full">
            {ROWS.map((r, i) =>
              r.raw === null ? null : (
                <g key={r.key}>
                  <path data-pring-track={i} className="pfs-track" strokeWidth={BAR_W} fill="none" />
                  <path data-pring-fill={i} className="pfs-fill" strokeWidth={BAR_W} fill="none" />
                </g>
              ),
            )}
          </svg>
          <ScoreCenter live className="pfm-center absolute inset-0" />
        </div>
        <p className="pfm-why">
          <span data-pwhy data-full={WHY} />
        </p>
      </div>
    </div>
  );
}

/* ── Component ── */

export function FitStory() {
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
    <section ref={rootRef} className="ocs pfs" aria-labelledby="pfs-title" style={{ "--n": CHAPTERS } as React.CSSProperties}>
      <div className="ocs-track">
        <div className="ocs-sticky">
          <div className="ocs-captions">
            <div className="ocs-head">
              <h2 id="pfs-title" className="sr-only">
                How PracticeFit scores a match
              </h2>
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
                    <p className="mt-4 text-base sm:text-lg text-slate-body leading-relaxed text-pretty max-w-[40rem]">{ch.body}</p>
                  </div>
                  <Snapshot chapter={i} />
                </li>
              ))}
            </ol>
          </div>

          <div className="ocs-frame pfs-frame" aria-hidden>
            <div className="ocs-cam pfs-world" style={{ width: WORLD_W, height: WORLD_H }}>
              <div className="pfs-sheet" data-sheet="cand" style={{ left: 0, top: 0, width: SHEET_W, height: SHEET_H }}>
                <Sheet side="cand" typed={false} />
              </div>
              <div className="pfs-sheet" data-sheet="prac" style={{ left: WORLD_W - SHEET_W, top: 0, width: SHEET_W, height: SHEET_H }}>
                <Sheet side="prac" typed={false} />
              </div>
              <svg className="pfs-svg" width={WORLD_W} height={WORLD_H} viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}>
                <g className="pfs-threads">
                  {ROWS.map((r, i) => (
                    <line
                      key={r.key}
                      data-thread={i}
                      x1={SHEET_W}
                      y1={rowCY(i)}
                      x2={r.raw === null ? CX - 70 : WORLD_W - SHEET_W}
                      y2={rowCY(i)}
                      pathLength={1}
                      className={r.raw === null ? "pfs-thread pfs-thread-skip" : "pfs-thread"}
                    />
                  ))}
                </g>
                {ROWS.map((r, i) => (
                  <g key={r.key} data-bar={i} className="pfs-bar">
                    <path data-track className={r.raw === null ? "pfs-track pfs-track-skip" : "pfs-track"} strokeWidth={BAR_W} fill="none" />
                    {r.raw !== null && <path data-fill className="pfs-fill" strokeWidth={BAR_W} fill="none" />}
                  </g>
                ))}
                <g className="pfs-ringlines">
                  {ROWS.slice(0, RING_LABELED).map((r, i) => {
                    const l = ringLabel(i);
                    return <line key={r.key} data-ringline={i} x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} pathLength={1} />;
                  })}
                </g>
              </svg>
              {ROWS.slice(0, RING_LABELED).map((r, i) => {
                const l = ringLabel(i);
                return (
                  <span
                    key={r.key}
                    data-ringlabel={i}
                    className="pfs-ringlabel"
                    style={{ left: l.b.x + (l.right ? 8 : -8), top: l.b.y, transform: `translate(${l.right ? "0" : "-100%"}, -50%)` }}
                  >
                    {r.dim} <span className="text-slate-meta">· weight {r.weight}</span>
                  </span>
                );
              })}
              {ROWS.map((r, i) => (
                <span key={r.key} data-barlabel={i} className="pfs-barlabel" style={{ left: CX, top: rowCY(i) - 9 }}>
                  {r.dim} <span className="text-slate-meta">· {r.raw === null ? "skipped" : r.weight}</span>
                </span>
              ))}
              {ROWS.map((r, i) =>
                r.raw === null ? null : (
                  <span key={r.key} data-agree={i} className="pfs-agree" style={{ left: CX + 102, top: rowCY(i) }}>
                    0
                  </span>
                ),
              )}
              <p data-readout className="pfs-readout" style={{ left: CX + 30 - 160, top: SHEET_H - 26, width: 320 }}>
                11 of 11 factors scored · weight 76
              </p>
              <div className="pfs-center" style={{ left: CX - RING_R, top: RING_CY - RING_R, width: RING_R * 2, height: RING_R * 2 }}>
                <ScoreCenter live className="h-full" />
              </div>
              <p className="pfs-why" style={{ left: CX - 190, top: RING_CY + RING_R + 52, width: 380 }}>
                <span data-why data-full={WHY} />
              </p>
            </div>
          </div>
          <PhoneStage />
        </div>
      </div>
      <p className="ocs-footnote text-2xs text-slate-meta">
        Sample match. Weights are PracticeFit’s live practice-track weights; the live score also accounts for how much of the profile both sides have filled in.
      </p>
    </section>
  );
}

/* ═══════════════════════════════════════════════════════
   Scene engine
═══════════════════════════════════════════════════════ */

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
  return { fx: a.fx + (b.fx - a.fx) * t, fy: a.fy + (b.fy - a.fy) * t, zoom: a.zoom + (b.zoom - a.zoom) * t };
}

function createScene(root: HTMLElement) {
  const q = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const track = q<HTMLElement>(".ocs-track");
  const frameEl = q<HTMLElement>(".pfs-frame");
  const world = q<HTMLElement>(".pfs-world");
  const sheets = Array.from(frameEl.querySelectorAll<HTMLElement>(".pfs-sheet"));
  const threadsG = q<SVGGElement>(".pfs-threads");
  const threads = ROWS.map((_, i) => q<SVGLineElement>(`[data-thread="${i}"]`));
  const bars = ROWS.map((_, i) => ({
    g: q<SVGGElement>(`[data-bar="${i}"]`),
    track: q<SVGPathElement>(`[data-bar="${i}"] [data-track]`),
    fill: frameEl.querySelector<SVGPathElement>(`[data-bar="${i}"] [data-fill]`),
    label: q<HTMLElement>(`[data-barlabel="${i}"]`),
    agree: frameEl.querySelector<HTMLElement>(`[data-agree="${i}"]`),
    shown: -1,
  }));
  // Sheet rows on both sides, by row index, for the active-pair highlight.
  const rowEls = ROWS.map((_, i) => Array.from(frameEl.querySelectorAll<HTMLElement>(`.pfs-sheet [data-row="${i}"]`)));
  const readout = q<HTMLElement>("[data-readout]");
  let lastReadout = "";
  const typers = Array.from(frameEl.querySelectorAll<HTMLElement>("[data-type]")).map((el) => {
    const [side, idx] = (el.dataset.type ?? "").split("-");
    const i = Number(idx);
    const t = side === "cand" ? T.candType : T.pracType;
    const from = t.from + i * t.step;
    return { el, full: el.dataset.full ?? "", from, to: from + t.len, shown: -1 };
  });
  const center = q<HTMLElement>(".pfs-center");
  const scoreEl = center.querySelector<HTMLElement>("[data-score]")!;
  const chipEl = center.querySelector<HTMLElement>("[data-chip]")!;
  const whyEl = q<HTMLElement>("[data-why]");
  const ringLines = ROWS.slice(0, RING_LABELED).map((_, i) => q<SVGLineElement>(`[data-ringline="${i}"]`));
  const ringLabels = ROWS.slice(0, RING_LABELED).map((_, i) => q<HTMLElement>(`[data-ringlabel="${i}"]`));
  const chapters = Array.from(root.querySelectorAll<HTMLElement>(".ocs-chapter"));
  const steps = Array.from(root.querySelectorAll<HTMLElement>(".ocs-step > span"));

  let trackTop = 0;
  let trackSpan = 1;
  let fw = 0;
  let fh = 0;
  let fit = 1;
  let P = -1;
  let lastScore = -1;
  let lastWhy = -1;

  const measure = () => {
    trackTop = track.getBoundingClientRect().top + window.scrollY;
    trackSpan = Math.max(1, track.offsetHeight - window.innerHeight);
    fw = frameEl.clientWidth;
    fh = frameEl.clientHeight;
    fit = Math.min((fw - 48) / WORLD_W, (fh - 32) / WORLD_H);
    P = -1;
  };

  const write = (p: number) => {
    const k = camAt(p);
    const s = fit * k.zoom;
    world.style.setProperty("--tx", (fw / 2 - k.fx * s).toFixed(2));
    world.style.setProperty("--ty", (fh / 2 - k.fy * s).toFixed(2));
    world.style.setProperty("--s", s.toFixed(4));

    // Typing
    for (const t of typers) {
      const n = Math.round(t.full.length * range(p, t.from, t.to));
      if (n !== t.shown) {
        t.el.textContent = t.full.slice(0, n);
        t.shown = n;
      }
    }

    const out = range(p, T.sheetsOut.from, T.sheetsOut.to);
    for (const sh of sheets) sh.style.opacity = (1 - out * 0.92).toFixed(3);
    threadsG.style.opacity = (1 - out).toFixed(3);

    const drop = settle(range(p, T.drop.from, T.drop.to));
    const wTot = W_SCORED + (W_ALL - W_SCORED) * (1 - drop);
    const c = settle(range(p, T.curl.from, T.curl.to));
    // The sweep runs along the strip (now the ring) from one end to the other.
    const sweepPos = -STRIP_L / 2 + STRIP_L * settle(range(p, T.sweep.from, T.sweep.to));
    const sweeping = p >= T.sweep.from;
    let sum = 0;

    ROWS.forEach((r, i) => {
      const tFrom = T.thread.from + i * T.thread.step;
      const th = range(p, tFrom, tFrom + T.thread.len);
      threads[i].style.strokeDashoffset = (1 - settle(th)).toFixed(3);
      const f = settle(range(p, T.fill.from + i * T.fill.step, T.fill.from + i * T.fill.step + T.fill.len));
      const gFrom = T.gather.from + i * T.gather.step;
      const g = settle(range(p, gFrom, gFrom + T.gather.len));
      const b = bars[i];
      const skipped = r.raw === null;
      const scale = skipped ? 1 - drop : 1;
      const appear = clamp01(f * 3);
      b.g.style.opacity = (appear * scale).toFixed(3);

      // Fill: grows on its row, empties as the bar peels away, then the
      // ring sweep refills it in order.
      let frac = 0;
      if (r.raw !== null) {
        if (sweeping) {
          const sp = stripSpan(i);
          const seg = clamp01((sweepPos - sp.s0) / Math.max(1, sp.len));
          frac = (r.raw / 100) * seg;
          sum += r.weight * r.raw * seg;
        } else {
          frac = (r.raw / 100) * f * (1 - g);
        }
      }
      if (appear > 0 && scale > 0.001) {
        b.track.setAttribute("d", barPoints(i, wTot, g, c, 0, 1, scale));
        if (b.fill) b.fill.setAttribute("d", barPoints(i, wTot, g, c, 0, Math.max(0.0001, frac), scale));
      }
      const onRow = 1 - clamp01(g * 2.5);
      b.label.style.opacity = (appear * onRow * scale).toFixed(3);
      if (b.agree && r.raw !== null) {
        b.agree.style.opacity = (appear * onRow).toFixed(3);
        const n = Math.round(r.raw * f);
        if (n !== b.shown) {
          b.agree.textContent = `${n}%`;
          b.shown = n;
        }
      }

      // Active pair: both sheet rows tint while their hairline draws; the
      // skipped row lights up again for its chapter.
      let hl = range(p, tFrom - 0.02, tFrom + 0.05) * (1 - range(p, tFrom + 0.16, tFrom + 0.26));
      if (skipped) hl = Math.max(hl, range(p, 3.22, 3.32) * (1 - range(p, 3.8, 3.92)));
      for (const el of rowEls[i]) el.style.setProperty("--hl", hl.toFixed(3));
    });

    // Denominator readout: the skipped factor leaves the total weight.
    readout.style.opacity = (range(p, 2.02, 2.1) * (1 - range(p, T.sheetsOut.from, T.sheetsOut.to))).toFixed(3);
    const ro = drop > 0.5
      ? `10 of 11 factors scored · weight ${W_SCORED}`
      : `11 of 11 factors scored · weight ${W_ALL}`;
    if (ro !== lastReadout) {
      readout.textContent = ro;
      lastReadout = ro;
    }

    // Score climbs with the sweep, segment by segment, to the weighted total.
    center.style.opacity = range(p, T.curl.to - 0.06, T.curl.to).toFixed(3);
    const sc = Math.round(sum / W_SCORED);
    if (sc !== lastScore) {
      scoreEl.textContent = String(sc);
      lastScore = sc;
    }
    chipEl.style.opacity = range(p, T.chip.from, T.chip.to).toFixed(3);
    const wn = Math.round(WHY.length * range(p, T.why.from, T.why.to));
    if (wn !== lastWhy) {
      whyEl.textContent = WHY.slice(0, wn);
      lastWhy = wn;
    }

    ringLines.forEach((ln, i) => {
      const a = range(p, T.ringLabels.from + i * T.ringLabels.step, T.ringLabels.from + i * T.ringLabels.step + T.ringLabels.len);
      ln.style.strokeDashoffset = (1 - settle(a)).toFixed(3);
      ringLabels[i].style.opacity = clamp01(a * 1.5 - 0.5).toFixed(3);
    });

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

/* ── Phone scene (< 1024px) ──
   Same timeline as desktop (typing T.candType/T.pracType, fill T.fill, drop
   T.drop, sweep T.sweep) acting on the match sheet instead of a camera. JS
   writes text and custom properties only; CSS does the drawing. */

function createPhoneScene(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>(".pfm")!;
  const q = <T extends Element>(s: string) => stage.querySelector<T>(s)!;
  const track = root.querySelector<HTMLElement>(".ocs-track")!;
  const sheet = q<HTMLElement>(".pfm-sheet");
  const finale = q<HTMLElement>(".pfm-finale");
  const headCand = q<HTMLElement>('[data-phead="cand"]');
  const headPrac = q<HTMLElement>('[data-phead="prac"]');
  const rows = ROWS.map((_, i) => q<HTMLElement>(`[data-prow="${i}"]`));
  const metas = ROWS.map((_, i) => q<HTMLElement>(`[data-pmeta="${i}"]`));
  const typers = Array.from(stage.querySelectorAll<HTMLElement>("[data-ptype]")).map((el) => {
    const [side, idx] = (el.dataset.ptype ?? "").split("-");
    const t = side === "cand" ? T.candType : T.pracType;
    const from = t.from + Number(idx) * t.step;
    return { el, full: el.dataset.full ?? "", from, to: from + t.len, shown: -1 };
  });
  const readout = q<HTMLElement>("[data-preadout]");
  const ring = ROWS.map((r, i) =>
    r.raw === null
      ? null
      : { track: q<SVGPathElement>(`[data-pring-track="${i}"]`), fill: q<SVGPathElement>(`[data-pring-fill="${i}"]`) },
  );
  const center = q<HTMLElement>(".pfm-center");
  const scoreEl = center.querySelector<HTMLElement>("[data-score]")!;
  const chipEl = center.querySelector<HTMLElement>("[data-chip]")!;
  const whyEl = q<HTMLElement>("[data-pwhy]");
  const chapters = Array.from(root.querySelectorAll<HTMLElement>(".ocs-chapter"));
  const steps = Array.from(root.querySelectorAll<HTMLElement>(".ocs-step > span"));

  // Ring draw order: row order (matches the desktop strip), skipped excluded.
  const ringOrder = ROWS.map((r, i) => (r.raw === null ? -1 : i)).filter((i) => i >= 0);

  let trackTop = 0;
  let trackSpan = 1;
  let P = -1;
  let lastReadout = "";
  let lastScore = -1;
  let lastWhy = -1;

  const measure = () => {
    trackTop = track.getBoundingClientRect().top + window.scrollY;
    trackSpan = Math.max(1, track.offsetHeight - window.innerHeight);
    P = -1;
  };

  const write = (p: number) => {
    // Column emphasis: whose answers are being filled in right now.
    headCand.style.setProperty("--on", (range(p, TP.candHead.from, TP.candHead.to) * (1 - range(p, TP.candHead.outFrom, TP.candHead.outTo))).toFixed(3));
    headPrac.style.setProperty("--on", (range(p, TP.pracHead.from, TP.pracHead.to) * (1 - range(p, TP.pracHead.outFrom, TP.pracHead.outTo))).toFixed(3));

    for (const t of typers) {
      const n = Math.round(t.full.length * range(p, t.from, t.to));
      if (n !== t.shown) {
        t.el.textContent = t.full.slice(0, n);
        t.shown = n;
      }
    }

    const drop = settle(range(p, T.drop.from, T.drop.to));
    ROWS.forEach((r, i) => {
      const f = settle(range(p, T.fill.from + i * T.fill.step, T.fill.from + i * T.fill.step + T.fill.len));
      const m = range(p, TP.meta.from + i * TP.meta.step, TP.meta.from + i * TP.meta.step + TP.meta.len);
      const row = rows[i];
      row.style.setProperty("--f", f.toFixed(3));
      row.style.setProperty("--bar", clamp01(f * 3).toFixed(3));
      metas[i].style.opacity = m.toFixed(3);
      // Active pair: tint while its bar fills; the skipped row lights again
      // for its chapter, then folds away.
      const tFrom = T.fill.from + i * T.fill.step;
      let hl = range(p, tFrom - 0.02, tFrom + 0.05) * (1 - range(p, tFrom + 0.16, tFrom + 0.26));
      if (r.raw === null) {
        hl = Math.max(hl, range(p, 3.22, 3.32) * (1 - range(p, 3.8, 3.92)));
        row.style.setProperty("--gone", drop.toFixed(3));
      }
      row.style.setProperty("--hl", hl.toFixed(3));
    });

    readout.style.opacity = range(p, 2.02, 2.1).toFixed(3);
    const ro = drop > 0.5 ? `10 of 11 factors scored · weight ${W_SCORED}` : `11 of 11 factors scored · weight ${W_ALL}`;
    if (ro !== lastReadout) {
      readout.textContent = ro;
      lastReadout = ro;
    }

    // Chapter 5: the sheet steps back; the ring draws itself, then fills.
    const out = settle(range(p, TP.sheetOut.from, TP.sheetOut.to));
    sheet.style.setProperty("--out", out.toFixed(3));
    finale.style.setProperty("--in", range(p, TP.sheetOut.from + 0.08, TP.sheetOut.to + 0.06).toFixed(3));

    const sweepPos = -STRIP_L / 2 + STRIP_L * settle(range(p, T.sweep.from, T.sweep.to));
    const sweeping = p >= T.sweep.from;
    let sum = 0;
    ringOrder.forEach((i, k) => {
      const seg = ring[i]!;
      const a = settle(range(p, TP.ringIn.from + k * TP.ringIn.step, TP.ringIn.from + k * TP.ringIn.step + TP.ringIn.len));
      seg.track.setAttribute("d", a > 0 ? barPoints(i, W_SCORED, 1, 1, 0, Math.max(0.0001, a)) : "");
      let frac = 0;
      if (sweeping) {
        const sp = stripSpan(i);
        const cover = clamp01((sweepPos - sp.s0) / Math.max(1, sp.len));
        frac = (ROWS[i].raw! / 100) * cover;
        sum += ROWS[i].weight * ROWS[i].raw! * cover;
      }
      seg.fill.setAttribute("d", frac > 0 ? barPoints(i, W_SCORED, 1, 1, 0, frac) : "");
    });

    center.style.opacity = range(p, TP.center.from, TP.center.to).toFixed(3);
    const sc = Math.round(sum / W_SCORED);
    if (sc !== lastScore) {
      scoreEl.textContent = String(sc);
      lastScore = sc;
    }
    chipEl.style.opacity = range(p, T.chip.from, T.chip.to).toFixed(3);
    const wn = Math.round(WHY.length * range(p, T.why.from, T.why.to));
    if (wn !== lastWhy) {
      whyEl.textContent = WHY.slice(0, wn);
      lastWhy = wn;
    }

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

/** Picks the desktop or phone scene for the current width; re-picks on resize. */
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
