/**
 * The /jobs filter state and its URL form, shared by the server page and the
 * client controls so a link built on either side always means the same thing.
 * The URL stays the source of truth: every filtered view can be shared.
 */

export interface BoardFilters {
  q: string;
  states: string[];
  employment: string;
  category: string;
  posted: string;
  comp: string;
  /** "City, ST" or empty. */
  near: string;
  /** Miles, only sent together with `near`. */
  within: string;
  surface: "practice" | "corporate";
  /** Corporate function slug, only sent on the corporate surface. */
  fn: string;
  sort: string;
  view: "list" | "map";
}

export const DEFAULT_SORT = "newest";
/** Wide on purpose: 25 miles from Austin misses Georgetown. */
export const DEFAULT_WITHIN = "50";

export function jobsHref(f: BoardFilters, extra: Array<[string, string]> = []): string {
  const p: Array<[string, string]> = [];
  if (f.q.trim()) p.push(["q", f.q.trim()]);
  for (const s of f.states) p.push(["state", s]);
  if (f.employment) p.push(["employment", f.employment]);
  if (f.category) p.push(["category", f.category]);
  if (f.posted) p.push(["posted", f.posted]);
  if (f.comp) p.push(["comp", f.comp]);
  if (f.near) {
    p.push(["near", f.near]);
    p.push(["within", f.within || DEFAULT_WITHIN]);
  }
  if (f.surface === "corporate") {
    p.push(["surface", "corporate"]);
    if (f.fn) p.push(["function", f.fn]);
  }
  if (f.sort && f.sort !== DEFAULT_SORT) p.push(["sort", f.sort]);
  // The map only exists for practice roles.
  if (f.view === "map" && f.surface === "practice") p.push(["view", "map"]);
  p.push(...extra);
  return p.length ? `/jobs?${new URLSearchParams(p).toString()}` : "/jobs";
}

/** Anything that narrows the board. Surface, sort and view are navigation. */
export function hasActiveFilters(f: BoardFilters): boolean {
  return Boolean(
    f.q.trim() ||
      f.states.length ||
      f.employment ||
      f.category ||
      f.posted ||
      f.comp ||
      f.near ||
      f.fn,
  );
}

export function clearedFilters(f: BoardFilters): BoardFilters {
  return {
    ...f,
    q: "",
    states: [],
    employment: "",
    category: "",
    posted: "",
    comp: "",
    near: "",
    fn: "",
  };
}
