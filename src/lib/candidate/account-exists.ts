import type { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

type ServiceRoleClient = ReturnType<typeof createSupabaseServiceRoleClient>;

/**
 * Does this email sign in to a candidate account? Asks the login system,
 * because candidates.email is empty for most account holders.
 *
 * If the lookup fails we answer no: a possible duplicate profile is better
 * than turning away someone's application.
 */
export async function candidateAccountExists(
  admin: ServiceRoleClient,
  email: string,
): Promise<boolean> {
  const { data, error } = await admin.rpc("candidate_login_exists", {
    p_email: email.trim().toLowerCase(),
  });
  if (error) {
    console.error("[candidate] account lookup failed", error.message);
    return false;
  }
  return data === true;
}
