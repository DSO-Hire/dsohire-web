/** Dates and money for the founder admin. Everything is Central time. */

const CT = "America/Chicago";

/* Pages read the clock once through here, so renders stay pure. */
export function nowMs(): number {
  return Date.now();
}

export function todayCt(now: number): string {
  return new Date(now).toLocaleDateString("en-CA", { timeZone: CT });
}

export function longDate(now: number): string {
  return new Date(now).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: CT,
  });
}

export function shortDate(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: CT });
}

/** "2:00 PM" today, "Yesterday", "Tue", then "Dec 4". */
export function when(iso: string, now: number): string {
  const d = new Date(iso);
  const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: CT });
  if (day(d.getTime()) === day(now)) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: CT });
  }
  if (day(d.getTime()) === day(now - 86_400_000)) return "Yesterday";
  if (now - d.getTime() < 6 * 86_400_000) {
    return d.toLocaleDateString("en-US", { weekday: "short", timeZone: CT });
  }
  return shortDate(iso);
}

export function dollars(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

/** Whole days from today to a YYYY-MM-DD date. Negative once it has passed. */
export function daysUntil(date: string, now: number): number {
  return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${todayCt(now)}T12:00:00Z`)) / 86_400_000);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

export function placeOf(p: { city: string | null; state: string | null } | null): string {
  return [p?.city, p?.state].filter(Boolean).join(", ");
}

export function changeNote(now: number, before: number): { note: string; good: boolean } {
  if (now === before) return { note: "Same as the week before", good: false };
  return { note: `${before.toLocaleString("en-US")} the week before`, good: now > before };
}
