"use server";

/**
 * /employer/team server actions.
 *
 * inviteTeammate     — owner/admin invites someone by email; creates a
 *                       dso_invitations row and emails the join link.
 * revokeInvitation   — sets revoked_at on a pending invite.
 * changeTeammateRole — owner/admin changes a teammate's role. Guards
 *                       against demoting the sole owner.
 * removeTeammate     — owner/admin removes a teammate (deletes dso_users
 *                       row only; the auth.users row stays so they keep
 *                       their candidate-side identity if any).
 *
 * RLS policies on dso_users + dso_invitations enforce the same access
 * rules at the database level, so these actions are defense-in-depth +
 * UX (they shape errors for the form, vs. a raw RLS deny which surfaces
 * as a generic insert error).
 */

import { after } from "next/server";
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email/send";
import { TeamInvite } from "@/emails/employer/TeamInvite";
import { recordAuditEvent } from "@/lib/audit/record";
import { seatCapBlockError } from "@/lib/billing/caps";
import { can } from "@/lib/permissions/capabilities";
import { getActingMember, memberCan } from "@/lib/permissions/guard";

export type DsoRole = "owner" | "admin" | "recruiter" | "hiring_manager";

export interface TeamActionState {
  ok: boolean;
  error?: string;
  message?: string;
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";
const INVITATION_TTL_DAYS = 7;

/* ───────────────────────────────────────────────────────────────
 * Invite
 * ───────────────────────────────────────────────────────────── */

export async function inviteTeammate(
  _prev: TeamActionState,
  formData: FormData
): Promise<TeamActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const roleRaw = String(formData.get("role") ?? "").trim();
  // Hiring-manager scope: form sends location_ids[] as repeated form fields.
  const locationIdsRaw = formData.getAll("location_ids").map(String).filter(Boolean);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (
    roleRaw !== "admin" &&
    roleRaw !== "recruiter" &&
    roleRaw !== "hiring_manager"
  ) {
    return {
      ok: false,
      error:
        "Pick a role — Admin (full access), Recruiter (jobs + applications), or Hiring Manager (scoped to specific locations).",
    };
  }
  const role = roleRaw as Exclude<DsoRole, "owner">;

  // Hiring managers MUST be scoped to at least one location.
  if (role === "hiring_manager" && locationIdsRaw.length === 0) {
    return {
      ok: false,
      error:
        "Hiring managers must be assigned to at least one location. Pick the locations they should manage.",
    };
  }

  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session expired. Sign in again." };

