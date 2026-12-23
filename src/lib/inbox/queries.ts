/**
 * Inbox thread queries (Phase 4.8 — Inbox v0).
 *
 * Server-side only (called from server actions or server components).
 * Both helpers return `InboxThread[]` sorted by last_message_at desc.
 *
 * Strategy: pull every application the caller can see (RLS handles the
 * scoping), pull every application_messages row in one query, group +
 * project the latest message + unread count per application, and join
 * the archive flags. Two-to-three round trips total.
 *
 * Why not a Postgres view: the inbox shape needs to know the calling
 * user's auth.uid() to compute `unread_count` (count = messages from
 * the OTHER side, where THIS side has not yet marked read_at). A view
 * with auth.uid() works in theory, but per-row recomputation gets
 * expensive at scale. Hand-rolled aggregation in app code is cheap and
 * gives us the exact shape we need.
 */

import { loadOwnApplicationJobs } from "@/lib/candidate/own-jobs";
import { candidateVisibleStatuses } from "@/lib/candidate-updates/visible";
import { CANDIDATE_KIND_LABELS } from "@/lib/applications/stages";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { resolveCandidateApplicationAffiliations } from "@/lib/dso/affiliation-display";
import type { InboxThread } from "./types";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

interface MessageRowMin {
  application_id: string;
  sender_role: "candidate" | "employer";
  body: string;
  created_at: string;
  read_at: string | null;
  deleted_at: string | null;
  event_kind: string | null;
}

// Selector used by the per-thread message fetches in inbox + detail pages.
// Single-level embed for application_message_attachments — keep this hop
// SHALLOW to avoid the GenericStringError trap that fires on multi-level
// `foo:foo(... bar:bar(...))` chains (Vercel build-breaker, see
// feedback_supabase_nested_embed_generic_string_error.md).
export const APPLICATION_MESSAGE_SELECT =
  "id, application_id, sender_user_id, sender_role, sender_dso_user_id, body, read_at, created_at, updated_at, edited_at, deleted_at, event_kind, kind, payload, application_message_attachments(id, message_id, storage_path, file_name, mime_type, size_bytes, created_at)";

/**
 * Project a row returned by APPLICATION_MESSAGE_SELECT into the shape the
 * client component expects. PostgREST returns the embedded relation as an
 * array (0..N), so we rename it to `attachments` for the consumer.
 */
export function projectApplicationMessageRow<
  T extends Record<string, unknown>
>(row: T): Record<string, unknown> {
  const atts = (row.application_message_attachments as
    | Array<Record<string, unknown>>
    | null
    | undefined) ?? [];
  return {
    id: row.id,
    application_id: row.application_id,
    sender_user_id: row.sender_user_id,
    sender_role: row.sender_role,
    sender_dso_user_id: row.sender_dso_user_id,
    body: row.body,
    read_at: row.read_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    edited_at: row.edited_at,
    deleted_at: row.deleted_at,
    event_kind: row.event_kind,
    kind: row.kind,
    payload: row.payload,
    attachments: atts,
  };
}

/* ──────────────────────────────────────────────────────────────
 * Employer inbox
 *
 * Returns one thread per application in the caller's DSO that has at
 * least one message OR that the caller has explicitly archived.
 * ─────────────────────────────────────────────────────────── */

