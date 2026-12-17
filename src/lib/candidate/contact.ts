/**
 * How to reach a candidate. ONE lookup for every candidate-facing email.
 *
 * A candidate either has an account (email lives in auth.users) or applied as
 * a guest (email lives on the candidates row until they claim it). Each send
 * path used to look only at auth.users, so guests were silently never told
 * about messages, interviews or decisions (found 2026-12-17 with the first
 * real applicant). Use this instead of reading auth_user_id yourself.
 *
 * Marketing-style mail (nurture, digests) must still skip guests: they gave
 * their email for one application, not for campaigns.
 */

import type { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

type ServiceRoleClient = ReturnType<typeof createSupabaseServiceRoleClient>;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export interface CandidateContact {
  candidateId: string;
  email: string;
  /** auth.users id, or null for a guest. */
  userId: string | null;
}

export async function resolveCandidateContact(
  admin: ServiceRoleClient,
  candidateId: string | null | undefined
): Promise<CandidateContact | null> {
  if (!candidateId) return null;
  const { data, error } = await admin
    .from("candidates")
    .select("id, auth_user_id, email, is_guest, deleted_at")
    .eq("id", candidateId)
    .maybeSingle();
  if (error || !data || data.deleted_at) return null;

  if (data.auth_user_id) {
    const { data: auth } = await admin.auth.admin.getUserById(data.auth_user_id as string);
    const email = auth?.user?.email ?? null;
    return email ? { candidateId, email, userId: data.auth_user_id as string } : null;
  }
  const email = data.is_guest ? (data.email as string | null) : null;
  return email ? { candidateId, email, userId: null } : null;
}

/**
 * Link for a candidate-area page in an email. Guests have no login yet, so
 * theirs goes through the claim page, which emails a code and then lands on
 * the same page.
 */
export function candidateLink(
  contact: Pick<CandidateContact, "email" | "userId">,
  path: `/candidate/${string}`
): string {
  if (contact.userId) return `${SITE_URL}${path}`;
  return `${SITE_URL}/candidate/claim?${new URLSearchParams({ email: contact.email, next: path })}`;
}
