/**
 * The DSO's starting privacy for a new practice (dsos.default_public_affiliation).
 * Every creation path reads this so a DSO that keeps acquired brands private
 * never has a new practice go out public by accident. On a failed read we
 * return the private choice: a practice that hides its group by mistake is
 * easy to flip; one that reveals it can't be taken back.
 */

import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export async function getDefaultPublicAffiliation(
  supabase: ServerClient,
  dsoId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("dsos")
    .select("default_public_affiliation")
    .eq("id", dsoId)
    .maybeSingle();
  if (error || !data) return false;
  return (data as { default_public_affiliation: boolean | null }).default_public_affiliation !== false;
}
