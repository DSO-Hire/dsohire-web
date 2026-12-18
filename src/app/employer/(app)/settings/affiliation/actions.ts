"use server";

/**
 * /employer/settings/affiliation server actions.
 *
 * Updates the DSO's affiliation_reveal_policy. RLS already restricts
 * dsos.update to owner/admin DSO members for their own DSO; this action
 * shapes errors for the form rather than relying on a raw RLS deny.
 */

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { demoWriteBlockError } from "@/lib/demo/mode";
import { can } from "@/lib/permissions/capabilities";
import { recordAuditEvent } from "@/lib/audit/record";

export type AffiliationRevealPolicy =
  | "never"
  | "after_hire"
  | "per_application";

export type CorporateAffiliationPolicy = "strict" | "permissive";

export interface AffiliationActionState {
  ok: boolean;
  error?: string;
  message?: string;
}

const VALID_POLICIES = new Set<AffiliationRevealPolicy>([
  "never",
  "after_hire",
  "per_application",
]);

// Audit-summary copy for policy values.
const POLICY_LABEL: Record<AffiliationRevealPolicy, string> = {
  never: "Never",
  after_hire: "After hire",
  per_application: "Per application",
};

export async function updateAffiliationRevealPolicy(
  _prev: AffiliationActionState,
  formData: FormData
): Promise<AffiliationActionState> {
  const policyRaw = String(formData.get("policy") ?? "").trim();
  if (!VALID_POLICIES.has(policyRaw as AffiliationRevealPolicy)) {
    return {
      ok: false,
      error: "Pick one of the three reveal options before saving.",
    };
  }
  const policy = policyRaw as AffiliationRevealPolicy;

  const supabase = await createSupabaseServerClient();

  // Demo Mode: read-only sessions cannot write.
  const demoBlock = await demoWriteBlockError(supabase);
  if (demoBlock) return { ok: false, error: demoBlock };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in required." };

  const { data: dsoUser } = await supabase
    .from("dso_users")
    .select("dso_id, role, permission_overrides")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!dsoUser) return { ok: false, error: "No DSO membership." };
  // #83 Phase 2 — settings.manage capability (was hard owner/admin).
  if (
    !can(
      dsoUser.role as string,
      (dsoUser as Record<string, unknown>).permission_overrides,
      "settings.manage"
    )
  ) {
    return {
      ok: false,
      error: "You don't have permission to change the affiliation policy.",
    };
  }

  // Read prior value so the audit summary can show "Never → Per
  // application" or similar.
  const { data: priorRow } = await supabase
    .from("dsos")
    .select("affiliation_reveal_policy")
    .eq("id", dsoUser.dso_id)
    .maybeSingle();
  const priorPolicy =
    (priorRow?.affiliation_reveal_policy as AffiliationRevealPolicy | null) ??
    null;

  const { error } = await supabase
    .from("dsos")
    .update({ affiliation_reveal_policy: policy })
    .eq("id", dsoUser.dso_id);

  if (error) {
    return { ok: false, error: error.message };
  }

  // Audit log (Phase 4.5.e).
  if (priorPolicy !== policy) {
    void recordAuditEvent({
      dsoId: dsoUser.dso_id as string,
      actorUserId: user.id,
      eventKind: "settings.affiliation_policy_changed",
      targetTable: "dsos",
      targetId: dsoUser.dso_id as string,
      summary: `Changed affiliation reveal policy from ${POLICY_LABEL[priorPolicy ?? "never"]} to ${POLICY_LABEL[policy]}`,
      metadata: { from: priorPolicy, to: policy },
    });
  }

  // Affiliation policy changes affect candidate-facing render paths
  // immediately. Bust their caches so the next render reflects the
  // new policy.
  revalidatePath("/employer/settings/affiliation");
  revalidatePath("/candidate/applications", "page");
  revalidatePath("/candidate/dashboard");
  return { ok: true, message: "Saved." };
}

// ═══════════════════════════════════════════════════════════════════════
// updateCorporateAffiliationPolicy — 5G.a addendum (2026-05-13)
// ═══════════════════════════════════════════════════════════════════════
//
// Controls how the AI JD generator + (future) corporate-scope public
// surfaces resolve the DSO name when a job has no anchor location.
// Default 'strict' per legal-shield posture.

const VALID_CORPORATE_POLICIES = new Set<CorporateAffiliationPolicy>([
  "strict",
  "permissive",
]);

