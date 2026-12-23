/**
 * Supabase client for public data that is the same for every visitor.
 *
 * It never reads cookies, so a page using it can be saved and reused by
 * Next.js. `createSupabaseServerClient` reads cookies, which forces the page
 * to rebuild on every visit. Row-level security applies as a signed-out
 * visitor: never use this for anything that depends on who is asking.
 *
 * `revalidate` is how long, in seconds, an answer may be reused. It has to be
 * set here: these requests carry an API key, and Next.js won't save a page
 * built from keyed requests unless each one says it may be reused.
 */
import { createClient } from "@supabase/supabase-js";

export function createSupabasePublicClient(revalidate: number) {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, next: { revalidate } }) },
    },
  );
}
