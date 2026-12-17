/**
 * Remembers which application a newly claimed guest was opening while they
 * pass through the one-time privacy step.
 */
export const AFTER_WELCOME_COOKIE = "dsohire_after_welcome";

const APPLICATION_PATH = /^\/candidate\/applications\/[0-9a-f-]{36}(#[\w-]+)?$/;

/** The saved path if it is exactly an application page, otherwise null. */
export function afterWelcomePath(value: string | undefined): string | null {
  return value && APPLICATION_PATH.test(value) ? value : null;
}
