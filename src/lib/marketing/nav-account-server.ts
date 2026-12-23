import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { NavAudience } from "./nav-account";

/** Who is looking: reads the session cookie, so it makes a page per-visitor. */
export async function loadNavAudience(): Promise<NavAudience> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "guest";

  const [{ data: dsoUser }, { data: candidate }] = await Promise.all([
    supabase.from("dso_users").select("dso_id").eq("auth_user_id", user.id).maybeSingle(),
    supabase.from("candidates").select("id").eq("auth_user_id", user.id).maybeSingle(),
  ]);
  if (dsoUser) return "employer";
  if (candidate) return "candidate";
  return "guest"; // signed in, no account yet (mid-signup): defaults stand
}
