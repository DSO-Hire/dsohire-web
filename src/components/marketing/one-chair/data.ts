/**
 * "One chair, filled": the data behind the /for-dental-groups scroll story.
 *
 * One object (a hiring board for one hygiene opening) changes as the reader
 * scrolls. Everything here is sample data shaped like the real employer
 * board (src/app/employer/(app)/jobs/[id]/applications): the same stage
 * names, PracticeFit bucket labels, days-in-stage pill and comment count.
 *
 * Time is measured in chapters: P runs 0..CHAPTERS, chapter k is [k, k+1].
 *
 * Fee figures are from /research/dental-staffing-agency-costs-2026: BLS May
 * 2025 median hygienist wage $98,100; one dental agency's published rate
 * card of 20 to 30% of first-year salary = about $19,600 to $29,400.
 */
import type { FitBucket } from "@/lib/practice-fit/types";

export const CHAPTERS = 5;

/* Board geometry, in board-local px. Cards are absolutely positioned on
   these slots in the scroll scene, so every card shares one height. */
export const BOARD = {
  pad: 16,
  colW: 184,
  gap: 12,
  header: 72,
  colHead: 36,
  cardH: 92,
  cardGap: 8,
  slots: 5,
} as const;
export const BOARD_W = BOARD.pad * 2 + BOARD.colW * 5 + BOARD.gap * 4; // 1000
export const SLOT_TOP = BOARD.header + BOARD.pad + BOARD.colHead + BOARD.cardGap;
export const BOARD_H = SLOT_TOP + BOARD.slots * (BOARD.cardH + BOARD.cardGap) + 40;

/** The receipt sits beside the board; the camera glides to it at the hire. */
export const RECEIPT = { x: BOARD_W + 72, y: 30, w: 380, h: 540 } as const;

export const slotX = (col: number) => BOARD.pad + col * (BOARD.colW + BOARD.gap);
export const slotY = (slot: number) => SLOT_TOP + slot * (BOARD.cardH + BOARD.cardGap);

export const STAGES = ["New", "Screening", "Interview", "Offer", "Hired"] as const;
/** Same stage tints as KIND_DEFAULT_COLORS in src/lib/applications/stages.ts. */
export const STAGE_TONE = [
  { bg: "bg-stage-stone/10", text: "text-stage-stone", dot: "bg-stage-stone" },
  { bg: "bg-stage-mist/10", text: "text-stage-mist", dot: "bg-stage-mist" },
  { bg: "bg-stage-navy/10", text: "text-stage-navy", dot: "bg-stage-navy" },
  { bg: "bg-stage-bronze/10", text: "text-stage-bronze", dot: "bg-stage-bronze" },
  { bg: "bg-heritage/10", text: "text-heritage-deep", dot: "bg-heritage" },
] as const;

/** Applicants in New that the board summarises as "+9 more". */
export const HIDDEN_NEW = 9;

/** A move: travel to (col, slot) during [from, at]. The first waypoint is the arrival. */
export interface Waypoint {
  from: number;
  at: number;
  col: number;
  slot: number;
}

export interface StoryCard {
  id: string;
  name: string;
  years: number;
  bucket: FitBucket;
  fitLabel: string;
  license: string;
  days: number;
  /** Comments appear on the hero card when the team weighs in. */
  comments?: { at: number; count: number };
  hero?: boolean;
  path: Waypoint[];
}

const arrive = (at: number, slot: number): Waypoint => ({ from: at - 0.1, at, col: 0, slot });