const CORPORATE_POLICY_LABEL: Record<CorporateAffiliationPolicy, string> = {
  strict: "Strict (mask if any location is private)",
  permissive: "Permissive (expose if any location is public)",
};

export async function updateCorporateAffiliationPolicy(
  _prev: AffiliationActionState,
  formData: FormData
): Promise<AffiliationActionState> {
  const policyRaw = String(formData.get("policy") ?? "").trim();
  if (!VALID_CORPORATE_POLICIES.has(policyRaw as CorporateAffiliationPolicy)) {
    return {
      ok: false,
      error: "Pick a corporate affiliation policy before saving.",
    };
  }
  const policy = policyRaw as CorporateAffiliationPolicy;

  const supabase = await createSupabaseServerClient();

  // Demo Mode: read-only sessions cannot write.
  const demoBlock = await demoWriteBlockError(supabase);
  if (demoBlock) return { ok: false, error: demoBlock };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in required." };

  const { data: dsoUser } = await supabase
    .from("dso_users")
    .select("dso_id, role, permission_overrides")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!dsoUser) return { ok: false, error: "No DSO membership." };
  // #83 Phase 2 — settings.manage capability (was hard owner/admin).
  if (
    !can(
      dsoUser.role as string,
      (dsoUser as Record<string, unknown>).permission_overrides,
      "settings.manage"
    )
  ) {
    return {
      ok: false,
      error:
        "You don't have permission to change the corporate affiliation policy.",
    };
  }

  const { data: priorRow } = await supabase
    .from("dsos")
    .select("corporate_affiliation_policy")
    .eq("id", dsoUser.dso_id)
    .maybeSingle();
  const priorPolicy =
    (priorRow?.corporate_affiliation_policy as
      | CorporateAffiliationPolicy
      | null) ?? "strict";

  const { error } = await supabase
    .from("dsos")
    .update({ corporate_affiliation_policy: policy })
    .eq("id", dsoUser.dso_id);

  if (error) {
    return { ok: false, error: error.message };
  }

  if (priorPolicy !== policy) {
    void recordAuditEvent({
      dsoId: dsoUser.dso_id as string,
      actorUserId: user.id,
      eventKind: "settings.corporate_affiliation_policy_changed",
      targetTable: "dsos",
      targetId: dsoUser.dso_id as string,
      summary: `Changed corporate affiliation policy from ${CORPORATE_POLICY_LABEL[priorPolicy]} to ${CORPORATE_POLICY_LABEL[policy]}`,
      metadata: { from: priorPolicy, to: policy },
    });
  }

  revalidatePath("/employer/settings/affiliation");
  return { ok: true, message: "Saved." };
}

// ═══════════════════════════════════════════════════════════════════════
// updateDefaultPublicAffiliation (2026-12-18)
// ═══════════════════════════════════════════════════════════════════════
// The starting privacy for every new practice (add, bulk import,
// onboarding). Existing practices are untouched.

export async function updateDefaultPublicAffiliation(
  _prev: AffiliationActionState,
  formData: FormData
): Promise<AffiliationActionState> {
  const raw = String(formData.get("default_public_affiliation") ?? "");
  if (raw !== "true" && raw !== "false") {
    return { ok: false, error: "Pick one of the two options before saving." };
  }
  const value = raw === "true";

  const supabase = await createSupabaseServerClient();
  const demoBlock = await demoWriteBlockError(supabase);
  if (demoBlock) return { ok: false, error: demoBlock };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in required." };

  const { data: dsoUser } = await supabase
    .from("dso_users")
    .select("dso_id, role, permission_overrides")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!dsoUser) return { ok: false, error: "No DSO membership." };
  if (
    !can(
      dsoUser.role as string,
      (dsoUser as Record<string, unknown>).permission_overrides,
      "settings.manage"
    )
  ) {
    return { ok: false, error: "You don't have permission to change this setting." };
  }

  const { error } = await supabase
    .from("dsos")
    .update({ default_public_affiliation: value })
    .eq("id", dsoUser.dso_id);
  if (error) return { ok: false, error: error.message };

  void recordAuditEvent({
    dsoId: dsoUser.dso_id as string,
    actorUserId: user.id,
    eventKind: "settings.default_affiliation_changed",
    targetTable: "dsos",
    targetId: dsoUser.dso_id as string,
    summary: value
      ? "New practices now show the group name by default"
      : "New practices now hide the group name by default",
    metadata: { default_public_affiliation: value },
  });

  revalidatePath("/employer/settings/affiliation");
  revalidatePath("/employer/locations/new");
  return { ok: true, message: "Saved." };
}
