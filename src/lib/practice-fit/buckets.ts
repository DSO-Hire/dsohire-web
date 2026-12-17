/**
 * Practice Fit bucket mapping (Phase 5D v1.1).
 *
 * Locked decision 2026-05-07 (v0): 5-bucket display ("Excellent /
 * Strong / Solid / Light / Low fit") instead of raw 0-100 numbers or
 * A/B/C/D grades. Less judgment-y, still scannable, color-coded.
 *
 * Cutoffs recalibrated 2026-05-07 PM (v1.1) — v0's 85/70/55/40 made
 * "Excellent" practically unreachable for typical complete profiles.
 * v1.1 normalizes scores over scored dimensions only (no penalty for
 * missing data), which lets realistic data hit higher buckets without
 * inflating the labels.
 *
 * Boundaries:
 *   • 75+   "Excellent" — hits everything we know about
 *   • 60-74 "Strong"    — meets the bar with room to grow
 *   • 45-59 "Solid"     — worth a closer look; some real mismatch
 *   • 30-44 "Light"     — long shot but not impossible
 *   • <30   "Low"       — likely a poor mutual fit; don't auto-screen out
 */

import type { FitBucket, FitResult } from "./types";

export interface BucketStyle {
  label: string;
  /** Tailwind class string for the chip background. */
  bgClass: string;
  /** Tailwind class string for the chip text. */
  textClass: string;
  /** Tailwind class string for the chip border. */
  borderClass: string;
  /** A short marketing-friendly tagline used in the WhyThisMatch header. */
  tagline: string;
}

/**
 * Two-tranche color system (#49/DSOFit). PracticeFit wears a NAVY ramp,
 * DSOFit a HERITAGE-green ramp; in both, a darker shade = a stronger match.
 * So a talent-pool scan reads at a glance: navy chip = practice-level fit,
 * green chip = DSO/corporate fit, deeper color = better. Light/Low fall to
 * neutral ink-scale in both (a weak match isn't "branded"). Always paired with
 * a track label/mark on the chip so color never carries the meaning alone.
 */
const TAGLINES: Record<FitBucket, { label: string; tagline: string }> = {
  excellent: { label: "Excellent fit", tagline: "Hits every must-have." },
  strong: { label: "Strong fit", tagline: "Meets the bar with room to grow." },
  solid: { label: "Solid fit", tagline: "Worth a closer look." },
  light: { label: "Light fit", tagline: "Long shot — context matters." },
  low: { label: "Low fit", tagline: "Likely a poor mutual fit." },
};

export type FitProduct = "practicefit" | "dsofit";

/** PracticeFit — navy ramp (practice-level roles). */
export const PRACTICEFIT_BUCKET_STYLES: Record<FitBucket, BucketStyle> = {
  excellent: { ...TAGLINES.excellent, bgClass: "bg-ink", textClass: "text-ivory", borderClass: "border-ink" },
  strong: { ...TAGLINES.strong, bgClass: "bg-ink/15", textClass: "text-ink", borderClass: "border-ink/40" },
  solid: { ...TAGLINES.solid, bgClass: "bg-ink/5", textClass: "text-ink/80", borderClass: "border-ink/20" },
  light: { ...TAGLINES.light, bgClass: "bg-ink/10", textClass: "text-ink/70", borderClass: "border-ink/20" },
  low: { ...TAGLINES.low, bgClass: "bg-ink/5", textClass: "text-ink/50", borderClass: "border-ink/15" },
};

/** DSOFit — heritage-green ramp (DSO / corporate roles). */
export const DSOFIT_BUCKET_STYLES: Record<FitBucket, BucketStyle> = {
  excellent: { ...TAGLINES.excellent, bgClass: "bg-heritage-deep", textClass: "text-ivory", borderClass: "border-heritage-deep" },
  strong: { ...TAGLINES.strong, bgClass: "bg-heritage/20", textClass: "text-heritage-deep", borderClass: "border-heritage/40" },
  solid: { ...TAGLINES.solid, bgClass: "bg-heritage/10", textClass: "text-heritage-deep", borderClass: "border-heritage/25" },
  light: { ...TAGLINES.light, bgClass: "bg-ink/10", textClass: "text-ink/70", borderClass: "border-ink/20" },
  low: { ...TAGLINES.low, bgClass: "bg-ink/5", textClass: "text-ink/50", borderClass: "border-ink/15" },
};

/** The right ramp for a result's product. Defaults to PracticeFit (navy). */
export function bucketStyle(bucket: FitBucket, product?: FitProduct): BucketStyle {
  return (product === "dsofit" ? DSOFIT_BUCKET_STYLES : PRACTICEFIT_BUCKET_STYLES)[bucket];
}

/**
 * Back-compat alias — surfaces that haven't been made product-aware yet read
 * this and get the PracticeFit (navy) ramp. Migrate them to bucketStyle().
 */
export const BUCKET_STYLES: Record<FitBucket, BucketStyle> = PRACTICEFIT_BUCKET_STYLES;

/** Enough to judge on without the assessment: the role plus three other factors. */
const MIN_FACTORS = 4;
const MIN_WEIGHT_SHARE = 0.25;

/**
 * Is this score fair to show? (Cam, 2026-12-17: never slap a bad score on
 * someone who hasn't taken the assessment.)
 *
 * With the assessment, yes, whatever it says. Without it we only have a
 * resume or a half-filled profile, so a score is shown when there's enough to
 * go on AND it's a good sign. A weak result from partial information says
 * more about the information than the person, so it stays "Not scored yet".
 */
export function isRated(
  fit: Pick<FitResult, "basis" | "bucket" | "coverage" | "dimensions">
): boolean {
  const { scored_count, scored_weight, total_weight } = fit.coverage;
  if (scored_count === 0) return false;
  if (fit.basis === "assessment") return true;
  return (
    fit.bucket !== "low" &&
    fit.bucket !== "light" &&
    Boolean(fit.dimensions.role_fit?.scored) &&
    scored_count >= MIN_FACTORS &&
    total_weight > 0 &&
    scored_weight / total_weight >= MIN_WEIGHT_SHARE
  );
}

/**
 * Sort key for lists ordered by fit. People we couldn't score sit below the
 * good matches and above the poor ones, not at the bottom: no score isn't a
 * bad score.
 */
export function fitSortValue(fit: FitResult | null | undefined): number {
  if (!fit) return -1;
  return isRated(fit) ? fit.score : 44.5;
}

/** Does this person pass a "minimum fit" filter? Unscored people always do. */
export function passesFitFloor(fit: FitResult | null | undefined, floor: number): boolean {
  if (!fit) return false;
  return !isRated(fit) || fit.score >= floor;
}

export function scoreToBucket(score: number): FitBucket {
  if (score >= 75) return "excellent";
  if (score >= 60) return "strong";
  if (score >= 45) return "solid";
  if (score >= 30) return "light";
  return "low";
}
