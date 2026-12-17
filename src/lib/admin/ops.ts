/**
 * Loaders behind the founder admin. Each wraps one service-role RPC from
 * migration 20261217240000_founder_admin, which already leaves out test
 * offices, seeded rows and our own accounts.
 *
 * Fail-safe by design, but never silently: a failed loader returns null so
 * the page can say "couldn't load" instead of showing a false zero.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import { PRICING_TIERS, isPricingTier } from "@/lib/stripe/prices";

export interface PendingInvite {
  email: string;
  role: string;
  sent_at: string;
  expired: boolean;
  /** Set when they signed up on their own and sit in a different account. */
  other_account: string | null;
}
export interface Customer {
  id: string;
  name: string;
  slug: string;
  status: string;
  created_at: string;
  city: string | null;
  state: string | null;
  tier: string | null;
  sub_status: string | null;
  current_period_end: string | null;
  cancelling: boolean;
  paying: boolean;
  live_jobs: number;
  total_jobs: number;
  applications: number;
  locations: number;
  team: number;
  owner_name: string | null;
  owner_email: string | null;
  last_seen_at: string | null;
  invites: PendingInvite[];
  duplicate_of: string | null;
}
export interface OpsJob {
  id: string;
  title: string;
  status: string;
  visibility: string;
  confidential: boolean;
  distribution_enabled: boolean;
  role: string | null;
  dso_id: string;
  dso_name: string;
  posted_at: string | null;
  created_at: string;
  city: string | null;
  state: string | null;
  locations: number;
  pay_shown: boolean;
  views: number;
  views7: number;
  /** Viewers per day, oldest first, 14 days. */
  spark: number[];
  sources: { source: string; n: number }[];
  starts: number;
  applications: number;
  waiting: number;
  last_application_at: string | null;
}
export interface OpsApplication {
  id: string;
  created_at: string;
  job_id: string;
  job_title: string;
  dso_id: string;
  dso_name: string;
  candidate_id: string;
  /** First name and last initial. */
  applicant: string;
  guest: boolean;
  signed_in: boolean;
  source: string | null;
  place: { city: string | null; state: string | null } | null;
  stage: string | null;
  stage_kind: string | null;
  stage_entered_at: string | null;
  withdrawn_at: string | null;
  hired_at: string | null;
  has_resume: boolean;
  answered_at: string | null;
  last_office_at: string | null;
  last_office_read: boolean | null;
  last_office_emailed: boolean | null;
  last_applicant_at: string | null;
  last_applicant_read: boolean | null;
  interview_at: string | null;
}
export interface OpsCandidate {
  id: string;
  name: string | null;
  created_at: string;
  title: string | null;
  city: string | null;
  state: string | null;
  desired_roles: string[] | null;
  guest: boolean;
  discoverable: boolean;
  assessed: boolean;
  has_resume: boolean;
  channel: string | null;
  applications: number;
  last_seen_at: string | null;
}
export interface Pulse {
  days: { d: string; people: number; applications: number; candidates: number }[];
  candidates_total: number;
  discoverable: number;
  support_open: number;
  billing_attention: number;
}
export interface Activity {
  at: string;
  kind: string;
  title: string;
  detail: string;
  href: string;
}
export interface Health {
  sent: number;
  delivered: number;
  problems: number;
  stuck: number;
  by_kind: { template: string; n: number; delivered: number; problems: number; last_at: string }[];
  recent_problems: { id: string; template: string; status: string; created_at: string; error: string | null }[];
  broken: { id: string; created_at: string; sent_at: string | null; chk: string | null; title: string | null; application_id: string | null }[];
  alerts_waiting: number;
  messages_unsent: number;
  heartbeats: Record<string, string>;
}
export interface Goals {
  payingDsos: { target: number; dueOn: string | null };
  weeklyTouches: { target: number };
}

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T | null> {
  try {
    const admin = createSupabaseServiceRoleClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (admin as any).rpc(fn, args);
    if (error) {
      console.error(`[admin-ops] ${fn} failed`, error.message);
      return null;
    }
    return data as T;
  } catch (err) {
    console.error(`[admin-ops] ${fn} threw`, err);
    return null;
  }
}

export const loadCustomers = () => call<Customer[]>("admin_ops_customers");
export const loadJobs = () => call<OpsJob[]>("admin_ops_jobs");
export const loadJob = async (id: string) =>
  (await call<OpsJob[]>("admin_ops_jobs", { p_job_id: id }))?.[0] ?? null;
export const loadApplications = (jobId?: string) =>
  call<OpsApplication[]>("admin_ops_applications", { p_job_id: jobId ?? null, p_limit: 300 });
export const loadCandidates = () => call<OpsCandidate[]>("admin_ops_candidates", { p_limit: 500 });
export const loadPulse = () => call<Pulse>("admin_ops_pulse");
export const loadActivity = (limit = 30) => call<Activity[]>("admin_ops_activity", { p_limit: limit });
export const loadHealth = () => call<Health>("admin_ops_health");

export async function loadGoals(): Promise<Goals> {
  const goals: Goals = {
    payingDsos: { target: 2, dueOn: null },
    weeklyTouches: { target: 10 },
  };
  try {
    const admin = createSupabaseServiceRoleClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (admin as any).from("founder_goals").select("key, target, due_on");
    for (const g of (data ?? []) as { key: string; target: number; due_on: string | null }[]) {
      if (g.key === "paying_dsos") goals.payingDsos = { target: g.target, dueOn: g.due_on };
      if (g.key === "weekly_touches") goals.weeklyTouches = { target: g.target };
    }
  } catch (err) {
    console.error("[admin-ops] goals failed", err);
  }
  return goals;
}

/** Monthly list price across paying groups, in dollars. */
export function monthlyRevenue(customers: Customer[]): number {
  return customers
    .filter((c) => c.paying && isPricingTier(c.tier))
    .reduce((sum, c) => sum + PRICING_TIERS[c.tier as keyof typeof PRICING_TIERS].monthlyPrice, 0);
}

/** This week's total against last week's, from a daily series. */
export function weekOverWeek(
  days: Pulse["days"],
  key: "people" | "applications" | "candidates"
): { now: number; before: number } {
  const sum = (rows: Pulse["days"]) => rows.reduce((n, r) => n + r[key], 0);
  return { now: sum(days.slice(-7)), before: sum(days.slice(-14, -7)) };
}
