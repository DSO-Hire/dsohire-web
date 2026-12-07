/**
 * "Two sets of answers, one ring": the data behind the /practicefit scroll
 * story.
 *
 * Truth constraints (see lib/practice-fit/compute.ts):
 * - ONE engine makes ONE score per candidate and job from both sides'
 *   declared data. Never depict two facing scores.
 * - Weights below are the live v3 practice-track WEIGHTS for these dims.
 * - A dimension unanswered on either side is unscored and drops out of the
 *   denominator, so it never counts against anyone.
 * - Bucket cutoffs from lib/practice-fit/buckets.ts: 75+ is "Excellent fit".
 * - PracticeFit uses the navy ramp; DSOFit is the green one.
 *
 * The sample is a simplified weighted average over the answered rows: the
 * live engine also applies a coverage damp and deal-breaker caps, which
 * don't change this example's story. Score = 6640 / 73 = 91.
 */

export const CHAPTERS = 5;

export interface FitRow {
  key: string;
  /** Dimension label as the engine names it. */
  dim: string;
  weight: number;
  /** How closely the two answers agree, 0..100. null = skipped (unscored). */
  raw: number | null;
  candQ: string;
  candA: string;
  pracQ: string;
  pracA: string;
}

export const ROWS: FitRow[] = [
  { key: "location", dim: "Location", weight: 14, raw: 95, candQ: "Longest commute she’ll take", candA: "30 minutes", pracQ: "Where the chair is", pracA: "Cherry Creek, 18 min away" },
  { key: "role", dim: "Role", weight: 12, raw: 100, candQ: "Role she wants", candA: "Dental hygienist", pracQ: "The opening", pracA: "Dental hygienist" },
  { key: "comp", dim: "Compensation", weight: 10, raw: 85, candQ: "Her pay floor", candA: "$46 an hour", pracQ: "Pay range", pracA: "$45–$52 an hour" },
  { key: "pms", dim: "PMS fluency", weight: 9, raw: 100, candQ: "Software she knows", candA: "Dentrix, Eaglesoft", pracQ: "Software in the office", pracA: "Dentrix" },
  { key: "license", dim: "State licensure", weight: 8, raw: 100, candQ: "License", candA: "Colorado RDH", pracQ: "Required license", pracA: "Colorado RDH" },
  { key: "years", dim: "Years of experience", weight: 4, raw: 90, candQ: "Time in dental", candA: "6–10 years", pracQ: "Experience wanted", pracA: "3 years or more" },
  { key: "pace", dim: "Work pace", weight: 4, raw: 80, candQ: "Pace that suits her", candA: "Steady and balanced", pracQ: "Daily pace", pracA: "Steady, 8 patients a day" },
  { key: "autonomy", dim: "Autonomy", weight: 4, raw: 70, candQ: "How much autonomy", candA: "A balance", pracQ: "How hygiene runs", pracA: "Hygienists own their book" },
  { key: "mentor", dim: "Mentorship", weight: 4, raw: 60, candQ: "Mentorship", candA: "Occasional guidance", pracQ: "Clinical support", pracA: "Monthly peer review" },
  { key: "ce", dim: "Growth & CE", weight: 4, raw: 90, candQ: "Growth and CE", candA: "Matters a lot", pracQ: "CE support", pracA: "$1,500 a year" },
  { key: "patients", dim: "Patient population", weight: 3, raw: null, candQ: "Patients she enjoys", candA: "Families and kids", pracQ: "Patients served", pracA: "Not answered" },
];

export const SKIPPED = ROWS.findIndex((r) => r.raw === null);
export const W_ALL = ROWS.reduce((s, r) => s + r.weight, 0); // 76, shown before the drop
export const W_SCORED = ROWS.reduce((s, r) => s + (r.raw === null ? 0 : r.weight), 0); // 73
export const SCORE = Math.round(
  ROWS.reduce((s, r) => s + (r.raw === null ? 0 : r.weight * r.raw), 0) / W_SCORED,
); // 91

export const WHY = "An 18-minute commute, the exact role she wants, and she already runs Dentrix.";

/* World geometry (px). Both sheets share row positions, so every answer
   pair sits on one line and its hairline runs straight across. */