  const { data: dsoUser } = await supabase
    .from("dso_users")
    .select("id, dso_id, role, full_name, permission_overrides")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!dsoUser) return { ok: false, error: "No DSO context found." };

  // #83 Phase 2 — team.manage capability (owner/admin preset; ADMIN_ONLY so
  // it can never be granted to recruiter/HM, but an admin can have it
  // revoked via override).
  if (
    !can(
      dsoUser.role as string,
      (dsoUser as Record<string, unknown>).permission_overrides,
      "team.manage"
    )
  ) {
    return { ok: false, error: "You don't have permission to manage the team." };
  }

  // #88 — seat cap: block inviting beyond the plan's admin seats (counts
  // current members + outstanding invites).
  const seatError = await seatCapBlockError(supabase, dsoUser.dso_id as string);
  if (seatError) return { ok: false, error: seatError };

  // Don't invite someone who's already on the team
  const { data: existingMember } = await supabase
    .from("dso_users")
    .select("id, auth_user_id")
    .eq("dso_id", dsoUser.dso_id);
  if (existingMember && existingMember.length > 0) {
    // Resolve existing members' emails via service-role auth lookup
    const admin = createSupabaseServiceRoleClient();
    for (const m of existingMember as Array<{ auth_user_id: string }>) {
      const res = await admin.auth.admin.getUserById(m.auth_user_id);
      const memberEmail = res.data?.user?.email?.toLowerCase();
      if (memberEmail && memberEmail === email) {
        return {
          ok: false,
          error: "That email is already on your team.",
        };
      }
    }
  }

  // Check for an existing pending invite
  const { data: existingInvite } = await supabase
    .from("dso_invitations")
    .select("id, expires_at")
    .eq("dso_id", dsoUser.dso_id)
    .ilike("email", email.replace(/[\\%_]/g, "\\$&"))
    .is("accepted_at", null)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // An expired invite shouldn't stand in the way of a new one.
  const expired =
    existingInvite && new Date(existingInvite.expires_at as string).getTime() < Date.now();
  if (existingInvite && expired) {
    await supabase
      .from("dso_invitations")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", existingInvite.id as string);
  } else if (existingInvite) {
    return {
      ok: false,
      error: "You already invited that email. Revoke the existing invite first if you want to resend.",
    };
  }

  // For hiring_manager invites, validate the location_ids belong to this DSO.
  let scopedLocationIds: string[] | null = null;
  if (role === "hiring_manager") {
    const { data: validLocations } = await supabase
      .from("dso_locations")
      .select("id")
      .eq("dso_id", dsoUser.dso_id as string)
      .in("id", locationIdsRaw);
    const validIds = (validLocations ?? []).map((l) => l.id as string);
    if (validIds.length !== locationIdsRaw.length) {
      return {
        ok: false,
        error:
          "One or more locations couldn't be assigned. Refresh the page and try again.",
      };
    }
    scopedLocationIds = validIds;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(
    Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: invite, error: insertError } = await supabase
    .from("dso_invitations")
    .insert({
      dso_id: dsoUser.dso_id,
      email,
      role,
      token,
      invited_by: dsoUser.id as string,
      expires_at: expiresAt,
      scoped_location_ids: scopedLocationIds,
    })
    .select("id")
    .single();

  if (insertError || !invite) {
    return {
      ok: false,
      error: insertError?.message ?? "Failed to create the invitation.",
    };
  }

  // Pull DSO name for the email + look up inviter's name from dsoUser
  const { data: dso } = await supabase
    .from("dsos")
    .select("name")
    .eq("id", dsoUser.dso_id)
    .maybeSingle();

  // NOTE: This intentionally bypasses dispatchNotification because the
  // invitee may not have an auth.users row yet — and notification_
  // dispatch_log.user_id is a NOT NULL FK. The team_invite event is in
  // ALWAYS_DISPATCH_EVENTS regardless, so the only thing the dispatcher
  // would add is the dispatch_log row. Revisit when we add a
  // pre-account recipient type to the dispatcher (Phase 4.5.f).
  after(() => sendEmail({
    to: email,
    subject: `You're invited to join ${(dso?.name as string | undefined) ?? "a DSO"} on DSO Hire`,
    template: "employer.team_invite",
    relatedDsoId: dsoUser.dso_id as string,
    react: TeamInvite({
      inviteeName: null,
      inviterName: (dsoUser.full_name as string | null) ?? "Your teammate",
      dsoName: (dso?.name as string | undefined) ?? "your DSO",
      role,
      acceptUrl: `${SITE_URL}/employer/invite/${token}`,
      expiresInDays: INVITATION_TTL_DAYS,
    }),
  }));

  // Audit log
  after(() => recordAuditEvent({
    dsoId: dsoUser.dso_id as string,
    actorUserId: user.id,
    actorDsoUserId: dsoUser.id as string,
    actorName: (dsoUser.full_name as string | null) ?? null,
    actorRole: dsoUser.role as string,
    eventKind: "team.invited",
    targetTable: "dso_invitations",
    targetId: invite.id as string,
    summary: `Invited ${email} as ${role.replace("_", " ")}`,
    metadata: {
      email,
      role,
      scoped_location_count: scopedLocationIds?.length ?? 0,
    },
  }));

  revalidatePath("/employer/team");
  return {
    ok: true,
    message: `Invitation sent to ${email}. They'll have ${INVITATION_TTL_DAYS} days to accept.`,
  };
}

