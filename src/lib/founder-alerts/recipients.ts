/** Inboxes for founder alerts. FOUNDER_ALERT_EMAILS overrides the default. */
export function founderAlertEmails(): string[] {
  const list = (process.env.FOUNDER_ALERT_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : ["cameron@eslingerdental.com"];
}

/**
 * cam@dsohire.com plus the founder alert inboxes. GoDaddy can silently drop
 * mail sent from dsohire.com to dsohire.com, so anything addressed to
 * cam@dsohire.com needs a second inbox to be sure of arriving.
 */
export function allFounderInboxes(): string[] {
  return [...new Set(["cam@dsohire.com", ...founderAlertEmails()])];
}
