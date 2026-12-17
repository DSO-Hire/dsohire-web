"use client";

/**
 * Browse-jobs controls. Every control applies the moment it changes: the URL
 * updates, the server re-queries, and the list settles into its new order.
 *
 * useOptimistic keeps each control showing the new value while the server
 * works, then the real URL state takes over, so Back and shared links always
 * agree with what the controls say. Without JavaScript the same markup is a
 * plain GET form with a Search button.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, List, Map as MapIcon, Search, X } from "lucide-react";
import { LocationAutocompleteField } from "@/components/ui/location-autocomplete-input";
import { cn } from "@/lib/utils";
import {
  clearedFilters,
  DEFAULT_WITHIN,
  hasActiveFilters,
  jobsHref,
  type BoardFilters,
} from "@/lib/jobs/board-filters";
import { JobsStateFilter } from "./jobs-state-filter";

interface Option {
  value: string;
  label: string;
}

interface BoardContext {
  filters: BoardFilters;
  pending: boolean;
  apply: (next: BoardFilters, mode?: "push" | "replace") => void;
}

const Context = React.createContext<BoardContext | null>(null);

export function useBoard(): BoardContext {
  const ctx = React.useContext(Context);
  if (!ctx) throw new Error("useBoard must be used inside <BoardProvider>");
  return ctx;
}

export function BoardProvider({
  filters,
  children,
}: {
  filters: BoardFilters;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [current, setCurrent] = React.useOptimistic(filters);

  const apply = React.useCallback(
    (next: BoardFilters, mode: "push" | "replace" = "push") => {
      startTransition(() => {
        setCurrent(next);
        router[mode](jobsHref(next), { scroll: false });
      });
    },
    [router, setCurrent],
  );

  const value = React.useMemo(
    () => ({ filters: current, pending, apply }),
    [current, pending, apply],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** A native select wearing the house chip style: quiet until it's in use. */
