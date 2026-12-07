/**
 * ?source= attribution carried from a job page through to the application.
 *
 * The careers widget/iframe/feeds link to /jobs/[id]?source=careers-embed:slug
 * (or indeed:slug, etc.). The job page logs the view with that tag, and both
 * apply forms save it on the application, but only if the Apply links (and
 * the sign-up detour on the account path) pass it along. Without this, every
 * application that started on a DSO's own website was saved with no source.
 */

/** Same cleaning the apply pages use: trimmed, max 64 chars, null if empty. */
export function cleanSourceTag(raw: string | null | undefined): string | null {
  const t = (raw ?? "").trim().slice(0, 64);
  return t.length > 0 ? t : null;
}

/** Append ?source= (or &source=) to an internal path when a tag is present. */
export function withSourceParam(path: string, raw: string | null | undefined): string {
  const tag = cleanSourceTag(raw);
  if (!tag) return path;
  return `${path}${path.includes("?") ? "&" : "?"}source=${encodeURIComponent(tag)}`;
}
