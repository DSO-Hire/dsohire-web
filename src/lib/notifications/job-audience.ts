/**
 * Who on a DSO's team is allowed to hear about a job: the single gate every
 * employer-facing email about a job, its applicants or its interviews goes
 * through.
 *
 * Mirrors the database's `user_can_access_job()` exactly, so an email never
 * tells someone about a job the app itself hides from them:
 *
 *   1. Same DSO (only that DSO's dso_users rows are loaded).
 *   2. Owner, admin and recruiter see every location. A hiring manager sees
 *      a job only if one of its locations is in their dso_user_locations.
 *   3. A confidential job is visible only to owners, admins and teammates
 *      assigned in job_team_access.
 *
 * A removed teammate has no dso_users row, so they are never included, even
 * though their login email still exists.
 *
 * Service role on purpose: this runs from server actions and crons whose RLS
 * context is the candidate or nobody.
 */

import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

type Admin = ReturnType<typeof createSupabaseServiceRoleClient>;

export type TeamRole = "owner" | "admin" | "recruiter" | "hiring_manager";

export interface JobAudienceMember {
  dsoUserId: string;
  authUserId: string;
  fullName: string | null;
  role: TeamRole;
}

export interface JobAccessFacts {
  confidential: boolean;
  jobLocationIds: string[];
  /** dso_users.id values assigned in job_team_access. */
  assignedDsoUserIds: string[];
  /** dso_users.id -> location ids from dso_user_locations. */
  managerLocations: Map<string, string[]>;
}

/** The pure rule, split out so it can be tested without a database. */
export function memberCanAccessJob(
  member: { dsoUserId: string; role: TeamRole },
  job: JobAccessFacts,
): boolean {
  const ownerOrAdmin = member.role === "owner" || member.role === "admin";
  const seesLocation =
    ownerOrAdmin ||
    member.role === "recruiter" ||
    (job.managerLocations.get(member.dsoUserId) ?? []).some((id) =>
      job.jobLocationIds.includes(id),
    );
  if (!seesLocation) return false;
  if (!job.confidential) return true;
  return ownerOrAdmin || job.assignedDsoUserIds.includes(member.dsoUserId);
}

/**
 * Team members of `dsoId` who may see `jobId`, optionally limited to some
 * roles. Returns [] (sends nothing) when the job isn't this DSO's or can't be
 * read: a failed lookup must never widen the audience.
 */
export async function getJobAudience(
  params: { jobId: string; dsoId: string; roles?: TeamRole[] },
  admin: Admin = createSupabaseServiceRoleClient(),
): Promise<JobAudienceMember[]> {
  const { jobId, dsoId, roles } = params;

  const { data: job, error: jobErr } = await admin
    .from("jobs")
    .select("id, dso_id, confidential")
    .eq("id", jobId)
    .maybeSingle();
  if (jobErr || !job || job.dso_id !== dsoId) return [];

  const [{ data: members }, { data: jobLocs }, { data: assigned }] = await Promise.all([
    admin.from("dso_users").select("id, auth_user_id, full_name, role").eq("dso_id", dsoId),
    admin.from("job_locations").select("location_id").eq("job_id", jobId),
    admin.from("job_team_access").select("dso_user_id").eq("job_id", jobId),
  ]);

  const rows = ((members ?? []) as Array<{
    id: string;
    auth_user_id: string;
    full_name: string | null;
    role: TeamRole;
  }>).filter((m) => !roles || roles.includes(m.role));
  if (rows.length === 0) return [];

  const managerIds = rows.filter((m) => m.role === "hiring_manager").map((m) => m.id);
  const managerLocations = new Map<string, string[]>();
  if (managerIds.length > 0) {
    const { data: scoped } = await admin
      .from("dso_user_locations")
      .select("dso_user_id, dso_location_id")
      .in("dso_user_id", managerIds);
    for (const r of (scoped ?? []) as Array<{ dso_user_id: string; dso_location_id: string }>) {
      const list = managerLocations.get(r.dso_user_id) ?? [];
      list.push(r.dso_location_id);
      managerLocations.set(r.dso_user_id, list);
    }
  }

  const facts: JobAccessFacts = {
    confidential: Boolean(job.confidential),
    jobLocationIds: ((jobLocs ?? []) as Array<{ location_id: string }>).map((r) => r.location_id),
    assignedDsoUserIds: ((assigned ?? []) as Array<{ dso_user_id: string }>).map((r) => r.dso_user_id),
    managerLocations,
  };

  return rows
    .filter((m) => memberCanAccessJob({ dsoUserId: m.id, role: m.role }, facts))
    .map((m) => ({
      dsoUserId: m.id,
      authUserId: m.auth_user_id,
      fullName: m.full_name,
      role: m.role,
    }));
}

/** True if this login is a current teammate at `dsoId` who may see `jobId`. */
export async function authUserCanAccessJob(
  params: { authUserId: string; jobId: string; dsoId: string },
  admin: Admin = createSupabaseServiceRoleClient(),
): Promise<boolean> {
  const audience = await getJobAudience({ jobId: params.jobId, dsoId: params.dsoId }, admin);
  return audience.some((m) => m.authUserId === params.authUserId);
}
