/**
 * Turns a search_jobs_public row into exactly what the browse page may show.
 * Everything here reaches the browser, so masking happens in this file and
 * the raw row never leaves the server.
 */

export interface BoardPay {
  /** "From" / "Up to", or empty for a range or an exact figure. */
  prefix: string;
  /** "$19–$28", "$180K". */
  figure: string;
  /** "an hour", "a year". */
  unit: string;
}

export interface BoardJob {
  id: string;
  title: string;
  role: string;
  employment: string;
  employer: string;
  place: string;
  pay: BoardPay | null;
  posted: string;
  isNew: boolean;
  /** Working days, e.g. ["mon","tue"]. Empty when not stated. */
  days: string[];
  evenings: boolean;
  weekends: boolean;
  benefits: string[];
  summary: string;
  applied: boolean;
}

export const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

const DAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const UNIT: Record<string, string> = {
  hourly: "an hour",
  daily: "a day",
  annual: "a year",
};
const PER_YEAR: Record<string, number> = { hourly: 2080, daily: 260, annual: 1 };

interface CompFields {
  compensation_min: number | null;
  compensation_max: number | null;
  compensation_period: string | null;
  compensation_visible: boolean;
  compensation_type?: string | null;
}

/** Published pay, or null when hidden or not given. Never invents a number. */
export function boardPay(j: CompFields): BoardPay | null {
  if (!j.compensation_visible || j.compensation_type === "doe") return null;
  const min = j.compensation_min;
  const max = j.compensation_max;
  const annual = j.compensation_period === "annual";
  const fmt = (n: number) => {
    if (annual && n >= 1000) {
      const k = n / 1000;
      return `$${Number.isInteger(k) ? k : k.toFixed(1)}K`;
    }
    const cents = Number.isInteger(n) ? 0 : 2;
    return `$${n.toLocaleString("en-US", { minimumFractionDigits: cents, maximumFractionDigits: cents })}`;
  };
  const unit = UNIT[j.compensation_period ?? ""] ?? "";
  const type = j.compensation_type;

  if (type === "exact" && min != null) return { prefix: "", figure: fmt(min), unit };
  if (type === "starting_at" && min != null) return { prefix: "From", figure: fmt(min), unit };
  if (type === "up_to" && max != null) return { prefix: "Up to", figure: fmt(max), unit };
  if (min != null && max != null) {
    return {
      prefix: "",
      figure: min === max ? fmt(min) : `${fmt(min)}–${fmt(max)}`,
      unit,
    };
  }
  if (min != null) return { prefix: "From", figure: fmt(min), unit };
  if (max != null) return { prefix: "Up to", figure: fmt(max), unit };
  return null;
}

/** Yearly value used only to sort hourly and salaried roles together. */
export function annualPayForSort(j: CompFields): number {
  if (!j.compensation_visible) return -1;
  const top = j.compensation_max ?? j.compensation_min;
  if (top == null) return -1;
  return top * (PER_YEAR[j.compensation_period ?? ""] ?? 1);
}

/** "2h ago", "13 days ago". */
export function postedLabel(iso: string | null, now: Date): string {
  if (!iso) return "";
  const hours = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 3_600_000);
  if (hours < 1) return "Just posted";
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return days === 1 ? "1 day ago" : `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

/** "Monday to Friday", "Mon, Wed, Fri". */
export function weekLabel(days: readonly string[]): string {
  const idx = WEEK.map((d, i) => (days.includes(d) ? i : -1)).filter((i) => i >= 0);
  if (idx.length === 0) return "";
  if (idx.length === 1) return DAY_NAMES[idx[0]];
  const unbroken = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (unbroken && idx.length > 2) {
    return `${DAY_NAMES[idx[0]]} to ${DAY_NAMES[idx[idx.length - 1]]}`;
  }
  return idx.map((i) => DAY_NAMES[i].slice(0, 3)).join(", ");
}

/** First sentences of the listing, cut at a sentence end where possible. */
export function summarize(text: string, limit = 340): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (end > limit * 0.5) return cut.slice(0, end + 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export interface EmployerLocation {
  name: string;
  city: string | null;
  isPublic: boolean;
  anonymize: boolean;
}

/** The name a practice may show publicly (same rule as /jobs/[id]). */
export function publicPracticeName(
  l: Pick<EmployerLocation, "name" | "city" | "anonymize">,
): string {
  if (!l.anonymize) return l.name;
  return l.city ? `Dental Office in ${l.city}` : "A dental office";
}

/**
 * Who the job says it is from. One private location hides the parent group:
 * a single practice shows its own (possibly masked) name, several show a
 * neutral label.
 */
export function boardEmployer(
  groupName: string,
  locations: readonly EmployerLocation[],
): { name: string; isGroup: boolean } {
  if (locations.every((l) => l.isPublic)) return { name: groupName, isGroup: true };
  return {
    name: locations.length === 1 ? publicPracticeName(locations[0]) : "Multiple locations",
    isGroup: false,
  };
}

export function boardPlace(
  locs: ReadonlyArray<{ city: string | null; state: string | null }>,
): string {
  if (locs.length === 0) return "";
  if (locs.length === 1) return [locs[0].city, locs[0].state].filter(Boolean).join(", ");
  const states = Array.from(new Set(locs.map((l) => l.state).filter(Boolean)));
  return states.length === 1
    ? `${locs.length} locations in ${states[0]}`
    : `${locs.length} locations`;
}