/* ───────────────────────────────────────────────────────────────
 * Revoke pending invitation
 * ───────────────────────────────────────────────────────────── */

export async function revokeInvitation(formData: FormData): Promise<void> {
  const invitationId = String(formData.get("invitation_id") ?? "").trim();
  if (!invitationId) return;

  const supabase = await createSupabaseServerClient();

  // #83 Phase 2 — team.manage + same-DSO scope (defense-in-depth over RLS).
  const actor = await getActingMember(supabase);
  if (!actor || !memberCan(actor, "team.manage")) return;

  await supabase
    .from("dso_invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", invitationId)
    .eq("dso_id", actor.dsoId)
    .is("accepted_at", null)
    .is("revoked_at", null);

  revalidatePath("/employer/team");
}

/* ───────────────────────────────────────────────────────────────
 * Change a teammate's role
 * ───────────────────────────────────────────────────────────── */

export async function changeTeammateRole(formData: FormData): Promise<void> {
  const dsoUserId = String(formData.get("dso_user_id") ?? "").trim();
  const newRoleRaw = String(formData.get("new_role") ?? "").trim();
  if (!dsoUserId) return;
  if (
    newRoleRaw !== "owner" &&
    newRoleRaw !== "admin" &&
    newRoleRaw !== "recruiter" &&
    newRoleRaw !== "hiring_manager"
  ) {
    return;
  }
  const newRole = newRoleRaw as DsoRole;

  const supabase = await createSupabaseServerClient();

  // #83 Phase 2 — explicit actor gate (was RLS-only): team.manage, same DSO,
  // no self-role-change (self-escalation floor), and only an OWNER may
  // assign the owner role or change an existing owner's role.
  const actor = await getActingMember(supabase);
  if (!actor || !memberCan(actor, "team.manage")) return;

  // Fetch the target row + the current sole-owner check
  const { data: target } = await supabase
    .from("dso_users")
    .select("id, dso_id, role")
    .eq("id", dsoUserId)
    .maybeSingle();
  if (!target) return;
  if ((target.dso_id as string) !== actor.dsoId) return;
  if ((target.id as string) === actor.dsoUserId) return; // never your own role
  if (
    (newRole === "owner" || target.role === "owner") &&
    actor.role !== "owner"
  ) {
    return; // ownership moves are owner-gated
  }

  // Block demoting the only owner
  if (target.role === "owner" && newRole !== "owner") {
    const { count } = await supabase
      .from("dso_users")
      .select("*", { count: "exact", head: true })
      .eq("dso_id", target.dso_id as string)
      .eq("role", "owner");
    if ((count ?? 0) <= 1) {
      // Silent no-op — the UI hides this option, but defense in depth.
      return;
    }
  }

  // The unique-owner-per-DSO partial index would block multi-owner anyway.
  await supabase
    .from("dso_users")
    .update({ role: newRole })
    .eq("id", dsoUserId);

  // Audit log — record only when the role actually changed.
  if ((target.role as string) !== newRole) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      // Pull the target's display name for the summary
      const { data: targetRow } = await supabase
        .from("dso_users")
        .select("full_name")
        .eq("id", dsoUserId)
        .maybeSingle();
      const targetName = (targetRow?.full_name as string | null) ?? "a teammate";
      after(() => recordAuditEvent({
        dsoId: target.dso_id as string,
        actorUserId: user.id,
        eventKind: "team.role_changed",
        targetTable: "dso_users",
        targetId: dsoUserId,
        summary: `Changed ${targetName}'s role from ${(target.role as string).replace("_", " ")} to ${newRole.replace("_", " ")}`,
        metadata: {
          target_dso_user_id: dsoUserId,
          from_role: target.role,
          to_role: newRole,
        },
      }));
    }
  }

  revalidatePath("/employer/team");
}

