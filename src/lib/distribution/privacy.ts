/**
 * Distribution privacy rules shared by every surface that can take a job off
 * dsohire.com (JobPosting JSON-LD, Google Indexing API, sitemap, Indeed feeds,
 * public JSON API, careers widget + iframe).
 *
 * Cam's bar (2026-12-07): flexible per employer, exact every time, never leak
 * what a DSO chose not to share. Two rules live here so they can't drift:
 *
 *  1. Slug-scoped surfaces (per-DSO feed, /api/public/companies/[slug],
 *     widget, iframe) list a DSO's jobs under the DSO's own slug, so a job at a
 *     practice that hides its corporate parent (private affiliation) must never
 *     appear there: the URL itself would reveal the owner, even with the
 *     employer name masked. Same rule /companies/[slug] already applies.
 *
 *  2. Fail closed on employer-typed leaks: if a private-affiliation job's own
 *     title or description names the parent DSO, masking can't help, so the
 *     job does not leave DSO Hire at all (no JSON-LD, noindex, no feeds).
 */

const GENERIC_SUFFIXES = new Set([
  "dental", "dentistry", "partners", "partner", "group", "groups", "management",
  "dso", "llc", "inc", "co", "company", "services", "service", "care", "holdings",
  "organization", "organisation", "network", "alliance", "family", "the", "and",
  "of", "smiles", "smile", "health", "practice", "practices", "support",
]);

function normalize(text: string): string {
  return ` ${text
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;
}

/**
 * The phrases that identify a DSO by name: its full name, plus its
 * distinctive core with generic words removed ("Heartland Dental" ->
 * "heartland") when that core is specific enough (5+ characters) to avoid
 * false positives on ordinary words.
 */
export function parentNamePhrases(dsoName: string): string[] {
  const full = normalize(dsoName).trim();
  if (!full) return [];
  const phrases = new Set<string>([full]);
  const core = full
    .split(" ")
    .filter((w) => !GENERIC_SUFFIXES.has(w))
    .join(" ");
  if (core.replace(/ /g, "").length >= 5) phrases.add(core);
  return [...phrases];
}

/** True when any of the texts names the parent DSO (whole words, case-insensitive). */
export function textNamesParent(dsoName: string, ...texts: Array<string | null | undefined>): boolean {
  const phrases = parentNamePhrases(dsoName);
  if (phrases.length === 0) return false;
  const haystack = normalize(texts.filter(Boolean).join(" \n "));
  return phrases.some((p) => haystack.includes(` ${p} `));
}

/**
 * A private-affiliation job whose own text names its parent must not leave
 * DSO Hire. Public-affiliation jobs are free to name the DSO.
 */
export function privateJobLeaksParentName(job: {
  isPublicAffiliated: boolean;
  dsoName: string;
  title: string | null;
  description: string | null;
}): boolean {
  if (job.isPublicAffiliated) return false;
  return textNamesParent(job.dsoName, job.title, job.description);
}

/** Rule 1: what a slug-scoped surface may list. */
export function scopeRowsToDso<T extends { dso_slug: string; is_public_affiliated: boolean }>(
  rows: readonly T[],
  dsoSlug: string | undefined,
): T[] {
  if (!dsoSlug) return [...rows];
  return rows.filter((r) => r.dso_slug === dsoSlug && r.is_public_affiliated === true);
}
