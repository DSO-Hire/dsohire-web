/**
 * Should this request be counted at all?
 *
 * Local runs and preview builds share the production database, so without
 * this they were counted as visitors, applicants and sign-ups. Our own
 * devices are marked with a cookie when a founder opens /admin; visitors
 * never get it, so the "no analytics cookies" promise still holds for them.
 */

import { cookies } from "next/headers";

export const INTERNAL_DEVICE_COOKIE = "dsohire_internal";

export function isLiveSite(env: string | undefined = process.env.VERCEL_ENV): boolean {
  return env === "production";
}

export async function shouldRecord(): Promise<boolean> {
  if (!isLiveSite()) return false;
  try {
    return (await cookies()).get(INTERNAL_DEVICE_COOKIE)?.value !== "1";
  } catch {
    return true;
  }
}
