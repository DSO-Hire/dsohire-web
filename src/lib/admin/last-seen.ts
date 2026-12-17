/**
 * "Last seen" wording for admin tables. Session activity is only accurate to
 * about an hour, so the newest label says "In the last hour", never minutes.
 */
export function lastSeenLabel(iso: string | null, now: Date): string {
  if (!iso) return "Never";
  const hours = (now.getTime() - new Date(iso).getTime()) / 3_600_000;
  if (hours < 1) return "In the last hour";
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Chicago",
  });
}