export const CARDS: StoryCard[] = [
  {
    id: "hero",
    name: "Megan Hale",
    years: 6,
    bucket: "excellent",
    fitLabel: "Excellent fit",
    license: "CO RDH",
    days: 0,
    hero: true,
    comments: { at: 3.6, count: 2 },
    path: [
      arrive(1.34, 2),
      { from: 2.42, at: 2.7, col: 0, slot: 0 }, // sorted to the top
      { from: 3.42, at: 3.58, col: 1, slot: 2 }, // screening
      { from: 3.64, at: 3.82, col: 2, slot: 0 }, // interview
      { from: 4.06, at: 4.24, col: 3, slot: 0 }, // offer
      { from: 4.32, at: 4.5, col: 4, slot: 0 }, // hired
    ],
  },
  {
    id: "joel",
    name: "Joel Whitcomb",
    years: 2,
    bucket: "solid",
    fitLabel: "Solid fit",
    license: "CO RDH",
    days: 2,
    path: [
      arrive(1.1, 0),
      { from: 2.42, at: 2.7, col: 0, slot: 3 },
      { from: 3.3, at: 3.44, col: 0, slot: 2 },
      { from: 3.52, at: 3.66, col: 0, slot: 1 },
    ],
  },
  {
    id: "kiera",
    name: "Kiera Mott",
    years: 4,
    bucket: "strong",
    fitLabel: "Strong fit",
    license: "CO RDH",
    days: 1,
    path: [
      arrive(1.22, 1),
      { from: 2.42, at: 2.7, col: 0, slot: 2 },
      { from: 3.16, at: 3.34, col: 1, slot: 1 },
    ],
  },
  {
    id: "dana",
    name: "Dana Okonkwo",
    years: 1,
    bucket: "light",
    fitLabel: "Light fit",
    license: "CO RDH",
    days: 1,
    path: [
      arrive(1.46, 3),
      { from: 2.42, at: 2.7, col: 0, slot: 4 },
      { from: 3.3, at: 3.44, col: 0, slot: 3 },
      { from: 3.52, at: 3.66, col: 0, slot: 2 },
    ],
  },
  {
    id: "marcus",
    name: "Marcus Bell",
    years: 9,
    bucket: "strong",
    fitLabel: "Strong fit",
    license: "CO RDH",
    days: 0,
    path: [
      arrive(1.58, 4),
      { from: 2.42, at: 2.7, col: 0, slot: 1 },
      { from: 3.08, at: 3.26, col: 1, slot: 0 },
    ],
  },
];

/** Fit chips fade in across the cards here, then the column sorts. */
export const FIT_REVEAL = { from: 2.06, to: 2.34 } as const;
export const SORT_SWITCH = 2.36;
/** Arrivals count up the New column's total. */
export const COUNT_UP = { from: 1.02, to: 1.86, total: 14 } as const;

/** The board rises from flat during the first part of chapter 0. */
export const RISE = { from: 0, to: 0.62, tilt: 62 } as const;
export const PUBLISHED_AT = 0.66;

/** Realtime note that a teammate moved the card. */
export const TOAST = { from: 3.84, to: 4.06 } as const;

/** Camera keyframes: focus point (board-local) and zoom relative to "fit". */
export interface CamKey {
  at: number;
  fx: number;
  fy: number;
  zoom: number;
}
const CX = BOARD_W / 2;
const CY = BOARD_H / 2;
const heroCardCenter = { x: slotX(0) + BOARD.colW / 2, y: slotY(0) + BOARD.cardH / 2 };
const receiptCenter = { x: RECEIPT.x + RECEIPT.w / 2, y: RECEIPT.y + RECEIPT.h / 2 };

export const CAMERA: CamKey[] = [
  { at: 0, fx: CX, fy: CY, zoom: 0.94 },
  { at: 0.62, fx: CX, fy: CY, zoom: 1 },
  { at: 2.4, fx: CX, fy: CY, zoom: 1 },
  { at: 2.92, fx: heroCardCenter.x + 120, fy: heroCardCenter.y + 20, zoom: 2 },
  { at: 3.12, fx: heroCardCenter.x + 120, fy: heroCardCenter.y + 20, zoom: 2 },
  { at: 3.4, fx: slotX(1) + BOARD.colW / 2, fy: CY - 20, zoom: 1.25 },
  { at: 3.98, fx: slotX(2), fy: CY - 30, zoom: 1.3 },
  { at: 4.3, fx: slotX(3) + 40, fy: CY - 30, zoom: 1.18 },
  { at: 4.56, fx: slotX(4) + 60, fy: CY - 30, zoom: 1.18 },
  { at: 4.82, fx: receiptCenter.x - 60, fy: receiptCenter.y, zoom: 1.5 },
  { at: 5, fx: receiptCenter.x - 60, fy: receiptCenter.y, zoom: 1.5 },
];