export const SHEET_W = 360;
export const WORLD_W = 1280;
export const ROW_TOP = 96;
export const ROW_H = 44;
export const SHEET_H = ROW_TOP + ROWS.length * ROW_H + 24;
export const WORLD_H = SHEET_H;
export const CX = WORLD_W / 2;
export const rowCY = (i: number) => ROW_TOP + i * ROW_H + ROW_H / 2;

/** The weighted bars, laid end to end, curl into a ring of this radius. */
export const RING_R = 150;
export const STRIP_L = 2 * Math.PI * RING_R;
export const RING_CY = 300;
export const STRIP_Y = RING_CY - RING_R;
export const BAR_W = 12;
const SEG_GAP = 4;

/** Timeline (P in chapters). */
export const T = {
  candType: { from: 0.1, step: 0.06, len: 0.12 },
  pracType: { from: 1.1, step: 0.06, len: 0.12 },
  // Chapter 2: the camera scans down the ledger as each pair connects.
  thread: { from: 2.08, step: 0.058, len: 0.12 },
  fill: { from: 2.13, step: 0.058, len: 0.14 },
  drop: { from: 3.38, to: 3.76 },
  sheetsOut: { from: 4.0, to: 4.2 },
  // Bars peel off one at a time, heaviest first, and slot into the strip.
  gather: { from: 4.03, step: 0.024, len: 0.15 },
  curl: { from: 4.4, to: 4.64 },
  // Then the fill sweeps the ring and the score adds up with it.
  sweep: { from: 4.64, to: 4.88 },
  chip: { from: 4.87, to: 4.92 },
  why: { from: 4.88, to: 4.99 },
  ringLabels: { from: 4.7, step: 0.03, len: 0.08 },
} as const;

export interface CamKey {
  at: number;
  fx: number;
  fy: number;
  zoom: number;
}
const MID_Y = WORLD_H / 2;
export const CAMERA: CamKey[] = [
  { at: 0, fx: SHEET_W / 2 + 10, fy: MID_Y - 40, zoom: 1.22 },
  { at: 0.9, fx: SHEET_W / 2 + 10, fy: MID_Y + 10, zoom: 1.3 },
  { at: 1.18, fx: WORLD_W - SHEET_W / 2 - 10, fy: MID_Y - 40, zoom: 1.22 },
  { at: 1.9, fx: WORLD_W - SHEET_W / 2 - 10, fy: MID_Y + 10, zoom: 1.3 },
  // Push in at the top of the ledger, then step down with the active pair:
  // one key per row, timed to that row's hairline.
  ...ROWS.slice(0, ROWS.length - 1).map((_, i) => ({
    at: 2.12 + i * 0.058,
    fx: CX,
    fy: rowCY(Math.max(i, 2)) + 24,
    zoom: 1.65,
  })),
  { at: 2.92, fx: CX, fy: MID_Y, zoom: 1.06 },
  { at: 3.08, fx: CX, fy: MID_Y, zoom: 1.08 },
  { at: 3.3, fx: CX, fy: rowCY(SKIPPED) - 30, zoom: 1.6 },
  { at: 3.82, fx: CX, fy: rowCY(SKIPPED) - 30, zoom: 1.6 },
  { at: 4.06, fx: CX, fy: MID_Y, zoom: 1 },
  { at: 4.66, fx: CX, fy: RING_CY + 30, zoom: 1.24 },
  { at: 5, fx: CX, fy: RING_CY + 30, zoom: 1.34 },
];

/** Strip start (s0) and length of bar i once laid end to end (scored weights). */
export function stripSpan(i: number) {
  let s0 = -STRIP_L / 2;
  for (let j = 0; j < i; j++) s0 += ROWS[j].raw === null ? 0 : (ROWS[j].weight / W_SCORED) * STRIP_L;
  return { s0, len: ROWS[i].raw === null ? 0 : (ROWS[i].weight / W_SCORED) * STRIP_L };
}

/**
 * One bar's polyline for a given state.
 * - wTot: weight total the bar lengths are normalised over (76 -> 73 at the drop)
 * - gather: 0 = sitting on its row, 1 = in place on the strip
 * - curl: 0 = straight strip, 1 = closed ring
 * - u0..u1: the slice of the bar to draw (0..1 of its length)
 * - wScale: shrinks this bar alone (the skipped row drops out)
 */