export async function getEmployerInboxThreads(
  supabase: SupabaseClient,
  authUserId: string,
  dsoId: string
): Promise<InboxThread[]> {
  const [
    appsResult,
    messagesResult,
    archiveResult,
    notesResult,
  ] = await Promise.all([
    supabase
      .from("applications")
      .select(
        `id, candidate_id, job_id,
         stage:dso_pipeline_stages!stage_id(kind, label),
         jobs:jobs!inner(id, title, dso_id),
         candidate:candidates(id, full_name, avatar_url)`
      )
      .eq("jobs.dso_id", dsoId),
    supabase
      .from("application_messages")
      .select("application_id, sender_role, body, created_at, read_at, deleted_at, event_kind")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("inbox_archived_threads")
      .select("application_id")
      .eq("auth_user_id", authUserId),
    // Internal team notes (Lane 4) — RLS scopes to DSO members; the
    // candidate query builder never runs this. Ordered desc so the
    // FIRST row per application is its latest note.
    supabase
      .from("application_comments")
      .select("application_id, body, created_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
  ]);

  if (appsResult.error) {
    console.error("[inbox] employer apps query", appsResult.error);
  }
  if (messagesResult.error) {
    console.error("[inbox] employer messages query", messagesResult.error);
  }

  const apps = (appsResult.data ?? []) as unknown as Array<
    Record<string, unknown>
  >;
  const messages = (messagesResult.data ?? []) as MessageRowMin[];
  const archivedSet = new Set(
    (archiveResult.data ?? []).map(
      (r) => (r as Record<string, unknown>).application_id as string
    )
  );

  // Latest-note + count per application (rows arrive newest-first).
  const notesByApp = new Map<
    string,
    { count: number; latest_body: string; latest_at: string }
  >();
  for (const r of (notesResult.data ?? []) as Array<{
    application_id: string;
    body: string;
    created_at: string;
  }>) {
    const existing = notesByApp.get(r.application_id);
    if (existing) {
      existing.count += 1;
    } else {
      notesByApp.set(r.application_id, {
        count: 1,
        latest_body: r.body,
        latest_at: r.created_at,
      });
    }
  }

  // Pull every job_location row for the jobs we just loaded so the
  // employer Location dropdown filter has names. Each application
  // gets the FIRST location of its job — multi-location jobs collapse
  // to one for filter purposes (still discoverable via job filter).
  const jobIds = Array.from(
    new Set(
      apps
        .map((a) => {
          const j = a.jobs as Record<string, unknown> | null;
          return j ? (j.id as string) : null;
        })
        .filter((id): id is string => Boolean(id))
    )
  );
  const jobToLocation = new Map<string, { id: string; name: string }>();
  if (jobIds.length > 0) {
    const { data: jl } = await supabase
      .from("job_locations")
      .select("job_id, location:dso_locations(id, name, city, state)")
      .in("job_id", jobIds);
    for (const row of (jl ?? []) as Array<Record<string, unknown>>) {
      const jobId = row.job_id as string;
      if (jobToLocation.has(jobId)) continue; // first location wins
      const loc = row.location as Record<string, unknown> | null;
      if (!loc) continue;
      const id = loc.id as string;
      const name =
        (loc.name as string | null) ??
        [loc.city, loc.state].filter(Boolean).join(", ") ??
        "Unnamed";
      jobToLocation.set(jobId, { id, name });
    }
  }

  return composeThreads({
    apps,
    messages,
    archivedSet,
    jobToLocation,
    audience: "employer",
    notesByApp,
  });
}

/* ──────────────────────────────────────────────────────────────
 * Candidate inbox
 *
 * Returns one thread per application the candidate has submitted
 * that has at least one message OR is archived.
 * ─────────────────────────────────────────────────────────── */

export async function getCandidateInboxThreads(
  supabase: SupabaseClient,
  authUserId: string,
  candidateId: string
): Promise<InboxThread[]> {
  const [
    appsResult,
    messagesResult,
    archiveResult,
  ] = await Promise.all([
    supabase
      .from("my_applications")
      .select("id, candidate_id, job_id, affiliation_revealed")
      .eq("candidate_id", candidateId),
    supabase
      .from("application_messages")
      .select("application_id, sender_role, body, created_at, read_at, deleted_at, event_kind")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("inbox_archived_threads")
      .select("application_id")
      .eq("auth_user_id", authUserId),
  ]);

  if (appsResult.error) {
    console.error("[inbox] candidate apps query", appsResult.error);
  }
  if (messagesResult.error) {
    console.error("[inbox] candidate messages query", messagesResult.error);
  }

  // Load the jobs separately: a candidate can only read live jobs, so an
  // embed dropped the whole conversation once a job was filled or paused.
  const ownApps = (appsResult.data ?? []) as Array<Record<string, unknown>>;
  const jobById = new Map(
    (await loadOwnApplicationJobs(ownApps.map((a) => a.job_id as string))).map(
      (j) => [j.id, j]
    )
  );
  const apps = ownApps
    .filter((a) => jobById.has(a.job_id as string))
    .map((a): Record<string, unknown> => ({
      ...a,
      jobs: jobById.get(a.job_id as string),
    }));
  const messages = (messagesResult.data ?? []) as MessageRowMin[];
  const archivedSet = new Set(
    (archiveResult.data ?? []).map(
      (r) => (r as Record<string, unknown>).application_id as string
    )
  );

  // Affiliation display per application (Phase 4.5.b launch-blocker).
  // Service-role resolver — the candidate-RLS path through
  // job_locations + dso_locations was returning empty silently, which
  // leaked the DSO name AND DSO logo as the thread peer (caught by
  // Cam's stress test 2026-05-08 PM). Helper returns name + avatar +
  // isCorporate per app; we patch BOTH peer.display_name and
  // peer.avatar_url so the masked thread doesn't ship the corporate
  // logo while hiding the corporate name.
  const appIdsForAffiliation = apps
    .map((a) => a.id as string)
    .filter((id): id is string => Boolean(id));
  const [affiliationByAppId, visible] = await Promise.all([
    appIdsForAffiliation.length > 0
      ? resolveCandidateApplicationAffiliations(appIdsForAffiliation)
      : new Map(),
    candidateVisibleStatuses(appIdsForAffiliation),
  ]);
  // Our wording for what they may see, never the office's stage or its name.
  for (const a of apps) {
    const kind = visible.get(a.id as string)?.kind ?? "open";
    a.stage = { kind, label: CANDIDATE_KIND_LABELS[kind] };
  }

  const threads = composeThreads({
    apps,
    messages,
    archivedSet,
    jobToLocation: new Map(),
    audience: "candidate",
  });

  // Patch each candidate-side thread peer to use the resolved display
  // name AND avatar URL. Keeping this outside composeThreads keeps
  // that helper audience-agnostic — the affiliation logic only
  // applies when the candidate is the viewer.
  return threads.map((t) => {
    const aff = affiliationByAppId.get(t.application_id);
    if (!aff) return t;
    return {
      ...t,
      peer: {
        ...t.peer,
        display_name: aff.name,
        avatar_url: aff.avatarUrl,
      },
    };
  });
}

/* ──────────────────────────────────────────────────────────────
 * Total unread count for the rail badge
 *
 * Audience-aware: counts messages where sender_role is the OPPOSITE
 * of the caller's audience and read_at IS NULL. RLS already restricts
 * which messages this auth.uid() can see, so we just have to filter
 * by the relevant sender_role.
 * ─────────────────────────────────────────────────────────── */

export async function getUnreadCount(
  supabase: SupabaseClient,
  audience: "candidate" | "employer"
): Promise<number> {
  const otherSide = audience === "candidate" ? "employer" : "candidate";
  const { count } = await supabase
    .from("application_messages")
    .select("id", { count: "exact", head: true })
    .eq("sender_role", otherSide)
    .is("read_at", null)
    .is("deleted_at", null);
  return count ?? 0;
}

/**
 * Per-new-application counter for the EMPLOYER Applications nav badge.
 * Counts applications currently sitting in any pipeline stage with
 * `kind = 'open'` — i.e. ones the recruiter hasn't moved out of the
 * inbound queue yet. Withdrawn applications are excluded. RLS scopes
 * to the user's DSO automatically.
 *
 * v0 definition: "new" = still in the open kind. A future "viewed by
 * this specific user" granularity would require a per-(user, app)
 * tracking column — defer until there's a UX ask for it.
 */
export async function getNewApplicationCount(
  supabase: SupabaseClient
): Promise<number> {
  const { count } = await supabase
    .from("applications")
    .select("id, stage:dso_pipeline_stages!inner(kind)", {
      count: "exact",
      head: true,
    })
    .eq("stage.kind", "open")
    .is("withdrawn_at", null);
  return count ?? 0;
}

/* ──────────────────────────────────────────────────────────────
 * Internal: shape rows into InboxThread[]
 * ─────────────────────────────────────────────────────────── */

function composeThreads({
  apps,
  messages,
  archivedSet,
  jobToLocation,
  audience,
  notesByApp,
}: {
  apps: Array<Record<string, unknown>>;
  messages: MessageRowMin[];
  archivedSet: Set<string>;
  jobToLocation: Map<string, { id: string; name: string }>;
  audience: "candidate" | "employer";
  /** Employer-only — latest internal note + count per application.
   * Candidate callers omit this entirely (notes never cross the wall). */
  notesByApp?: Map<
    string,
    { count: number; latest_body: string; latest_at: string }
  >;
}): InboxThread[] {
  // Bucket messages by application; first message in each bucket is the
  // most recent (queries.ts ordered desc).
  const bucketed = new Map<string, MessageRowMin[]>();
  for (const m of messages) {
    const list = bucketed.get(m.application_id) ?? [];
    list.push(m);
    bucketed.set(m.application_id, list);
  }

  const otherSide = audience === "candidate" ? "employer" : "candidate";

  const threads: InboxThread[] = [];
  for (const app of apps) {
    const appId = app.id as string;
    const msgs = bucketed.get(appId) ?? [];
    const hasAnyMessage = msgs.length > 0;
    const isArchived = archivedSet.has(appId);
    // Skip applications with NO messages AND not archived — they're
    // not really "threads" yet.
    if (!hasAnyMessage && !isArchived) continue;

    const last = msgs[0] ?? null;
    const unread = msgs.filter(
      (m) => m.sender_role === otherSide && m.read_at === null
    ).length;

    // "Awaiting you" = the latest HUMAN message came from the other
    // side. System events (event_kind non-null) don't count as a reply
    // — moving a stage doesn't answer a candidate's question.
    const lastHuman = msgs.find((m) => m.event_kind === null) ?? null;
    const awaitingReply =
      lastHuman !== null && lastHuman.sender_role === otherSide;

    const noteInfo = notesByApp?.get(appId) ?? null;

    let peer: InboxThread["peer"];
    let stage: string | null = null;
    let locationId: string | null = null;
    let locationName: string | null = null;
    let jobId: string;
    let jobTitle: string;

    if (audience === "employer") {
      const candidate = app.candidate as Record<string, unknown> | null;
      peer = {
        display_name:
          (candidate?.full_name as string | null) ?? "(name not provided)",
        avatar_url: (candidate?.avatar_url as string | null) ?? null,
      };
      // The stage row's kind is the canonical pipeline-stage signal post-
      // Track-B (applications.status column is gone). Surface as `stage`
      // on the thread so the rendering layer doesn't have to know which
      // column we read it from.
      const stageRel = app.stage as
        | { kind: string; label: string | null }
        | Array<{ kind: string; label: string | null }>
        | null;
      const stageRow = Array.isArray(stageRel)
        ? stageRel[0] ?? null
        : stageRel;
      stage = (stageRow?.kind as string | null) ?? null;
      const job = app.jobs as Record<string, unknown>;
      jobId = job.id as string;
      jobTitle = job.title as string;
      const loc = jobToLocation.get(jobId);
      locationId = loc?.id ?? null;
      locationName = loc?.name ?? null;
    } else {
      const job = app.jobs as Record<string, unknown>;
      // getCandidateInboxThreads fills in the name this candidate may see.
      peer = { display_name: "Hiring team", avatar_url: null };
      jobId = job.id as string;
      jobTitle = job.title as string;
    }

    threads.push({
      application_id: appId,
      job_id: jobId,
      job_title: jobTitle,
      peer,
      last_message_at: last?.created_at ?? null,
      last_message_preview: last ? preview(last.body) : null,
      last_message_sender_role: last?.sender_role ?? null,
      last_message_event_kind: last?.event_kind ?? null,
      unread_count: unread,
      archived: isArchived,
      stage,
      location_id: locationId,
      location_name: locationName,
      awaiting_reply: awaitingReply,
      notes_count: noteInfo?.count ?? 0,
      latest_note_preview: noteInfo ? preview(noteInfo.latest_body) : null,
      latest_note_at: noteInfo?.latest_at ?? null,
    });
  }

  threads.sort((a, b) => {
    const at = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
    const bt = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
    return bt - at;
  });

  return threads;
}

function preview(body: string): string {
  const clean = body.trim().replace(/\s+/g, " ");
  return clean.length > 140 ? `${clean.slice(0, 137)}…` : clean;
}
