/**
 * Adding an invited person to a team. Shared by the signed-in "Accept" button
 * and the code step for people who are new to DSO Hire.
 *
 * Server-only, service role: the invitee isn't a member yet, so RLS can't
 * grant them the writes. Callers must have proven who the user is first.
 */

import type { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

type Admin = ReturnType<typeof createSupabaseServiceRoleClient>;

export interface OpenInvitation {
  id: string;
  dso_id: string;
  email: string;
  role: string;
  scoped_location_ids: string[] | null;
}

/** The invitation behind a token, or null if it can't be used any more. */
export async function getOpenInvitation(admin: Admin, token: string): Promise<OpenInvitation | null> {
  if (!token || token.length < 16) return null;
  const { data } = await admin
    .from("dso_invitations")
    .select("id, dso_id, email, role, scoped_location_ids, expires_at, accepted_at, revoked_at")
    .eq("token", token)
    .maybeSingle();
  if (!data || data.accepted_at || data.revoked_at) return null;
  if (new Date(data.expires_at as string).getTime() < Date.now()) return null;
  return data as unknown as OpenInvitation;
}

/**
 * The team this login belongs to. A membership in a deleted company doesn't
 * count: it would block the person from joining anywhere for the 30 days
 * before the company is erased.
 */
export async function getLiveMembership(
  admin: Admin,
  userId: string
): Promise<{ id: string; dso_id: string; deleted: boolean } | null> {
  const { data } = await admin
    .from("dso_users")
    .select("id, dso_id, dsos(deleted_at)")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (!data) return null;
  const rel = data.dsos as unknown as { deleted_at: string | null } | { deleted_at: string | null }[] | null;
  const dso = Array.isArray(rel) ? rel[0] : rel;
  return { id: data.id as string, dso_id: data.dso_id as string, deleted: Boolean(dso?.deleted_at) };
}

export function splitName(raw: string): { first: string | null; last: string | null } {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) return { first: null, last: null };
  const i = name.lastIndexOf(" ");
  return i === -1 ? { first: name, last: null } : { first: name.slice(0, i), last: name.slice(i + 1) };
}

export type JoinResult = "joined" | "already_member" | "other_team" | "failed";

export async function joinTeam(
  admin: Admin,
  args: { invitation: OpenInvitation; userId: string; first: string | null; last: string | null }
): Promise<JoinResult> {
  const { invitation, userId } = args;
  const existing = await getLiveMembership(admin, userId);
  if (existing && !existing.deleted) {
    return existing.dso_id === invitation.dso_id ? "already_member" : "other_team";
  }
  if (existing) {
    const { error } = await admin.from("dso_users").delete().eq("id", existing.id);
    if (error) {
      console.error("[invite] could not leave deleted company", error.message);
      return "failed";
    }
  }

  const { data: member, error } = await admin
    .from("dso_users")
    .insert({
      auth_user_id: userId,
      dso_id: invitation.dso_id,
      role: invitation.role,
      first_name: args.first,
      last_name: args.last,
    })
    .select("id")
    .single();
  if (error || !member) {
    console.error("[invite] could not add member", error?.message);
    return "failed";
  }

  // Hiring managers only see the locations they were given. Without those
  // rows they'd see nothing, so undo the join and let them try again.
  const locations = invitation.scoped_location_ids ?? [];
  if (invitation.role === "hiring_manager" && locations.length > 0) {
    const { error: locError } = await admin
      .from("dso_user_locations")
      .insert(locations.map((id) => ({ dso_user_id: member.id as string, dso_location_id: id })));
    if (locError) {
      await admin.from("dso_users").delete().eq("id", member.id as string);
      console.error("[invite] could not assign locations", locError.message);
      return "failed";
    }
  }

  await admin
    .from("dso_invitations")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", invitation.id);
  return "joined";
}