function FilterSelect({
  name,
  label,
  value,
  options,
  onChange,
  alwaysShowValue,
}: {
  name: string;
  label: string;
  value: string;
  options: readonly Option[];
  onChange: (value: string) => void;
  /** For controls that always have a value (sort, distance). */
  alwaysShowValue?: boolean;
}) {
  const active = Boolean(value) && !alwaysShowValue;
  const shown = value ? options.find((o) => o.value === value)?.label : undefined;
  return (
    <span className={chip(active)}>
      <span aria-hidden>{shown ?? label}</span>
      <ChevronDown className="size-3.5 text-slate-meta" aria-hidden />
      <select
        name={name}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0"
      >
        {!alwaysShowValue && <option value="">Any</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}

function chip(active: boolean): string {
  return cn(
    "relative inline-flex h-11 items-center gap-2 border bg-card px-3.5 text-sm font-semibold sm:h-10",
    "transition-colors duration-150 focus-within:ring-2 focus-within:ring-ring",
    active
      ? "border-heritage text-ink shadow-[inset_0_-2px_0_0_var(--heritage)]"
      : "border-[var(--rule-strong)] text-slate-body hover:border-heritage hover:text-ink",
  );
}

export function BoardFilterBar({
  roles,
  employment,
  pay,
  posted,
  functions,
  distances,
  placeNotFound,
}: {
  roles: readonly Option[];
  employment: readonly Option[];
  pay: readonly Option[];
  posted: readonly Option[];
  functions: readonly Option[];
  distances: readonly Option[];
  placeNotFound: boolean;
}) {
  const { filters, apply } = useBoard();
  const corporate = filters.surface === "corporate";

  // Typing stays local and applies after a short pause. `sent` is the last
  // query this box asked for: when the URL's query changes to anything else
  // (Back, Clear filters), the box follows it.
  const [draft, setDraft] = React.useState(filters.q);
  const [seen, setSeen] = React.useState(filters.q);
  const [sent, setSent] = React.useState(filters.q);
  if (seen !== filters.q) {
    setSeen(filters.q);
    if (filters.q !== sent) setDraft(filters.q);
  }

  const latest = React.useRef(filters);
  React.useEffect(() => {
    latest.current = filters;
  }, [filters]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const search = (text: string) => {
    clearTimeout(timer.current);
    const q = text.trim();
    if (q === latest.current.q) return;
    setSent(q);
    apply({ ...latest.current, q }, "replace");
  };
  const type = (text: string) => {
    setDraft(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => search(text), 350);
  };

  return (
    <form
      action="/jobs"
      method="get"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        search(draft);
      }}
    >
      {corporate && <input type="hidden" name="surface" value="corporate" />}
      {filters.sort !== "newest" && <input type="hidden" name="sort" value={filters.sort} />}
      {filters.view === "map" && <input type="hidden" name="view" value="map" />}

      <div className="grid border border-[var(--rule-strong)] bg-card shadow-1 sm:grid-cols-[1.4fr_1fr]">
        <label className="flex h-14 items-center gap-3 px-4 focus-within:shadow-[inset_0_-2px_0_0_var(--heritage)] sm:h-16 sm:px-5">
          <Search className="size-5 shrink-0 text-heritage" aria-hidden />
          <span className="sr-only">Role, skill or keyword</span>
          <input
            type="text"
            name="q"
            value={draft}
            onChange={(e) => type(e.target.value)}
            placeholder="Role, skill or keyword"
            autoComplete="off"
            enterKeyHint="search"
            className="h-full w-full min-w-0 bg-transparent text-base text-ink outline-none placeholder:text-slate-meta"
          />
          {draft && (
            <button
              type="button"
              aria-label="Clear keyword"
              onClick={() => {
                setDraft("");
                search("");
              }}
              className="-mr-2 grid size-10 shrink-0 place-items-center text-slate-meta transition-colors hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </label>
        <div className="flex h-14 items-center gap-3 border-t border-[var(--rule-strong)] px-4 focus-within:shadow-[inset_0_-2px_0_0_var(--heritage)] sm:h-16 sm:border-l sm:border-t-0 sm:px-5">
          <div className="min-w-0 flex-1">
            <LocationAutocompleteField
              key={filters.near}
              bare
              combinedName="near"
              ariaLabel="City"
              defaultCity={filters.near.split(", ")[0] ?? ""}
              defaultState={filters.near.split(", ")[1] ?? ""}
              placeholder="City"
              onSelect={(city, state) => {
                const near = city && state ? `${city}, ${state}` : "";
                if (near !== latest.current.near) apply({ ...latest.current, near });
              }}
            />
          </div>
          {filters.near && (
            <FilterSelect
              name="within"
              label="Distance"
              value={filters.within || DEFAULT_WITHIN}
              options={distances}
              alwaysShowValue
              onChange={(within) => apply({ ...filters, within })}
            />
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {corporate ? (
          <FilterSelect
            name="function"
            label="Function"
            value={filters.fn}
            options={functions}
            onChange={(fn) => apply({ ...filters, fn })}
          />
        ) : (
          <FilterSelect
            name="category"
            label="Role"
            value={filters.category}
            options={roles}
            onChange={(category) => apply({ ...filters, category })}
          />
        )}
        <JobsStateFilter
          value={filters.states}
          onChange={(states) => apply({ ...filters, states })}
          className={chip(filters.states.length > 0)}
        />
        <FilterSelect
          name="comp"
          label="Pay"
          value={filters.comp}
          options={pay}
          onChange={(comp) => apply({ ...filters, comp })}
        />
        <FilterSelect
          name="employment"
          label="Job type"
          value={filters.employment}
          options={employment}
          onChange={(v) => apply({ ...filters, employment: v })}
        />
        <FilterSelect
          name="posted"
          label="Date posted"
          value={filters.posted}
          options={posted}
          onChange={(v) => apply({ ...filters, posted: v })}
        />
        {hasActiveFilters(filters) && (
          <button
            type="button"
            onClick={() => apply(clearedFilters(filters))}
            className="h-11 px-3 text-sm font-semibold text-heritage-deep underline-offset-4 transition-colors hover:text-ink hover:underline sm:h-10"
          >
            Clear filters
          </button>
        )}
        <noscript>
          <button type="submit" className={chip(false)}>
            Search
          </button>
        </noscript>
      </div>
      {placeNotFound && (
        <p className="mt-3 text-xs text-slate-body">
          We couldn&apos;t place that city on the map, so you&apos;re seeing every location.
        </p>
      )}
    </form>
  );
}

export function BoardToolbar({
  tabs,
  sorts,
  showSort,
  showViews,
  children,
}: {
  tabs: ReadonlyArray<{ value: BoardFilters["surface"]; label: string; count: number }>;
  sorts: readonly Option[];
  showSort: boolean;
  showViews: boolean;
  children?: React.ReactNode;
}) {
  const { filters, apply } = useBoard();
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b border-[var(--rule-strong)]">
      <nav aria-label="Kind of role" className="flex gap-6 sm:gap-8">
        {tabs.map((t) => {
          const on = filters.surface === t.value;
          return (
            <a
              key={t.value}
              href={jobsHref({ ...filters, surface: t.value, fn: "" })}
              aria-current={on ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                if (!on) apply({ ...filters, surface: t.value, fn: "" });
              }}
              className={cn(
                "-mb-px flex min-h-11 items-center gap-2 border-b-2 text-sm font-bold transition-colors duration-150 sm:text-base",
                on
                  ? "border-heritage text-ink"
                  : "border-transparent text-slate-meta hover:text-ink",
              )}
            >
              {t.label}
              <span
                className={cn("tabular font-semibold", on ? "text-heritage" : "text-slate-meta")}
              >
                {t.count}
              </span>
            </a>
          );
        })}
      </nav>
      <div className="flex flex-wrap items-center gap-2 pb-3">
        {children}
        {showSort && (
          <FilterSelect
            name="sort"
            label="Sort"
            value={filters.sort}
            options={sorts}
            alwaysShowValue
            onChange={(sort) => apply({ ...filters, sort }, "replace")}
          />
        )}
        {showViews && (
          <div
            role="group"
            aria-label="View"
            className="inline-flex border border-[var(--rule-strong)] bg-card"
          >
            {(["list", "map"] as const).map((view) => {
              const on = filters.view === view;
              const Icon = view === "list" ? List : MapIcon;
              return (
                <button
                  key={view}
                  type="button"
                  aria-pressed={on}
                  aria-label={view === "list" ? "List view" : "Map view"}
                  onClick={() => !on && apply({ ...filters, view })}
                  className={cn(
                    "inline-flex h-[2.625rem] items-center gap-2 px-3 text-sm font-semibold transition-colors duration-150 sm:h-[2.375rem] sm:px-3.5",
                    on
                      ? "text-ink shadow-[inset_0_-2px_0_0_var(--heritage)]"
                      : "text-slate-meta hover:text-ink",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                  <span className="hidden sm:inline">{view === "list" ? "List" : "Map"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/** Holds the results still and dims them while a slow query runs. */
export function BoardResults({ children }: { children: React.ReactNode }) {
  const { pending } = useBoard();
  return (
    <div
      aria-busy={pending}
      className={cn("transition-opacity duration-150", pending && "opacity-50 delay-200")}
    >
      {children}
    </div>
  );
}
