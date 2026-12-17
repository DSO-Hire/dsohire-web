/**
 * The sales block on Today. Reads the CRM as the signed-in founder, so the
 * database's own rule (superadmin with a verified code) still decides.
 */

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TOUCH_KINDS } from "@/lib/crm/events";
import { todayCt } from "./format";

export interface SalesStep {
  accountId: string;
  account: string;
  step: string;
  due: string;
  contact: { id: string; name: string; title: string | null; linkedin: string | null; email: string | null } | null;
}
export interface SalesToday {
  locked: boolean;
  touchesThisWeek: number;
  due: SalesStep[];
  dueTotal: number;
  untouched: number;
}

/** Monday of the current week, Central time, as an ISO instant. */
export function weekStart(now: number): string {
  const today = new Date(`${todayCt(now)}T12:00:00Z`);
  const back = (today.getUTCDay() + 6) % 7;
  const monday = new Date(today.getTime() - back * 86_400_000).toISOString().slice(0, 10);
  return `${monday}T06:00:00Z`;
}

export async function loadSales(now: number): Promise<SalesToday> {
  const supabase = await createSupabaseServerClient();
  const empty: SalesToday = { locked: true, touchesThisWeek: 0, due: [], dueTotal: 0, untouched: 0 };
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") return empty;

  const [touches, steps, untouched] = await Promise.all([
    supabase
      .from("crm_events")
      .select("id", { count: "exact", head: true })
      .in("kind", TOUCH_KINDS)
      .gte("occurred_at", weekStart(now)),
    supabase
      .from("crm_accounts")
      .select(
        "id, name, next_step, next_step_due, crm_contacts(id, name, title, linkedin_url, email, do_not_contact_at, updated_at)",
        { count: "exact" }
      )
      .is("archived_at", null)
      .is("do_not_contact_at", null)
      .not("status", "in", "(customer,lost)")
      .not("next_step", "is", null)
      .lte("next_step_due", todayCt(now))
      .order("next_step_due", { ascending: false })
      .limit(8),
    supabase
      .from("crm_accounts")
      .select("id", { count: "exact", head: true })
      .is("archived_at", null)
      .is("do_not_contact_at", null)
      .is("last_touch_at", null)
      .in("fit_tier", ["A", "B"])
      .eq("status", "target"),
  ]);

  type Contact = {
    id: string;
    name: string;
    title: string | null;
    linkedin_url: string | null;
    email: string | null;
    do_not_contact_at: string | null;
    updated_at: string;
  };
  type Row = { id: string; name: string; next_step: string; next_step_due: string; crm_contacts: Contact[] | null };
  const due = ((steps.data ?? []) as unknown as Row[]).map((r) => {
    const people = (r.crm_contacts ?? [])
      .filter((c) => !c.do_not_contact_at)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    // The step usually names who it's for.
    const c = people.find((p) => r.next_step.includes(p.name.split(/\s+/).pop() ?? p.name)) ?? people[0];
    return {
      accountId: r.id,
      account: r.name,
      step: r.next_step,
      due: r.next_step_due,
      contact: c
        ? { id: c.id, name: c.name, title: c.title, linkedin: c.linkedin_url, email: c.email }
        : null,
    };
  });
  return {
    locked: false,
    touchesThisWeek: touches.count ?? 0,
    due,
    dueTotal: steps.count ?? due.length,
    untouched: untouched.count ?? 0,
  };
}
