"use server";

/**
 * Actions on the founder admin. Every one re-checks that the caller is a
 * founder; the layout gate only protects pages.
 */

import crypto from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import {
  createSupabaseServerClient,
  createSupabaseServiceRoleClient,
} from "@/lib/supabase/server";
import { isSuperadminEmail } from "@/lib/admin/gate";
import { recordAdminAudit } from "@/lib/admin/audit";
import { INTERNAL_DEVICE_COOKIE } from "@/lib/analytics/recording";
import { requireCrmAdmin } from "@/lib/crm/auth";
import { logCrmEvent } from "@/lib/crm/events";
import { sendEmail } from "@/lib/email/send";
import { TeamInvite } from "@/emails/employer/TeamInvite";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com";

export interface ActionResult {
  ok: boolean;
  message?: string;
}

async function founder() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isSuperadminEmail(user.email)) return null;
  const { data: row } = await supabase
    .from("admin_users")
    .select("id")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  return row ? user : null;
}

/** Stop counting this device's visits as traffic. */
export async function markInternalDevice(): Promise<void> {
  if (!(await founder())) return;
  (await cookies()).set({
    name: INTERNAL_DEVICE_COOKIE,
    value: "1",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 390,
  });
}

export async function saveGoal(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!(await founder())) return { ok: false, message: "Please sign in again." };
  const target = Number(formData.get("target"));
  const due = String(formData.get("due_on") ?? "");
  if (!Number.isInteger(target) || target < 1 || target > 10_000) {
    return { ok: false, message: "Enter a whole number, 1 or more." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return { ok: false, message: "Pick a date." };
  const admin = createSupabaseServiceRoleClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (admin as any)
    .from("founder_goals")
    .update({ target, due_on: due, updated_at: new Date().toISOString() })
    .eq("key", "paying_dsos");
  if (error) return { ok: false, message: "That didn't save. Try again." };
  revalidatePath("/admin");
  return { ok: true, message: "Saved" };
}

/** Send someone a fresh invite on their team's behalf, with a new 7 days. */
export async function resendInvite(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const user = await founder();
  if (!user) return { ok: false, message: "Please sign in again." };
  const dsoId = String(formData.get("dso_id") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const admin = createSupabaseServiceRoleClient();

  const { data: rows } = await admin
    .from("dso_invitations")
    .select("id, email, role, invited_by")
    .eq("dso_id", dsoId)
    .is("accepted_at", null)
    .is("revoked_at", null);
  const invite = (rows ?? []).find((r) => String(r.email).toLowerCase() === email);
  if (!invite) return { ok: false, message: "That invite is no longer open." };

  const token = crypto.randomBytes(32).toString("hex");
  const { error } = await admin
    .from("dso_invitations")
    .update({ token, expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString() })
    .eq("id", invite.id as string);
  if (error) return { ok: false, message: "That didn't work. Try again." };

  const [{ data: dso }, { data: inviter }] = await Promise.all([
    admin.from("dsos").select("name").eq("id", dsoId).maybeSingle(),
    admin.from("dso_users").select("full_name").eq("id", invite.invited_by as string).maybeSingle(),
  ]);
  const dsoName = (dso?.name as string | undefined) ?? "your team";
  const sent = await sendEmail({
    to: invite.email as string,
    subject: `You're invited to join ${dsoName} on DSO Hire`,
    template: "employer.team_invite",
    relatedDsoId: dsoId,
    react: TeamInvite({
      inviteeName: null,
      inviterName: (inviter?.full_name as string | null) ?? "Your teammate",
      dsoName,
      role: invite.role as string,
      acceptUrl: `${SITE_URL}/employer/invite/${token}`,
      expiresInDays: 7,
    }),
  });
  after(() =>
    recordAdminAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: "admin.quick_action.invite_resent",
      targetType: "dso",
      targetId: dsoId,
      summary: "Re-sent a team invite",
    })
  );
  revalidatePath("/admin");
  revalidatePath(`/admin/dso/${dsoId}`);
  return sent.ok ? { ok: true, message: "Sent" } : { ok: false, message: "The email didn't send. Try again." };
}

/** One tap after sending an InMail or email: log it and set the next nudge. */
export async function logTouch(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const session = await requireCrmAdmin();
  if (!session) return { ok: false, message: "Open the CRM first to confirm your code." };
  const accountId = String(formData.get("account_id") ?? "");
  const kind = formData.get("kind") === "email" ? "email" : "linkedin";
  const { supabase, me } = session;

  const { error } = await logCrmEvent(supabase, me, {
    account_id: accountId,
    contact_id: String(formData.get("contact_id") ?? "") || null,
    kind,
    body: kind === "email" ? "Sent an email" : "Sent a LinkedIn message",
  });
  if (error) return { ok: false, message: "That didn't save. Try again." };
  const next = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  await supabase
    .from("crm_accounts")
    .update({ next_step: "Follow up if no reply", next_step_due: next })
    .eq("id", accountId);
  await supabase
    .from("crm_accounts")
    .update({ status: "contacted" })
    .eq("id", accountId)
    .eq("status", "target");
  revalidatePath("/admin");
  return { ok: true, message: "Logged. I'll remind you in a week." };
}

export async function markLeadSpam(formData: FormData): Promise<void> {
  if (!(await founder())) return;
  const admin = createSupabaseServiceRoleClient();
  await admin
    .from("marketing_leads")
    .update({ status: "spam" })
    .eq("id", String(formData.get("lead_id") ?? ""));
  revalidatePath("/admin/leads");
  revalidatePath("/admin");
}
