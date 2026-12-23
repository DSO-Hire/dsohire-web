/**
 * <ApplicationsBoard> — client wrapper for the per-job applications surface.
 *
 * Owns view-toggle state (List ↔ Kanban), persists to localStorage, and
 * picks the desktop kanban vs mobile stage-tabs layout based on viewport.
 *
 * Day 2 = static rendering only. Day 3 wires drag-drop, Day 4 wires realtime.
 */

"use client";

import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import {
  ApplicationsList,
  type ApplicationsListItem,
} from "./applications-list";
import { KanbanBoard, type KanbanApplication } from "./kanban-board";
import { MobileStageTabs } from "./mobile-stage-tabs";
import { BoardInsights } from "./board-insights";
import { Eyebrow } from "@/components/brand/eyebrow";
import type { PipelineStage } from "@/lib/applications/stages";
import type { JobFunnel } from "@/lib/analytics/metrics";

export type BoardView = "list" | "kanban";

interface ApplicationsBoardProps {
  initialApplications: KanbanApplication[];
  /**
   * The DSO's configured pipeline stages, in sort order. Drives the
   * kanban columns + mobile tabs (per-DSO labels, colors, hidden flag).
   * Pulled by the server entry from dso_pipeline_stages.
   */
  stages: PipelineStage[];
  job: { id: string; title: string };
  initialView: BoardView;
  /**
   * DSO tier gate for the bulk-reject AI suggester. True only on Growth+.
   * Forwarded to the kanban board, which threads it into the bulk-reject
   * confirmation dialog.
   */
  aiSuggesterAvailable: boolean;
  /**
   * Per-application boolean: true when the application has at least one
   * screening answer or one submitted scorecard. Drives the suggester's
   * disabled state when the recruiter has selected a single candidate
   * for bulk reject.
   */
  aiSuggesterContextByAppId: Record<string, boolean>;
  /**
   * Permission gate for bulk actions. False for hiring_manager users.
   * Threads through to the kanban board's SelectionToolbar render.
   */
  canBulkAct?: boolean;
  /**
   * Lane 5 — trailing-90 dwell norms per stage kind (server-fetched).
   * Pass-through to the kanban board's column-health headers.
   */
  dwellNorms?: Record<string, number>;
  /**
   * Lane 5 — the page's existing getJobFunnel result. When present the
   * header offers the Board-insights drawer (funnel + dwell narratives
   * next to the work). Optional so older call sites keep compiling.
   */
  funnel?: JobFunnel;
  /** Punch #8 — job status; drives the closed-req close-out banner. */
  jobStatus?: string;
}

const VIEW_STORAGE_PREFIX = "dsohire.applications.view.";

export function ApplicationsBoard({
  initialApplications,
  stages,
  job,
  initialView,
  aiSuggesterAvailable,
  aiSuggesterContextByAppId,
  canBulkAct = true,
  dwellNorms,
  funnel,
  jobStatus,
}: ApplicationsBoardProps) {
  const [view, setView] = useState<BoardView>(initialView);
  const [hydrated, setHydrated] = useState(false);
  const isMobile = useMediaQuery("(max-width: 768px)");

  // Hydrate from localStorage; URL param wins on first paint, storage takes
  // over after mount.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(
      `${VIEW_STORAGE_PREFIX}${job.id}`
    );
    if (stored === "list" || stored === "kanban") setView(stored);
    setHydrated(true);
  }, [job.id]);

  function selectView(next: BoardView) {
    setView(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(`${VIEW_STORAGE_PREFIX}${job.id}`, next);
    }
  }

  const listItems = useMemo<ApplicationsListItem[]>(
    () =>
      initialApplications.map((a) => ({
        id: a.id,
        job_id: a.job_id,
        candidate_id: a.candidate_id,
        stage_id: a.stage_id,
        kind: a.kind,
        created_at: a.created_at,
        candidate: a.candidate,
        jobTitle: a.jobTitle,
        tell: a.tell,
      })),
    [initialApplications]
  );

  return (
    <div>
      {/* Outer page already renders the "Back to Jobs" + job title above
          this board, so we drop the duplicate "Back to Job" + redundant
          job-title H1 that used to live here. The eyebrow + description
          stay so the section still has context when the toggle is on. */}
      <header className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <Eyebrow className="mb-2 tabular">
            Applications · {initialApplications.length}
          </Eyebrow>
          <p className="mt-1 text-sm text-slate-body leading-relaxed max-w-[640px]">
            Pipeline view of every candidate who applied to this job. Click any
            card to review.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {funnel && (
            <BoardInsights
              jobTitle={job.title}
              stages={stages}
              applications={initialApplications}
              dwellNorms={dwellNorms}
              funnel={funnel}
            />
          )}
          <ViewToggle
            value={view}
            onChange={selectView}
            disabledKanbanReason={
              isMobile ? "Kanban is desktop-only. List view stays here." : undefined
            }
          />
        </div>
      </header>

      {/* Render: list, kanban (desktop), or mobile stage tabs (kanban + small viewport) */}
      {view === "list" ? (
        <ApplicationsList applications={listItems} stages={stages} hideJobTitle />
      ) : !hydrated ? (
        // Avoid SSR/CSR mismatch — render a neutral placeholder until we know
        // viewport. Server emitted whatever initialView was; once hydrated we
        // pick desktop or mobile branch.
        <KanbanBoard
          applications={initialApplications}
          stages={stages}
          aiSuggesterAvailable={aiSuggesterAvailable}
          aiSuggesterContextByAppId={aiSuggesterContextByAppId}
          canBulkAct={canBulkAct}
          dwellNorms={dwellNorms}
          jobStatus={jobStatus}
        />
      ) : isMobile ? (
        <MobileStageTabs
          applications={initialApplications}
          stages={stages}
          jobId={job.id}
        />
      ) : (
        <KanbanBoard
          applications={initialApplications}
          stages={stages}
          aiSuggesterAvailable={aiSuggesterAvailable}
          aiSuggesterContextByAppId={aiSuggesterContextByAppId}
          canBulkAct={canBulkAct}
          dwellNorms={dwellNorms}
          jobStatus={jobStatus}
        />
      )}
    </div>
  );
}

function ViewToggle({
  value,
  onChange,
  disabledKanbanReason,
}: {
  value: BoardView;
  onChange: (v: BoardView) => void;
  disabledKanbanReason?: string;
}) {
  const baseBtn =
    "inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold transition-colors border-b-2";
  return (
    <div
      className="flex border border-[var(--rule-strong)] bg-card"
      role="tablist"
      aria-label="View"
    >
      <button
        type="button"
        role="tab"
        aria-selected={value === "kanban"}
        onClick={() => onChange("kanban")}
        title={disabledKanbanReason}
        className={`${baseBtn} ${
          value === "kanban"
            ? "border-b-heritage text-ink"
            : "border-b-transparent text-slate-meta hover:text-ink hover:bg-cream"
        }`}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        Kanban
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={value === "list"}
        onClick={() => onChange("list")}
        className={`${baseBtn} ${
          value === "list"
            ? "border-b-heritage text-ink"
            : "border-b-transparent text-slate-meta hover:text-ink hover:bg-cream"
        }`}
      >
        <List className="h-3.5 w-3.5" />
        List
      </button>
    </div>
  );
}

// Inline media-query hook — keep the file self-contained so we don't add a
// global hook this Phase. SSR-safe (returns false on the server).
function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent | MediaQueryList) => {
      setMatches(e.matches);
    };
    handler(mq);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [query]);
  return matches;
}
