/**
 * /employer/jobs/[id] — pipeline-first per-job page (Phase 4.7.a).
 *
 * Renders the kanban inline as the default view. The wizard edit
 * surface lives at `/employer/jobs/[id]/edit`. The legacy
 * `/employer/jobs/[id]/applications` URL still works but redirects
 * to this page (URL canonicalization).
 *
 * Top-of-page actions cluster:
 *   • Edit job → /employer/jobs/[id]/edit
 *   • View public listing (when status=active)
 *   • Status actions (Close / Reopen) via the existing JobStatusActions
 *
 * Data-fetching duplicates the logic from the old
 * /applications/page.tsx — we deliberately keep one server file per
 * route rather than a shared helper for now; the next refactor pass
 * can extract a `fetchKanbanData` if a third consumer appears.
 */

import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { ArrowLeft, Copy, Download, ExternalLink, Lock, MapPin, Pencil, Users } from "lucide-react";
import { loadTellStates } from "@/lib/candidate-updates/tell-states";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ApplicationsBoard,
  type BoardView,
} from "./applications/applications-board";
import type { KanbanApplication } from "./applications/kanban-board";
import {
  isTagColor,
  type ApplicationTag,
  type TagColor,
} from "@/lib/applications/tags";
import type { PipelineStage, StageKind } from "@/lib/applications/stages";
import { getStageDwellNorms } from "@/lib/applications/stage-dwell";
import { getPracticeFitForJob } from "@/lib/practice-fit/get-or-compute";
import type { FitResult } from "@/lib/practice-fit/types";
import { JobStatusActions, JobVisibilityToggle } from "./status-actions";
import { Eyebrow } from "@/components/brand/eyebrow";
import { ShareToLinkedIn } from "@/components/share-to-linkedin";
import { cloneJob } from "../actions";
import {
  getPerJobAnalytics,
  getJobFunnel,
  getJobStageDwell,
} from "@/lib/analytics/metrics";
import { PerJobAnalyticsCard } from "@/components/analytics/per-job-analytics-card";
import { FunnelChart } from "@/components/analytics/funnel-chart";
import { StageDwellCard } from "@/components/analytics/stage-dwell-card";
import { getSmartPicks } from "@/lib/talent-pool/smart-picks";
import { SmartPicksCard } from "@/components/talent-pool/smart-picks-card";
import { HelpDrawer } from "@/components/help/help-drawer";
import { HelpDisclosure } from "@/components/help/help-disclosure";
import { Coachmark } from "@/components/help/coachmark";
import type { Metadata } from "next";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: job } = await supabase
    .from("jobs")
    .select("title")
    .eq("id", id)
    .maybeSingle();
  return {
    title: job ? `${job.title as string} · Pipeline` : "Pipeline",
  };
}

