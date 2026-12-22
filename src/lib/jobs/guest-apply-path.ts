/**
 * The guest form for the job someone was applying to when we sent them to
 * sign up. `next` comes from the URL, so only our own apply path is accepted.
 */
const APPLY_PATH = /^(\/jobs\/[0-9a-f-]{36}\/apply)(\?source=[^&#]*)?$/i;

export function guestApplyPath(next: string | null | undefined): string | null {
  const match = APPLY_PATH.exec(next ?? "");
  return match ? `${match[1]}/guest${match[2] ?? ""}` : null;
}