/* ───────────────────────────────────────────────────────────────
 * Assign / re-assign hiring-manager locations
 *
 * Admin-only action that replaces an HM's entire location scope
 * with a new list. We delete all existing dso_user_locations rows
 * for the HM and insert one row per location_id in the new list.
 * ───────────────────────────────────────────────────────────── */

export async function assignHmLocations(formData: FormData): Promise<void> {
  const dsoUserId = String(formData.get("dso_user_id") ?? "").trim();
  const locationIds = formData.getAll("location_ids").map(String).filter(Boolean);
  if (!dsoUserId) return;

  const supabase = await createSupabaseServerClient();

  // Confirm caller is owner/admin and HM is in their DSO
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  // #83 Phase 2 — team.manage capability (was hard owner/admin).
  const { data: caller } = await supabase
    .from("dso_users")
    .select("dso_id, role, permission_overrides")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (
    !caller ||
    !can(
      caller.role as string,
      (caller as Record<string, unknown>).permission_overrides,
      "team.manage"
    )
  ) {
    return;
  }

  const { data: target } = await supabase
    .from("dso_users")
    .select("id, dso_id, role")
    .eq("id", dsoUserId)
    .maybeSingle();
  if (!target) return;
  if (target.role !== "hiring_manager") return;
  if (target.dso_id !== caller.dso_id) return;

  // Validate locations all belong to caller's DSO
  if (locationIds.length > 0) {
    const { data: validLocations } = await supabase
      .from("dso_locations")
      .select("id")
      .eq("dso_id", caller.dso_id as string)
      .in("id", locationIds);
    if ((validLocations ?? []).length !== locationIds.length) {
      return; // One or more invalid; silent no-op
    }
  }

  // Replace: delete + insert
  await supabase
    .from("dso_user_locations")
    .delete()
    .eq("dso_user_id", dsoUserId);

  if (locationIds.length > 0) {
    await supabase.from("dso_user_locations").insert(
      locationIds.map((locId) => ({
        dso_user_id: dsoUserId,
        dso_location_id: locId,
      }))
    );
  }

  revalidatePath("/employer/team");
}

/* ───────────────────────────────────────────────────────────────
 * Remove a teammate
 * ───────────────────────────────────────────────────────────── */

export async function removeTeammate(formData: FormData): Promise<void> {
  const dsoUserId = String(formData.get("dso_user_id") ?? "").trim();
  if (!dsoUserId) return;

  const supabase = await createSupabaseServerClient();

  // #83 Phase 2 — explicit actor gate (was RLS-only): team.manage + same DSO.
  const actor = await getActingMember(supabase);
  if (!actor || !memberCan(actor, "team.manage")) return;

  const { data: target } = await supabase
    .from("dso_users")
    .select("id, dso_id, role, auth_user_id")
    .eq("id", dsoUserId)
    .maybeSingle();
  if (!target) return;
  if ((target.dso_id as string) !== actor.dsoId) return;
  // Removing an OWNER is owner-gated (an admin can't remove the owner).
  if (target.role === "owner" && actor.role !== "owner") return;

  // Guard: don't remove the sole owner
  if (target.role === "owner") {
    const { count } = await supabase
      .from("dso_users")
      .select("*", { count: "exact", head: true })
      .eq("dso_id", target.dso_id as string)
      .eq("role", "owner");
    if ((count ?? 0) <= 1) return;
  }

  // Get the current user — guard against self-removal as the only admin
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user && target.auth_user_id === user.id) {
    // Allow self-removal only if there's at least one other admin/owner
    const { count: adminCount } = await supabase
      .from("dso_users")
      .select("*", { count: "exact", head: true })
      .eq("dso_id", target.dso_id as string)
      .in("role", ["owner", "admin"]);
    if ((adminCount ?? 0) <= 1) return;
  }

  await supabase.from("dso_users").delete().eq("id", dsoUserId);

  revalidatePath("/employer/team");
}