export function barPoints(i: number, wTot: number, gather: number, curl: number, u0: number, u1: number, wScale = 1, n = 18): string {
  const r = ROWS[i];
  const len = (r.weight / wTot) * STRIP_L * wScale;
  // Strip offset: bars laid end to end in row order, skipped bar has zero width by then.
  let s0 = -STRIP_L / 2;
  for (let j = 0; j < i; j++) s0 += (ROWS[j].weight / wTot) * STRIP_L * (ROWS[j].raw === null ? 0 : 1);
  const gap = Math.min(SEG_GAP, len / 4);
  const a = s0 + gap / 2;
  const b = s0 + len - gap / 2;
  const rowLen = Math.max(0, len - gap);
  const rowX0 = CX - rowLen / 2;
  const ry = rowCY(i);
  const k = Math.max(curl, 1e-4);
  const R = STRIP_L / (2 * Math.PI * k);
  let d = "";
  for (let p = 0; p <= n; p++) {
    const u = u0 + ((u1 - u0) * p) / n;
    // row position
    const rx = rowX0 + u * rowLen;
    // strip/curl position
    const s = a + u * (b - a);
    const th = s / R;
    const sx = CX + R * Math.sin(th);
    const sy = STRIP_Y + R * (1 - Math.cos(th));
    const x = rx + (sx - rx) * gather;
    const y = ry + (sy - ry) * gather;
    d += `${p ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

export const CHAPTER_COPY = [
  {
    title: "It starts with her answers.",
    body: "A hygienist takes the PracticeFit assessment once: how far she’ll drive, her pay floor, the software she knows, how she likes to work. Every opening on the board is scored against it.",
  },
  {
    title: "Then the practice answers too.",
    body: "The practice fills in the same ground from its side: where the chair is, what it pays, how the office runs day to day.",
  },
  {
    title: "Every answer meets its match.",
    body: "Each pair is compared. A bar’s length is how much that factor counts for this role. Its fill is how closely the two answers agree.",
  },
  {
    title: "A skipped question counts against no one.",
    body: "The practice left patient population blank, so it drops out of the math entirely. The score is built only from what both sides answered.",
  },
  {
    title: "One score, built from both sides.",
    body: "Each factor adds its share. She sees the same 91 on the job post that the practice sees on her application, with the reasons spelled out.",
  },
] as const;

/** The heaviest factors get hairline labels on the closed ring. */
export const RING_LABELED = 4;
export function ringLabel(i: number) {
  let s0 = -STRIP_L / 2;
  for (let j = 0; j < i; j++) s0 += (ROWS[j].weight / W_SCORED) * STRIP_L;
  const mid = s0 + ((ROWS[i].weight / W_SCORED) * STRIP_L) / 2;
  const th = mid / RING_R;
  const at = (r: number) => ({ x: CX + r * Math.sin(th), y: RING_CY - r * Math.cos(th) });
  return { a: at(RING_R + BAR_W / 2 + 4), b: at(RING_R + 44), right: Math.sin(th) >= 0 };
}

/* ── Phone composition (below 1024px), 2026-12-07 ──
   Not the desktop scene cropped by a camera: a phone-native match sheet
   (Factor · Her answer · The practice) that fills the screen, so both sides
   of every pair are on one line and legible. Short factor names keep the
   first column to one line at the 18px root. */
export const PHONE_DIM: Record<string, string> = {
  location: "Location",
  role: "Role",
  comp: "Pay",
  pms: "Software",
  license: "License",
  years: "Experience",
  pace: "Pace",
  autonomy: "Autonomy",
  mentor: "Mentorship",
  ce: "Growth & CE",
  patients: "Patients",
};
/** Heaviest weight: phone bar lengths are drawn relative to it. */
export const W_MAX = Math.max(...ROWS.map((r) => r.weight));

/** Phone timeline (P in chapters). Typing + fill reuse T. */
export const TP = {
  // Column header emphasis: hers in chapter 1, the practice's in chapter 2.
  candHead: { from: 0.02, to: 0.1, outFrom: 0.95, outTo: 1.05 },
  pracHead: { from: 1.02, to: 1.1, outFrom: 1.95, outTo: 2.05 },
  meta: { from: 2.1, step: 0.058, len: 0.1 },
  // Chapter 5: the sheet steps back, the ring draws itself segment by
  // segment (heaviest first in row order), then the fill sweeps it.
  sheetOut: { from: 4.0, to: 4.22 },
  ringIn: { from: 4.12, step: 0.032, len: 0.12 },
  center: { from: 4.5, to: 4.58 },
} as const;