export default async function PerJobPipelinePage({
  params,
  searchParams,
}: PageProps) {
  const { id: jobId } = await params;
  const sp = await searchParams;
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/employer/sign-in");

  const { data: dsoUser } = await supabase
    .from("dso_users")
    .select("dso_id, role")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (!dsoUser) redirect("/employer/onboarding");

  // Hiring managers don't get bulk actions (locked decision 2026-05-05).
  const canBulkAct = dsoUser.role !== "hiring_manager";

  const { data: job } = await supabase
    .from("jobs")
    .select("id, title, dso_id, status, applications_count, views, scope, visibility")
    .eq("id", jobId)
    .eq("dso_id", dsoUser.dso_id)
    .maybeSingle();
  if (!job) notFound();

  // 5G.d — corporate jobs edit through the parallel corporate edit surface.
  const editHref =
    (job.scope as string | null) === "corporate"
      ? `/employer/jobs/${jobId}/edit/corporate`
      : `/employer/jobs/${jobId}/edit`;

  // Pull the DSO's pipeline stages once — drives both the kanban columns
  // and the per-application kind lookup. visibleStages() ordering happens
  // in the board.
  const [
    { data: rawStages, error: stagesErr },
    { data: rawApps, error: appsErr },
  ] = await Promise.all([
    supabase
      .from("dso_pipeline_stages")
      .select(
        "id, dso_id, kind, label, slug, sort_order, is_hidden, is_default, color_class"
      )
      .eq("dso_id", dsoUser.dso_id as string)
      .order("sort_order", { ascending: true }),
    supabase
      .from("applications")
      .select(
        "id, job_id, candidate_id, stage_id, created_at, stage_entered_at, pipeline_position, knockout_failed_questions"
      )
      .eq("job_id", jobId)
      .order("created_at", { ascending: false }),
  ]);
  if (stagesErr) {
    console.warn("[per-job page] dso_pipeline_stages fetch failed", stagesErr);
  }
  const stages = (rawStages ?? []) as PipelineStage[];
  const stageById = new Map(stages.map((s) => [s.id, s]));

  if (appsErr) {
    console.warn("[per-job page] applications fetch failed", appsErr);
  }

  type AppRow = {
    id: string;
    job_id: string;
    candidate_id: string;
    stage_id: string;
    created_at: string;
    stage_entered_at: string;
    pipeline_position: number | null;
    knockout_failed_questions: string[] | null;
  };
  const apps = (rawApps ?? []) as AppRow[];

  const candidateIds = Array.from(new Set(apps.map((a) => a.candidate_id)));
  const appIds = apps.map((a) => a.id);

  // None of these depend on each other, so they load together. One at a time
  // they added over a second before anything showed.
  const [
    { data: rawCands },
    { data: rawCounts },
    { data: rawTagRows },
    { data: rawScorecardSummaries },
    { data: rawAnsRows },
    { data: rawScRows },
    { data: subTierRow },
    { data: jobLocRows },
    // PracticeFit (Phase 5D): bulk scores for every applicant on this job.
    // RLS gates which we can see (consent != 'off'); missing entries → null.
    fitMap,
    // Phase 5C analytics + funnel + stage dwell + Phase 5D Smart Picks
    // + Lane 5 DSO-wide trailing-90 dwell norms (column health baseline).
    analytics,
    funnel,
    stageDwell,
    smartPicks,
    dwellNorms,
  ] = await Promise.all([
    candidateIds.length
      ? supabase
          .from("candidates")
          .select(
            "id, full_name, current_title, headline, years_experience, license_states"
          )
          .in("id", candidateIds)
      : { data: [] },
    appIds.length
      ? supabase
          .from("application_comment_counts")
          .select("application_id, comment_count")
          .in("application_id", appIds)
      : { data: [] },
    // E3.22 — candidate tags for the kanban card chips.
    appIds.length
      ? supabase
          .from("application_tags")
          .select("id, application_id, label, color")
          .in("application_id", appIds)
          .order("created_at", { ascending: true })
      : { data: [] },
    appIds.length
      ? supabase
          .from("application_scorecard_summaries")
          .select("application_id, avg_score, reviewer_count")
          .in("application_id", appIds)
      : { data: [] },
    appIds.length
      ? supabase
          .from("application_question_answers")
          .select("application_id")
          .in("application_id", appIds)
      : { data: [] },
    appIds.length
      ? supabase
          .from("application_scorecards")
          .select("application_id")
          .in("application_id", appIds)
          .eq("status", "submitted")
      : { data: [] },
    supabase
      .from("subscriptions")
      .select("tier, status")
      .eq("dso_id", dsoUser.dso_id as string)
      .maybeSingle(),
    // Job locations — drives the location pill row in the header.
    // Multi-location DSOs need to see which practice a job belongs to
    // without having to click through to edit. Same shape as the chips
    // on /employer/jobs row list.
    supabase
      .from("job_locations")
      .select("dso_locations:dso_locations(id, name, city, state)")
      .eq("job_id", jobId),
    candidateIds.length > 0
      ? getPracticeFitForJob(jobId, candidateIds)
      : new Map<string, FitResult>(),
    getPerJobAnalytics(supabase, jobId),
    getJobFunnel(supabase, jobId),
    getJobStageDwell(supabase, jobId),
    getSmartPicks(supabase, jobId, job.dso_id as string, 5),
    getStageDwellNorms(supabase),
  ]);

  type CandRow = {
    id: string;
    full_name: string | null;
    current_title: string | null;
    headline: string | null;
    years_experience: number | null;
    license_states: string[] | null;
  };
  const cands = (rawCands ?? []) as CandRow[];
  const candMap = new Map(cands.map((c) => [c.id, c]));

  type CountRow = {
    application_id: string | null;
    comment_count: number | null;
  };
  const countMap = new Map<string, number>();
  for (const row of (rawCounts ?? []) as CountRow[]) {
    if (row.application_id) {
      countMap.set(row.application_id, row.comment_count ?? 0);
    }
  }

  const tagsByApp = new Map<string, ApplicationTag[]>();
  for (const row of (rawTagRows ?? []) as Array<{
    id: string;
    application_id: string;
    label: string;
    color: string;
  }>) {
    const list = tagsByApp.get(row.application_id) ?? [];
    list.push({
      id: row.id,
      label: row.label,
      color: isTagColor(row.color) ? (row.color as TagColor) : "slate",
    });
    tagsByApp.set(row.application_id, list);
  }

  const aiContextByAppId = new Map<string, boolean>();
  for (const r of [...(rawAnsRows ?? []), ...(rawScRows ?? [])] as Array<{
    application_id: string | null;
  }>) {
    if (r.application_id) aiContextByAppId.set(r.application_id, true);
  }

  const _subStatus = (subTierRow?.status as string | undefined) ?? null;
  const _subTier = (subTierRow?.tier as string | undefined) ?? null;
  const aiSuggesterAvailable =
    (_subStatus === "active" || _subStatus === "trialing") &&
    (_subTier === "growth" || _subTier === "scale" || _subTier === "enterprise");

  type ScorecardSummaryRow = {
    application_id: string | null;
    avg_score: number | null;
    reviewer_count: number | null;
  };
  const scorecardSummaryMap = new Map<
    string,
    { avg: number | null; reviewers: number }
  >();
  for (const row of (rawScorecardSummaries ?? []) as ScorecardSummaryRow[]) {
    if (row.application_id) {
      scorecardSummaryMap.set(row.application_id, {
        avg: row.avg_score,
        reviewers: row.reviewer_count ?? 0,
      });
    }
  }

  const jobTitle = job.title as string;

  // Rejected people the office hasn't told yet get a small note.
  const tellById = await loadTellStates(
    apps.filter((a) => stageById.get(a.stage_id)?.kind === "rejected").map((a) => a.id)
  );

  const initialApplications: KanbanApplication[] = apps.map((a) => {
    const summary = scorecardSummaryMap.get(a.id);
    const stage = stageById.get(a.stage_id);
    const kind: StageKind = (stage?.kind ?? "open") as StageKind;
    return {
      id: a.id,
      job_id: a.job_id,
      candidate_id: a.candidate_id,
      stage_id: a.stage_id,
      kind,
      created_at: a.created_at,
      stage_entered_at: a.stage_entered_at,
      pipeline_position: a.pipeline_position,
      candidate: candMap.get(a.candidate_id) ?? null,
      jobTitle,
      comment_count: countMap.get(a.id) ?? 0,
      tags: tagsByApp.get(a.id) ?? [],
      scorecard_avg: summary?.avg ?? null,
      scorecard_reviewer_count: summary?.reviewers ?? 0,
      practiceFit: fitMap.get(a.candidate_id) ?? null,
      // E2.10 — soft-knockout chip data. Empty array when the candidate
      // didn't fail any knockouts.
      knockoutFailedQuestions: a.knockout_failed_questions ?? [],
      tell: tellById.get(a.id),
    };
  });

  const initialView: BoardView = sp.view === "list" ? "list" : "kanban";
  const status = job.status as string;
  const visibility = (job.visibility as string) ?? "public";
  const isInternalOnly = visibility === "internal_only";

  const jobLocations = (
    ((jobLocRows ?? []) as Array<{
      dso_locations:
        | { id: string; name: string; city: string | null; state: string | null }
        | Array<{ id: string; name: string; city: string | null; state: string | null }>
        | null;
    }>)
      .map((row) =>
        Array.isArray(row.dso_locations) ? row.dso_locations[0] : row.dso_locations
      )
      .filter(
        (l): l is { id: string; name: string; city: string | null; state: string | null } =>
          l !== null && l !== undefined
      )
  );

  return (
    <>
      <Link
        href="/employer/jobs"
        className="inline-flex items-center gap-2 text-xs font-semibold text-heritage-deep hover:text-ink transition-colors mb-6"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to jobs
      </Link>

      {/* Header — title + status + counts + actions cluster */}
      <header className="mb-8 flex flex-wrap items-start justify-between gap-6">
        <div>
          <Eyebrow className="mb-2">
            {status === "draft"
              ? "Draft job"
              : status === "active"
                ? "Active job"
                : status === "closed"
                  ? "Closed job"
                  : status}
          </Eyebrow>
          {isInternalOnly && (
            <span className="mb-2 inline-flex items-center gap-1.5 border border-[var(--rule-strong)] bg-cream px-2.5 py-1 text-xs font-semibold text-ink">
              <Lock className="h-3 w-3" />
              Internal-only · hidden from public
            </span>
          )}
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-[-1.5px] leading-[1.05] text-ink">
            {jobTitle}
          </h1>
          {/* Location pills — same shape as the /employer/jobs row list.
              Mid-market DSOs juggle 50+ practices; the location anchor on
              every job page makes "which practice is this?" a glance, not
              a click-through to edit. Falls through silent on
              corporate-scope jobs that may have 0 anchor locations. */}
          {jobLocations.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-slate-meta" />
              {jobLocations.slice(0, 3).map((loc) => (
                <span
                  key={loc.id}
                  className="inline-flex items-center px-2 py-0.5 bg-cream border border-[var(--rule-strong)] text-2xs font-semibold tracking-[0.3px] text-ink"
                >
                  {loc.name}
                  {loc.state ? ` · ${loc.state}` : ""}
                </span>
              ))}
              {jobLocations.length > 3 && (
                <span className="text-2xs font-semibold tracking-[0.3px] text-slate-meta">
                  +{jobLocations.length - 3} more
                </span>
              )}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-5 text-xs text-slate-body">
            <span className="inline-flex items-center gap-1">
              <Users className="size-3.5 text-slate-meta" />
              <strong className="text-ink font-bold">
                {job.applications_count ?? apps.length}
              </strong>{" "}
              applications
            </span>
            <span>
              <strong className="text-ink font-bold">
                {analytics.views_total}
              </strong>{" "}
              views
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-2">
          <Link
            href={editHref}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-cream"
          >
            <Pencil className="size-3.5" />
            Edit job
          </Link>
          <form action={cloneJob}>
            <input type="hidden" name="job_id" value={jobId} />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-cream"
              title="Create a new job from a copy of this one"
            >
              <Copy className="size-3.5" />
              Clone
            </button>
          </form>
          {status === "active" && (
            <Link
              href={`/jobs/${jobId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-cream"
            >
              <ExternalLink className="size-3.5" />
              View public posting
            </Link>
          )}
          {status === "active" && (
            <ShareToLinkedIn
              url={`${process.env.NEXT_PUBLIC_SITE_URL ?? "https://dsohire.com"}/jobs/${jobId}`}
              className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-cream"
            />
          )}
          <a
            href={`/api/employer/jobs/${jobId}/applications.csv`}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-ink hover:bg-cream"
            title="Download applications as CSV"
          >
            <Download className="size-3.5" />
            Export CSV
          </a>
          <JobStatusActions jobId={jobId} currentStatus={status} />
          <JobVisibilityToggle jobId={jobId} currentVisibility={visibility} />
        </div>
      </header>

      {/* Note 5 — pipeline contextual help. First-run nudge + walkthrough
          drawer, plus a PracticeFit explainer for the scores on the board. */}
      <Coachmark
        id="pipeline"
        message="This is your hiring pipeline. Drag candidates between stage columns to move them — and tap any ⓘ for help."
        className="mb-6"
      />
      <div className="mb-4 flex flex-wrap items-center justify-end gap-4">
        <HelpDrawer
          helpKey="pipeline.overview"
          triggerLabel="How the pipeline works"
        />
      </div>
      <HelpDisclosure
        helpKey={
          (job.scope as string | null) === "corporate"
            ? "pipeline.dso_fit"
            : "pipeline.practice_fit"
        }
        className="mb-6"
      />

      {/* Pipeline (kanban inline) — the primary working surface for this job,
          kept at the top so it's visible without scrolling past the
          analytics. The per-job metrics, Smart Picks, and funnel/dwell charts
          are supporting context and live below the board. */}
      <div className="mb-10">
        <ApplicationsBoard
          initialApplications={initialApplications}
          stages={stages}
          job={{ id: job.id as string, title: jobTitle }}
          initialView={initialView}
          aiSuggesterAvailable={aiSuggesterAvailable}
          aiSuggesterContextByAppId={Object.fromEntries(aiContextByAppId)}
          canBulkAct={canBulkAct}
          dwellNorms={dwellNorms}
          funnel={funnel}
          jobStatus={status}
        />
      </div>

      <SmartPicksCard picks={smartPicks} />

      <PerJobAnalyticsCard metrics={analytics} />

      <div className="mb-10 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
        <FunnelChart
          rows={funnel.rows}
          rejected={funnel.rejected}
          withdrawn={funnel.withdrawn}
          title="Pipeline funnel · this job"
        />
        <StageDwellCard rows={stageDwell} />
      </div>
    </>
  );
}