/**
 * Leader-line callouts. `target` names a [data-f] field: on the hero card
 * ("card:<field>") or on the board ("board:<field>"). dx/dy place the label
 * relative to the target in screen px.
 */
export interface Callout {
  id: string;
  from: number;
  to: number;
  target: string;
  label: string;
  dx: number;
  dy: number;
  /** Stack the label in a column just right of the hero card instead of at target + dx. */
  beside?: boolean;
}
export const CALLOUTS: Callout[] = [
  { id: "pub", from: 0.72, to: 1.02, target: "board:status", label: "Published 9:14 am", dx: -40, dy: 120 },
  { id: "count", from: 1.62, to: 2.02, target: "board:count0", label: "Every applicant, one column", dx: 220, dy: 70 },
  { id: "yrs", from: 2.74, to: 3.0, target: "card:yrs", label: "6 years in hygiene", dx: 0, dy: -12, beside: true },
  { id: "fit", from: 2.8, to: 3.0, target: "card:fit", label: "PracticeFit, scored for this practice", dx: 0, dy: 0, beside: true },
  { id: "days", from: 2.86, to: 3.0, target: "card:days", label: "Days in stage, always visible", dx: 0, dy: 12, beside: true },
  { id: "note", from: 3.84, to: 4.04, target: "card:cmt", label: "Dr. Brooks left a note", dx: 40, dy: 120 },
];

export const RECEIPT_LINES = {
  salary: 98_100,
  agencyLow: 19_620,
  agencyHigh: 29_430,
  countFrom: 4.6,
  countTo: 4.92,
  zeroDraw: { from: 4.86, to: 5 },
} as const;

export const CHAPTER_COPY = [
  {
    title: "A hygiene chair opens in Cherry Creek.",
    body: "Publish the role once. It goes live under your group’s flat monthly plan, with no charge for the listing.",
  },
  {
    title: "Fourteen applicants. One board.",
    body: "Every application lands in the pipeline your whole team works from. Nobody forwards résumés or keeps a spreadsheet.",
  },
  {
    title: "The strongest fit rises to the top.",
    body: "PracticeFit scores each applicant against what this practice asked for. Sort the column by fit in one click and start at the top.",
  },
  {
    title: "Your team moves together.",
    body: "The office manager screens, the doctor adds a note, and she moves to Interview. Everyone on the account sees it happen live.",
  },
  {
    title: "Hired. Placement fee: $0.",
    body: "An agency charging 20 to 30% would bill about $19,600 to $29,400 for this hire, at the BLS median hygienist salary of $98,100. Here it’s covered by your monthly plan.",
  },
] as const;

/**
 * Phone camera (below 1024px). `vw` = how many board px fit across the
 * frame, so the phone frames one column at a time at a readable size
 * instead of shrinking the whole board.
 */
export interface PhoneKey {
  at: number;
  fx: number;
  fy: number;
  vw: number;
}
const colCX = (c: number) => slotX(c) + BOARD.colW / 2;
const COL_FY = SLOT_TOP + 150;
export const CAMERA_PHONE: PhoneKey[] = [
  { at: 0, fx: CX, fy: CY, vw: 1060 },
  { at: 0.62, fx: CX, fy: CY, vw: 1060 },
  { at: 0.86, fx: 300, fy: 120, vw: 560 },
  { at: 1.05, fx: colCX(0), fy: COL_FY, vw: 300 },
  { at: 2.4, fx: colCX(0), fy: COL_FY, vw: 300 },
  { at: 2.9, fx: heroCardCenter.x, fy: heroCardCenter.y + 40, vw: 230 },
  { at: 3.12, fx: heroCardCenter.x, fy: heroCardCenter.y + 40, vw: 230 },
  { at: 3.4, fx: colCX(1), fy: COL_FY, vw: 300 },
  { at: 3.98, fx: colCX(2), fy: COL_FY, vw: 300 },
  { at: 4.3, fx: colCX(3), fy: COL_FY, vw: 300 },
  { at: 4.56, fx: colCX(4), fy: COL_FY, vw: 300 },
  { at: 4.82, fx: receiptCenter.x, fy: receiptCenter.y, vw: 430 },
  { at: 5, fx: receiptCenter.x, fy: receiptCenter.y, vw: 430 },
];
