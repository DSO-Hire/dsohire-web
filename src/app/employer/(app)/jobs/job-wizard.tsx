"use client";

/**
 * JobWizard — multi-step job posting flow.
 *
 * Steps:
 *   1. Basics              — title, role category, employment type, locations
 *   2. Description         — Tiptap editor
 *   3. Compensation & details — comp range/period/visible, skills, benefits, requirements
 *   4. Screening questions — full CRUD UI for per-job questions, all 6 kinds
 *   5. Preview & publish   — summary + status select + Publish button
 *
 * Same component handles both create and edit modes via the `mode` and
 * `initial` props. On edit, screening questions are seeded from `initialQuestions`.
 *
 * Submit posts the full FormData blob to createJob or updateJob (in actions.ts),
 * which parses + syncs `job_screening_questions`.
 */

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Pencil,
  Check,
  AlertTriangle,
} from "lucide-react";
import { findNameLeaks, stripHtml } from "@/lib/dso/name-leak";
import { setWizardStep } from "@/lib/ui/wizard-step";
import { JobDescriptionEditor } from "@/components/job-description-editor";
import {
  ConfidentialSearchFields,
  type TeammateOption,
} from "@/components/employer/confidential-search-fields";
import {
  createJob,
  updateJob,
  type JobActionState,
} from "./actions";
import { RecommendedQuestionsPanel } from "./recommended-questions-panel";
import { JdGeneratorPanel } from "./jd-generator-panel";
import { PostingPreview } from "./posting-preview";
import { MatchabilityMeter } from "./matchability-meter";
import {
  computeClinicalMatchability,
  type MatchabilityProfileFlags,
} from "@/lib/practice-fit/matchability";
import {
  CompModelBuilder,
  salaryVsPercentFromSimple,
  EMPTY_COMP_MODEL_STATE,
  dealCardInputFromState,
  type CompModelState,
} from "./comp-model-builder";
import { formatDealCard } from "@/lib/comp/model";
import { ChipArrayInput } from "@/app/candidate/(app)/profile/edit-sheet";
import { CORPORATE_FUNCTIONS } from "@/lib/corporate/functions";
import {
  ExternalLinksField,
  type ExternalLinkPair,
} from "@/components/external-links-field";
import { CompensationSection } from "./compensation-section";
import {
  evaluateJobPosting,
  describeRequirement,
  describeJurisdictions,
} from "@/lib/compliance/pay-transparency";
import { VerificationRequirements } from "./verification-requirements";
import type { VerificationTypeValue } from "@/lib/verifications/types";
import {
  getAllDentalSkills,
  getAllDentalSkillsPrioritized,
  getJobRequirementsPrioritized,
  BENEFITS,
  LICENSE_TYPES,
  CERTIFICATION_KINDS,
} from "@/lib/candidate/canonical-lists";
import { HelpDrawer } from "@/components/help/help-drawer";
import { HelpTip } from "@/components/help/help-tip";
import { HelpDisclosure } from "@/components/help/help-disclosure";
import { Coachmark } from "@/components/help/coachmark";
import {
  WizardShell,
  FieldShell,
  OptionCards,
  TextField,
  SelectField,
  CheckCard,
} from "@/components/wizard";
import { BrandMark } from "@/components/brand/brand-mark";
import { BrandLockup } from "@/components/brand/brand-lockup";

/* ───── Types ───── */

export interface LocationOption {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  /**
   * Anonymity context for the pre-publish name-leak nudge. Optional so callers
   * that don't supply it (corporate wizard) keep working. `false` =
   * corporate-name hidden (mask shows the practice name); `anonymizeName` =
   * practice name hidden too ("Dental Office in {city}").
   */
  publicDsoAffiliation?: boolean;
  anonymizeName?: boolean;
}

export type ScreeningQuestionKind =
  | "short_text"
  | "long_text"
  | "yes_no"
  | "single_select"
  | "multi_select"
  | "number"
  // #71 — slider/"drag" question. Stores its two end labels in `options` as
  // [{id:'low'},{id:'high'}]; candidate answers a 1–5 number.
  | "scale";

export interface ScreeningQuestionOption {
  id: string;
  label: string;
}

export interface WizardScreeningQuestion {
  /** Stable client ID — matches DB id when editing existing question; new questions get a tmp_${n} id. */
  id: string;
  /** True when this question already exists in the DB (only set in edit mode). */
  persisted: boolean;
  prompt: string;
  helper_text: string | null;
  kind: ScreeningQuestionKind;
  options: ScreeningQuestionOption[] | null;
  required: boolean;
  sort_order: number;
  /** E2.10 — mark this question as a soft knockout. Pairs with knockout_correct_answer. */
  knockout?: boolean;
  /**
   * E2.10 — shape-by-kind correct-answer payload. See evaluate-knockout.ts
   * for the canonical KnockoutCorrectAnswer union. Null when knockout=false
   * or when kind doesn't support knockout (short_text / long_text).
   */
  knockout_correct_answer?: unknown | null;
}

export type JobScope = "location" | "regional" | "corporate";

// v1.8 — relative-time helper for the draft banner. Tight format:
// "30s", "5m", "2h", "1d". Returns "just now" under 30 seconds.
function timeAgoShort(date: Date): string {
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 30) return "just now";
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

// v1.8 — locked compensation_type vocabulary; mirrored in the SQL
// check constraint on jobs.compensation_type.
export type CompensationType =
  | "range"
  | "starting_at"
  | "up_to"
  | "exact"
  | "doe";

const COMP_TYPE_OPTIONS: Array<{
  value: CompensationType;
  label: string;
  helper: string;
}> = [
  {
    value: "range",
    label: "Range",
    helper: "Min & max — most common, fits the broadest set of postings.",
  },
  {
    value: "starting_at",
    label: "Starting at",
    helper: "A floor only. Use when you don't want to publicly cap the top.",
  },
  {
    value: "up_to",
    label: "Up to",
    helper: "A ceiling only. Useful for capped hourly or contract roles.",
  },
  {
    value: "exact",
    label: "Exact",
    helper: "A single number. Common for hourly assistant / hygienist roles.",
  },
  {
    value: "doe",
    label: "DOE / discussed",
    helper: "Discussed at the offer stage. Comp drops out of PracticeFit.",
  },
];

export interface JobWizardInitial {
  id: string;
  title: string;
  description: string;
  employment_type: string;
  openings?: number | null;
  role_category: string;
  compensation_min: number | null;
  compensation_max: number | null;
  compensation_period: string | null;
  compensation_type: CompensationType | null;
  compensation_visible: boolean;
  benefits: string[];
  requirements: string | null;
  status: string;
  location_ids: string[];
  skills: string[];
  hide_stages_from_candidate: boolean;
  scope: JobScope;
  // v1.1 — PracticeFit scoring inputs
  specialty: string[];
  min_years_experience: number | null;
  // Track F (2026-05-12) — PracticeFit schedule overlap dimension
  schedule_days: string[];
  schedule_evenings: boolean;
  schedule_weekends: boolean;
  // 5G.c (2026-05-13) — corporate function slug; only set when scope=corporate.
  corporate_function: string | null;
  // E1.12 Slice B (2026-05-13) — external links {label,url} pairs.
  external_links: Array<{ label: string; url: string }>;
  // 2026-05-14 — composable compensation components (migration 20260514000001/2).
  variable_comp_enabled: boolean;
  variable_comp_target: number | null;
  variable_comp_structure: string | null;
  bonus_enabled: boolean;
  bonus_target: number | null;
  bonus_structure: string | null;
  equity_offered: boolean;
  equity_note: string | null;
  // 5G.e Tier 2 (2026-05-14) — verification requirements the role needs.
  verification_requirements: string[];
  // Punch #3 (2026-07-10) — structured credential requirements. Optional so
  // older call sites keep compiling; absent = empty.
  required_license_types?: string[];
  required_certifications?: string[];
}

export const SCOPE_OPTIONS: Array<{
  value: JobScope;
  label: string;
  helper: string;
}> = [
  {
    value: "location",
    label: "Single practice",
    helper:
      "This role is open at one specific practice. Hiring managers see it only if they're tagged on that practice.",
  },
  {
    value: "regional",
    label: "Regional / multi-practice",
    helper:
      "Open across several practices. Any hiring manager in your DSO can see and staff this role.",
  },
  {
    value: "corporate",
    label: "DSO-wide",
    helper:
      "A corporate-level role (CEO, CFO, regional director, etc.). Visible to every hiring manager regardless of practice tagging.",
  },
];

interface JobWizardProps {
  dsoId: string;
  locations: LocationOption[];
  mode: "create" | "edit";
  initial?: JobWizardInitial;
  initialQuestions?: WizardScreeningQuestion[];
  /** Corporate DSO name — used by the pre-publish nudge to detect a name leak
   *  in the title/body when a selected location is private/anonymized. */
  dsoName?: string;
  /** #83 Phase 4 — team roster for the confidential-search assignee picker. */
  teammates?: TeammateOption[];
  /** Lane 6 — practice-profile completion flags for the Matchability
   * meter (which culture dims the DSO's profile already unlocks). */
  profileFlags?: MatchabilityProfileFlags;
}

/* ───── Constants ───── */

// Stored values are the legacy job-side enum (dental_hygienist etc) — we
// keep them to avoid a Postgres enum migration. Labels match the
// candidate-side ROLE_CATEGORIES vocabulary so an employer's "Dental
// Assistant" posting reads identically to a candidate's "Dental
// Assistant" preference. PracticeFit's role-canonicalize layer
// (src/lib/practice-fit/role-canonicalize.ts) maps both vocabularies to
// a single internal key before comparing — that's how an "assistant"
// candidate now matches a "dental_assistant" job, instead of dropping
// out of the chip pool.
// #77 (2026-06-12) — practice-level role expansion per the locked
// DSOFit_Spec_2026-06-09.md taxonomy. "Associate Dentist" → "Dentist"
// (label only; the enum value 'dentist' was already right). Regional
// Manager REMOVED from this create list per Cam — multi-site field
// leadership posts through the corporate wizard now; a restored draft
// carrying the legacy value gets it appended back at the select so the
// draft stays editable.
const ROLE_OPTIONS: Array<{ value: string; label: string }> = [
  // Clinical / chairside / lab
  { value: "dentist", label: "Dentist" },
  { value: "specialist", label: "Specialist Dentist" },
  { value: "dental_hygienist", label: "Dental Hygienist" },
  { value: "dental_therapist", label: "Dental Therapist" },
  { value: "dental_assistant", label: "Dental Assistant (RDA/CDA/EFDA)" },
  { value: "sterilization_tech", label: "Sterilization Technician" },
  { value: "lab_tech", label: "Dental Lab Technician" },
  // Practice front office / admin
  { value: "front_office", label: "Front Desk / Patient Coordinator" },
  { value: "treatment_coordinator", label: "Treatment Coordinator" },
  {
    value: "financial_coordinator",
    label: "Financial / Insurance Coordinator",
  },
  { value: "scheduling_coordinator", label: "Scheduling Coordinator" },
  { value: "office_manager", label: "Office Manager" },
  { value: "practice_administrator", label: "Practice Administrator" },
  { value: "other", label: "Other" },
];

/** Legacy escape hatch — only rendered when a restored draft already
 * carries regional_manager (the value stays valid in the enum). */
const RM_LEGACY_OPTION = {
  value: "regional_manager",
  label: "Regional Manager (use the corporate wizard for new posts)",
};

// v1.1 — mirrors SPECIALTIES in src/lib/candidate/canonical-lists.ts.
// Inlined here to keep job-wizard a "use client" file without crossing
// the server-side canonical-lists boundary (which carries other types
// the wizard doesn't need).
const SPECIALTY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "general_dentistry", label: "General Dentistry" },
  { value: "pediatric_dentistry", label: "Pediatric Dentistry" },
  { value: "orthodontics", label: "Orthodontics" },
  { value: "endodontics", label: "Endodontics" },
  { value: "periodontics", label: "Periodontics" },
  { value: "prosthodontics", label: "Prosthodontics" },
  { value: "oral_surgery", label: "Oral & Maxillofacial Surgery" },
  { value: "oral_medicine", label: "Oral Medicine" },
  { value: "dental_anesthesiology", label: "Dental Anesthesiology" },
  { value: "public_health_dentistry", label: "Public Health Dentistry" },
];

const EMPLOYMENT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "full_time", label: "Full Time" },
  { value: "part_time", label: "Part Time" },
  // #128 — relabel only; stored value untouched (classification field carries W-2/1099 now).
  { value: "contract", label: "Temporary / locum-style (contract)" },
  { value: "prn", label: "PRN" },
  { value: "locum", label: "Locum" },
];

const KIND_LABELS: Record<ScreeningQuestionKind, string> = {
  short_text: "Short text",
  long_text: "Long text",
  yes_no: "Yes / No",
  single_select: "Single choice",
  multi_select: "Multiple choice",
  number: "Number",
  scale: "Scale (slider)",
};

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "draft", label: "Draft (only you can see)" },
  { value: "active", label: "Active (publicly visible)" },
];

const STATUS_OPTIONS_EDIT: Array<{ value: string; label: string }> = [
  ...STATUS_OPTIONS,
  { value: "paused", label: "Paused" },
  { value: "filled", label: "Filled" },
];

// 2026-05-26 — Step re-sequence per Cam direction. Details now runs BEFORE
// Description so the AI JD generator has real comp / skills / benefits /
// requirements / verification context to ground its draft, instead of
// guessing from role + brief alone. The wizard's draft persistence keys by
// dsoId only, so in-flight drafts get their stored stepIdx clamped to a
// safe range on restore (see restoreDraft).
const STEPS = [
  { id: "basics", label: "Basics", short: "Basics" },
  { id: "details", label: "Compensation & details", short: "Pay & details" },
  { id: "description", label: "Description", short: "Description" },
  { id: "screening", label: "Screening", short: "Screening" },
  { id: "preview", label: "Preview & publish", short: "Review" },
] as const;

type StepId = (typeof STEPS)[number]["id"];

/* ───── Component ───── */

export function JobWizard({
  dsoId,
  locations,
  mode,
  initial,
  initialQuestions,
  dsoName,
  teammates = [],
  profileFlags,
}: JobWizardProps) {
  const [stepIdx, setStepIdx] = useState(0);
  // #97 (Day 28) — the clickable stepper let users jump FORWARD past unfilled
  // required fields (Continue blocked them, but a tab-jump didn't). Track the
  // furthest step legitimately reached via Continue and only allow jumping to
  // steps at or before it. Edit mode starts fully unlocked (all data exists).
  const [maxStepReached, setMaxStepReached] = useState(
    mode === "edit" ? STEPS.length - 1 : 0
  );

  // Publish the step so route-level launchpad chrome (hero, cross-link
  // banner, "Start from" chips) can collapse past Step 1.
  useEffect(() => {
    setWizardStep(stepIdx);
    return () => setWizardStep(0);
  }, [stepIdx]);

  // v1.8 — draft autosave. Only on create (we don't want a stale local
  // draft overriding edits on a saved job). Key per dso so multiple
  // owners on different DSOs don't collide. Declared up here so the
  // load/save effects below can close over them — block-scoped const
  // refs would otherwise hit "used before declaration."
  const draftKey =
    mode === "create" ? `dsohire-job-wizard-draft-${dsoId}` : null;
  const [draftFound, setDraftFound] = useState<{ savedAt: string } | null>(
    null
  );
  const [draftDismissed, setDraftDismissed] = useState(false);

  // v1.7 — every step change scrolls the page back to top. Without this
  // the user was getting dumped at the bottom (Next button) of the new
  // step, since the browser preserves scroll position and the buttons
  // sit at the page footer. Smooth-scroll feels right; instant feels
  // jarring on a long form.
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [stepIdx]);

  // Form state
  const [title, setTitle] = useState(initial?.title ?? "");
  const [roleCategory, setRoleCategory] = useState(
    initial?.role_category ?? "dentist"
  );
  const [employmentType, setEmploymentType] = useState(
    initial?.employment_type ?? "full_time"
  );
  const [openings, setOpenings] = useState(String(initial?.openings ?? 1));
  const [selectedLocationIds, setSelectedLocationIds] = useState<Set<string>>(
    new Set(initial?.location_ids ?? [])
  );
  const [description, setDescription] = useState(initial?.description ?? "");
  const [compMin, setCompMin] = useState(
    initial?.compensation_min !== null && initial?.compensation_min !== undefined
      ? String(initial.compensation_min)
      : ""
  );
  const [compMax, setCompMax] = useState(
    initial?.compensation_max !== null && initial?.compensation_max !== undefined
      ? String(initial.compensation_max)
      : ""
  );
  const [compPeriod, setCompPeriod] = useState(
    initial?.compensation_period ?? ""
  );
  // v1.8 — flexible comp type. Drives which inputs render in the
  // Compensation fieldset and how the value is displayed downstream.
  const [compType, setCompType] = useState<CompensationType>(
    (initial?.compensation_type as CompensationType | undefined) ?? "range"
  );
  const [compVisible, setCompVisible] = useState(
    initial?.compensation_visible ?? true
  );
  // #128 — structured dental comp (one object: model + guarantee/percent/
  // fine-print/est-range/classification). Create-mode starts simple; the
  // edit surface (EditSections) carries its own parity rider.
  const [compModelState, setCompModelState] = useState<CompModelState>(
    EMPTY_COMP_MODEL_STATE
  );
  // Day 24 — pay-transparency: employer self-certifies an exemption (under
  // the size threshold) rather than us asserting coverage. Drives the hidden
  // pay_transparency_exempt field the server guard reads.
  const [payExempt, setPayExempt] = useState(false);
  // 2026-05-14 — composable compensation components. Numeric targets are
  // STRINGS in wizard state (mirrors compMin/compMax) so the inputs stay
  // controlled; the server parser does the int coercion.
  const [variableCompEnabled, setVariableCompEnabled] = useState(
    initial?.variable_comp_enabled ?? false
  );
  const [variableCompTarget, setVariableCompTarget] = useState(
    initial?.variable_comp_target !== null &&
      initial?.variable_comp_target !== undefined
      ? String(initial.variable_comp_target)
      : ""
  );
  const [variableCompStructure, setVariableCompStructure] = useState(
    initial?.variable_comp_structure ?? ""
  );
  const [bonusEnabled, setBonusEnabled] = useState(
    initial?.bonus_enabled ?? false
  );
  const [bonusTarget, setBonusTarget] = useState(
    initial?.bonus_target !== null && initial?.bonus_target !== undefined
      ? String(initial.bonus_target)
      : ""
  );
  const [bonusStructure, setBonusStructure] = useState(
    initial?.bonus_structure ?? ""
  );
  const [equityOffered, setEquityOffered] = useState(
    initial?.equity_offered ?? false
  );
  const [equityNote, setEquityNote] = useState(initial?.equity_note ?? "");
  const [hideStagesFromCandidate, setHideStagesFromCandidate] = useState(
    initial?.hide_stages_from_candidate ?? false
  );
  // #83 Phase 4 — confidential search (create-mode only; edit pages use
  // the standalone ConfidentialSearchCard).
  const [confidential, setConfidential] = useState(false);
  const [confidentialAssigneeIds, setConfidentialAssigneeIds] = useState<
    string[]
  >([]);
  const [scope, setScope] = useState<JobScope>(initial?.scope ?? "location");
  // 5G.c — corporate function. Tracked in wizard state regardless of
  // current scope; serializer only submits it when scope=corporate.
  const [corporateFunction, setCorporateFunction] = useState<string>(
    initial?.corporate_function ?? ""
  );
  // E1.12 Slice B — external links state. Initialized from edit-mode
  // initial or empty for new jobs. Submitted via the form's external_link_*
  // multi-value inputs that ExternalLinksField renders.
  const [externalLinks, setExternalLinks] = useState<ExternalLinkPair[]>(
    initial?.external_links ?? []
  );
  // v1.6 — skills + benefits are now string[] (chip-picker), not the
  // legacy comma-separated string. Existing rows hydrate from initial.skills
  // / initial.benefits arrays directly.
  const [skills, setSkills] = useState<string[]>(initial?.skills ?? []);
  const [benefits, setBenefits] = useState<string[]>(initial?.benefits ?? []);
  const [requirements, setRequirements] = useState(
    initial?.requirements ?? ""
  );
  const [questions, setQuestions] = useState<WizardScreeningQuestion[]>(
    initialQuestions ?? []
  );
  // Someone who walks through every step means to post: default to Publish,
  // with Draft one click away on the review step.
  const [status, setStatus] = useState(initial?.status ?? "active");
  // v1.1 — PracticeFit inputs.
  const [specialty, setSpecialty] = useState<Set<string>>(
    new Set(initial?.specialty ?? [])
  );
  const [minYearsExperience, setMinYearsExperience] = useState(
    initial?.min_years_experience !== null &&
      initial?.min_years_experience !== undefined
      ? String(initial.min_years_experience)
      : ""
  );
  // Track F (2026-05-12) — PracticeFit schedule overlap inputs.
  const [scheduleDays, setScheduleDays] = useState<Set<string>>(
    new Set(initial?.schedule_days ?? [])
  );
  const [scheduleEvenings, setScheduleEvenings] = useState(
    Boolean(initial?.schedule_evenings)
  );
  const [scheduleWeekends, setScheduleWeekends] = useState(
    Boolean(initial?.schedule_weekends)
  );
  // 5G.e Tier 2 — verification requirements. Held as a Set<string>,
  // mirroring selectedLocationIds / specialty / scheduleDays.
  const [verificationRequirements, setVerificationRequirements] = useState<
    Set<string>
  >(new Set(initial?.verification_requirements ?? []));
  // Punch #3 — structured credential requirements (canonical values).
  const [requiredLicenseTypes, setRequiredLicenseTypes] = useState<
    Set<string>
  >(new Set(initial?.required_license_types ?? []));
  const [requiredCertifications, setRequiredCertifications] = useState<
    Set<string>
  >(new Set(initial?.required_certifications ?? []));
  function toggleVerificationRequirement(value: VerificationTypeValue) {
    setVerificationRequirements((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  const [error, setError] = useState<string | null>(null);

  // v1.8 — draft autosave. Placed AFTER all form state declarations so
  // the deps array's references resolve cleanly (block-scoped const TDZ
  // catches forward-refs on Vercel's clean build even though incremental
  // tsc lets it slide locally). Mount probes localStorage and surfaces
  // a banner if there's a non-trivial draft. Subsequent state changes
  // serialize the wizard with a 500ms debounce.
  useEffect(() => {
    if (!draftKey || typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { savedAt?: string; title?: string };
      if (!parsed?.savedAt) return;
      if (!parsed.title?.trim()) {
        window.localStorage.removeItem(draftKey);
        return;
      }
      setDraftFound({ savedAt: parsed.savedAt });
    } catch {
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        /* noop */
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!draftKey || typeof window === "undefined") return;
    if (draftFound) return;
    const handle = setTimeout(() => {
      const payload = {
        savedAt: new Date().toISOString(),
        title,
        roleCategory,
        employmentType,
        openings,
        selectedLocationIds: [...selectedLocationIds],
        description,
        compType,
        compMin,
        compMax,
        compPeriod,
        compVisible,
        variableCompEnabled,
        variableCompTarget,
        variableCompStructure,
        bonusEnabled,
        bonusTarget,
        bonusStructure,
        equityOffered,
        equityNote,
        scope,
        hideStagesFromCandidate,
        skills,
        benefits,
        requirements,
        questions,
        status,
        specialty: [...specialty],
        minYearsExperience,
        scheduleDays: [...scheduleDays],
        scheduleEvenings,
        scheduleWeekends,
        verificationRequirements: [...verificationRequirements],
        requiredLicenseTypes: [...requiredLicenseTypes],
        requiredCertifications: [...requiredCertifications],
        externalLinks,
        corporateFunction,
        compModelState,
        stepIdx,
      };
      try {
        window.localStorage.setItem(draftKey, JSON.stringify(payload));
      } catch {
        /* localStorage full or disabled — silent fallback. */
      }
    }, 500);
    return () => clearTimeout(handle);
  }, [
    draftKey,
    draftFound,
    title,
    roleCategory,
    employmentType,
    openings,
    selectedLocationIds,
    description,
    compType,
    compMin,
    compMax,
    compPeriod,
    compVisible,
    variableCompEnabled,
    variableCompTarget,
    variableCompStructure,
    bonusEnabled,
    bonusTarget,
    bonusStructure,
    equityOffered,
    equityNote,
    scope,
    hideStagesFromCandidate,
    skills,
    benefits,
    requirements,
    questions,
    status,
    specialty,
    minYearsExperience,
    scheduleDays,
    scheduleEvenings,
    scheduleWeekends,
    verificationRequirements,
    requiredLicenseTypes,
    requiredCertifications,
    compModelState,
    stepIdx,
  ]);

  function restoreDraft() {
    if (!draftKey || typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, unknown>;
      setTitle((d.title as string) ?? "");
      setRoleCategory((d.roleCategory as string) ?? "dentist");
      setEmploymentType((d.employmentType as string) ?? "full_time");
      setOpenings(String(d.openings ?? 1));
      setSelectedLocationIds(
        new Set(((d.selectedLocationIds as string[]) ?? []))
      );
      setDescription((d.description as string) ?? "");
      setCompType(
        ((d.compType as CompensationType) ?? "range") as CompensationType
      );
      setCompMin((d.compMin as string) ?? "");
      setCompMax((d.compMax as string) ?? "");
      setCompPeriod((d.compPeriod as string) ?? "");
      setCompVisible(Boolean(d.compVisible));
      // 2026-05-14 — composable comp components. Defensive defaults for
      // older drafts that didn't carry these keys.
      setVariableCompEnabled(Boolean(d.variableCompEnabled));
      setVariableCompTarget((d.variableCompTarget as string) ?? "");
      setVariableCompStructure((d.variableCompStructure as string) ?? "");
      setBonusEnabled(Boolean(d.bonusEnabled));
      setBonusTarget((d.bonusTarget as string) ?? "");
      setBonusStructure((d.bonusStructure as string) ?? "");
      setEquityOffered(Boolean(d.equityOffered));
      setEquityNote((d.equityNote as string) ?? "");
      setScope(((d.scope as JobScope) ?? "location") as JobScope);
      setHideStagesFromCandidate(Boolean(d.hideStagesFromCandidate));
      setSkills(((d.skills as string[]) ?? []));
      setBenefits(((d.benefits as string[]) ?? []));
      setRequirements((d.requirements as string) ?? "");
      setQuestions(((d.questions as WizardScreeningQuestion[]) ?? []));
      setStatus((d.status as string) ?? "draft");
      setSpecialty(new Set(((d.specialty as string[]) ?? [])));
      setMinYearsExperience((d.minYearsExperience as string) ?? "");
      setScheduleDays(new Set(((d.scheduleDays as string[]) ?? [])));
      setScheduleEvenings(Boolean(d.scheduleEvenings));
      setScheduleWeekends(Boolean(d.scheduleWeekends));
      // 5G.e Tier 2 — restore verification requirements. Defensive
      // default for older drafts that didn't carry the key.
      setVerificationRequirements(
        new Set(((d.verificationRequirements as string[]) ?? []))
      );
      // Punch #3 — structured credential requirements. Defensive defaults
      // for older drafts that didn't carry the keys.
      setRequiredLicenseTypes(
        new Set(((d.requiredLicenseTypes as string[]) ?? []))
      );
      setRequiredCertifications(
        new Set(((d.requiredCertifications as string[]) ?? []))
      );
      // E1.12 Slice B + 5G.c — restore from draft. Defensive defaults
      // for older drafts that didn't carry these keys.
      setExternalLinks(
        Array.isArray((d as Record<string, unknown>).externalLinks)
          ? ((d as Record<string, unknown>).externalLinks as ExternalLinkPair[])
          : []
      );
      setCorporateFunction(
        typeof (d as Record<string, unknown>).corporateFunction === "string"
          ? ((d as Record<string, unknown>).corporateFunction as string)
          : ""
      );
      if (typeof d.stepIdx === "number") {
        // Clamp to STEPS bounds — protects against drafts saved under a
        // different step ordering (e.g. the 2026-05-26 Details/Description
        // swap). Old drafts pointing at an out-of-range index land safely
        // on the last step instead of crashing the wizard.
        const clamped = Math.min(
          STEPS.length - 1,
          Math.max(0, d.stepIdx as number)
        );
        setStepIdx(clamped);
        // #97 — a restored draft already passed validation up to its saved
        // step, so unlock stepper jumps up to there.
        setMaxStepReached((m) => Math.max(m, clamped));
      }
      // #128 — structured comp state (older drafts simply lack the key).
      if (d.compModelState && typeof d.compModelState === "object") {
        setCompModelState({
          ...EMPTY_COMP_MODEL_STATE,
          ...(d.compModelState as Partial<CompModelState>),
        });
      }
    } catch {
      /* noop */
    } finally {
      setDraftFound(null);
    }
  }
  function dismissDraft() {
    if (draftKey && typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        /* noop */
      }
    }
    setDraftFound(null);
    setDraftDismissed(true);
  }
  const [pending, startTransition] = useTransition();

  /* ───── Step navigation + per-step validation ───── */

  function tryAdvance() {
    const stepId = STEPS[stepIdx].id;
    setError(null);

    if (stepId === "basics") {
      if (!title.trim()) return setError("Add a job title before continuing.");
      // 5G.a — corporate-scope jobs are DSO-wide; the locations multi-select
      // becomes an optional HQ anchor. Single-practice + regional scopes
      // still require ≥1 location since the role is tied to a practice list.
      if (scope !== "corporate" && selectedLocationIds.size === 0)
        return setError("Pick at least one practice location.");
    }
    if (stepId === "description") {
      const stripped = description.replace(/<[^>]*>/g, "").trim();
      if (!stripped)
        return setError("Add a job description before continuing.");
    }
    if (stepId === "screening") {
      const validation = validateQuestions(questions);
      if (validation) return setError(validation);
    }
    const nextIdx = Math.min(STEPS.length - 1, stepIdx + 1);
    setStepIdx(nextIdx);
    // #97 — unlock the step we just validated into for stepper jumps.
    setMaxStepReached((m) => Math.max(m, nextIdx));
  }

  function back() {
    setError(null);
    setStepIdx((i) => Math.max(0, i - 1));
  }

  /* ───── Pay-transparency assessment (Day 24) ───── */
  // Pure, client-side mirror of the server guard so the comp step can
  // auto-adapt (require a range, force-show pay, prompt benefits) before the
  // employer hits Publish. Base wizard = onsite practice roles, so coverage
  // is driven by the selected locations' states.
  const payAssessment = useMemo(() => {
    const locs = locations
      .filter((l) => selectedLocationIds.has(l.id))
      .map((l) => ({ state: l.state, city: l.city }));
    return evaluateJobPosting({
      locations: locs,
      workMode: null,
      remoteStates: [],
      compType,
      compMin: compMin.trim() ? Number(compMin) : null,
      compMax: compMax.trim() ? Number(compMax) : null,
      compVisible,
      hasBenefits: benefits.length > 0,
    });
  }, [
    locations,
    selectedLocationIds,
    compType,
    compMin,
    compMax,
    compVisible,
    benefits,
  ]);

  // Primary state for the pay benchmark (gap N4) — first selected location's
  // state. Null for corporate/remote with no location (hint falls to national).
  const benchmarkState = useMemo(() => {
    for (const l of locations) {
      if (selectedLocationIds.has(l.id) && l.state) return l.state;
    }
    return null;
  }, [locations, selectedLocationIds]);

  // First selected location id → metro-precise pay benchmark (the action
  // resolves it to a ZIP → CBSA server-side). Null → falls back to state.
  const benchmarkLocationId = useMemo(() => {
    for (const l of locations) {
      if (selectedLocationIds.has(l.id)) return l.id;
    }
    return null;
  }, [locations, selectedLocationIds]);

  const payTransparency = useMemo(() => {
    if (payAssessment.covered.length === 0) return null;
    return {
      requiresRange: payAssessment.requiresRange,
      requiresBenefits: payAssessment.requiresBenefits,
      coveredLabel: describeJurisdictions(
        payAssessment.rangeDrivers.length
          ? payAssessment.rangeDrivers
          : payAssessment.benefitsDrivers
      ),
      message: describeRequirement(payAssessment) ?? "",
      remoteRisk: payAssessment.remoteRisk,
      remoteRiskLabel: describeJurisdictions(payAssessment.remoteRiskStates),
    };
  }, [payAssessment]);

  /* ───── Submit ───── */

  function handleSubmit() {
    setError(null);

    // Final validation across all steps
    if (!title.trim()) {
      setStepIdx(0);
      return setError("Add a job title.");
    }
    // 5G.a — corporate-scope: location is an optional anchor; skip the
    // required-location check. Other scopes still need ≥1 practice.
    if (scope !== "corporate" && selectedLocationIds.size === 0) {
      setStepIdx(0);
      return setError("Pick at least one practice location.");
    }
    const strippedDesc = description.replace(/<[^>]*>/g, "").trim();
    if (!strippedDesc) {
      setStepIdx(1);
      return setError("Add a job description.");
    }
    const questionError = validateQuestions(questions);
    if (questionError) {
      setStepIdx(3);
      return setError(questionError);
    }

    const formData = new FormData();
    formData.set("dso_id", dsoId);
    if (mode === "edit" && initial) formData.set("job_id", initial.id);
    formData.set("title", title);
    formData.set("description", description);
    formData.set("role_category", roleCategory);
    formData.set("employment_type", employmentType);
    formData.set("openings", openings || "1");
    for (const id of selectedLocationIds) {
      formData.append("location_ids", id);
    }
    // v1.8 — normalize per compensation_type so backend stores the
    // canonical shape regardless of whatever lingered in the alternate
    // field after a type-toggle.
    formData.set("compensation_type", compType);
    if (compType === "range") {
      formData.set("compensation_min", compMin);
      formData.set("compensation_max", compMax);
    } else if (compType === "starting_at") {
      formData.set("compensation_min", compMin);
      formData.set("compensation_max", "");
    } else if (compType === "up_to") {
      formData.set("compensation_min", "");
      formData.set("compensation_max", compMax);
    } else if (compType === "exact") {
      formData.set("compensation_min", compMin);
      formData.set("compensation_max", compMin); // same value both ends
    } else {
      // doe
      formData.set("compensation_min", "");
      formData.set("compensation_max", "");
    }
    formData.set("compensation_period", compType === "doe" ? "" : compPeriod);
    // 2026-05-14 — composable compensation components. The _enabled flag
    // is the source of truth: checkbox convention (set "on" only when
    // enabled, omit when off); target/structure always sent as strings.
    if (variableCompEnabled) formData.set("variable_comp_enabled", "on");
    formData.set("variable_comp_target", variableCompTarget);
    formData.set("variable_comp_structure", variableCompStructure);
    if (bonusEnabled) formData.set("bonus_enabled", "on");
    formData.set("bonus_target", bonusTarget);
    formData.set("bonus_structure", bonusStructure);
    if (equityOffered) formData.set("equity_offered", "on");
    formData.set("equity_note", equityNote);
    // #128 — dental-native comp model. Only persisted when a structured
    // model is chosen (simple keeps legacy fields ruling); classification
    // is orthogonal and sent whenever set. Reconciliation derives from
    // the model — no separate UI field.
    formData.set("comp_model", compModelState.compModel);
    if (compModelState.compModel !== "simple") {
      formData.set("guarantee_kind", compModelState.guaranteeKind);
      formData.set("guarantee_amount", compModelState.guaranteeAmount);
      formData.set("guarantee_duration", compModelState.guaranteeDuration);
      formData.set("percent_rate_min", compModelState.percentRateMin);
      formData.set("percent_rate_max", compModelState.percentRateMax);
      formData.set("percent_basis", compModelState.percentBasis);
      formData.set("percent_tiers_note", compModelState.percentTiersNote);
      formData.set(
        "hygiene_exam_credited",
        compModelState.hygieneExamCredited
      );
      formData.set(
        "hygienist_work_credited",
        compModelState.hygienistWorkCredited
      );
      formData.set("lab_fee_policy", compModelState.labFeePolicy);
      formData.set(
        "basis_exclusions_note",
        compModelState.basisExclusionsNote
      );
      formData.set("pay_cadence", compModelState.payCadence);
      formData.set("est_annual_min", compModelState.estAnnualMin);
      formData.set("est_annual_max", compModelState.estAnnualMax);
    }
    formData.set(
      "worker_classification",
      compModelState.workerClassification
    );
    // v1.1 — repeated `specialty` form entries; min_years_experience is
    // a single optional integer string.
    for (const sp of specialty) {
      formData.append("specialty", sp);
    }
    formData.set("min_years_experience", minYearsExperience);
    // Punch #3 — repeated entries, same shape as specialty. Server
    // whitelists against the canonical lists.
    for (const lt of requiredLicenseTypes) {
      formData.append("required_license_types", lt);
    }
    for (const ck of requiredCertifications) {
      formData.append("required_certifications", ck);
    }
    // Track F — schedule overlap inputs. Days are repeated form entries
    // like specialty/skills; evenings/weekends are boolean checkboxes
    // emitted only when on.
    for (const d of scheduleDays) {
      formData.append("schedule_days", d);
    }
    if (scheduleEvenings) formData.set("schedule_evenings", "on");
    if (scheduleWeekends) formData.set("schedule_weekends", "on");
    // Auto-adapt: a covered, non-exempt posting force-shows pay (mirrors the
    // locked checkbox in the comp step).
    if (compVisible || (payTransparency?.requiresRange && !payExempt))
      formData.set("compensation_visible", "on");
    if (payExempt) formData.set("pay_transparency_exempt", "on");
    if (hideStagesFromCandidate)
      formData.set("hide_stages_from_candidate", "on");
    // #83 Phase 4 — confidential search (sentinel-gated; create mode only).
    if (mode === "create") {
      formData.set("confidential_submitted", "1");
      if (confidential) {
        formData.set("confidential", "on");
        for (const id of confidentialAssigneeIds) {
          formData.append("confidential_assignee_ids", id);
        }
      }
    }
    formData.set("scope", scope);
    // 5G.c — only submit corporate_function on corporate scope. Server
    // validator already ignores it on other scopes; gating here too keeps
    // the wire trace clean for debugging.
    if (scope === "corporate" && corporateFunction) {
      formData.set("corporate_function", corporateFunction);
    }
    // E1.12 Slice B — external_link_label[] + external_link_url[]
    // paired arrays. Server's parseExternalLinks reads via getAll() and
    // skips fully-empty rows, so we can submit blanks for partially-
    // filled rows without leaking validation errors.
    for (const link of externalLinks) {
      formData.append("external_link_label", link.label);
      formData.append("external_link_url", link.url);
    }
    // Sentinel — tells the server's updateJob path that the form HAS a
    // wizard UI for external_links and the parsed value is authoritative.
    // Without this flag, updateJob skips writing external_links to avoid
    // wiping pre-Slice-B values. Slice B removes the gate.
    formData.set("external_links_submitted", "1");
    // v1.6 — multi-value form keys, mirroring specialty. Lets the
    // server action read getAll() and avoid comma-split parsing.
    for (const s of skills) formData.append("skills", s);
    for (const b of benefits) formData.append("benefits", b);
    // 5G.e Tier 2 — one repeated entry per ticked verification type.
    // Server's parseVerificationRequirements reads via getAll() + validates.
    for (const v of verificationRequirements) {
      formData.append("verification_requirements", v);
    }
    formData.set("requirements", requirements);
    formData.set("status", status);
    formData.set(
      "screening_questions",
      JSON.stringify(
        questions.map((q, idx) => ({
          id: q.persisted ? q.id : null,
          prompt: q.prompt.trim(),
          helper_text: q.helper_text?.trim() || null,
          kind: q.kind,
          options:
            // #71 fix (Day 28): a `scale` question stores its two end labels
            // in `options` and the DB constraint screening_options_present
            // REQUIRES options for single_select | multi_select | scale.
            // Previously scale serialized as null → constraint violation
            // ("Job created, but couldn't save screening questions").
            q.kind === "single_select" ||
            q.kind === "multi_select" ||
            q.kind === "scale"
              ? (q.options ?? []).map((o) => ({
                  id: o.id,
                  label: o.label.trim(),
                }))
              : null,
          required: q.required,
          sort_order: idx,
          // E2.10 — knockout flag + correct-answer payload travel with
          // each question. Server validates the correct-answer shape per
          // kind on insert; unsupported kinds null both fields.
          knockout: Boolean(q.knockout),
          knockout_correct_answer: q.knockout
            ? (q.knockout_correct_answer ?? null)
            : null,
        }))
      )
    );

    startTransition(async () => {
      const action = mode === "edit" ? updateJob : createJob;
      const result: JobActionState = await action({ ok: false }, formData);
      if (!result.ok) {
        setError(result.error ?? "Something went wrong.");
        return;
      }
      // v1.8 — clear the draft on a successful create. createJob
      // redirects, so this is the last chance to clean up before nav.
      if (draftKey && typeof window !== "undefined") {
        try {
          window.localStorage.removeItem(draftKey);
        } catch {
          /* noop */
        }
      }
      // createJob redirects on success; updateJob returns ok=true and stays on page.
      // For edit mode, surface a saved confirmation; the page's revalidation pulls fresh data.
      if (mode === "edit") {
        // Mark all questions as persisted (their tmp_ ids stay client-side; the
        // server has assigned real DB ids on its next read).
        setQuestions((qs) =>
          qs.map((q) => ({ ...q, persisted: true }))
        );
        setError(null);
        // Tiny nudge — flash a saved indicator. We could go fancier but ship-green.
        setSavedFlash(Date.now());
      }
    });
  }

  const [savedFlash, setSavedFlash] = useState<number | null>(null);

  const currentStep = STEPS[stepIdx];

  // Lane 6 — live posting preview (xl+). Pure derivation from the
  // wizard's own state; the aside is sticky against the page scroll
  // (no overflow ancestors on this chain — hard rule).
  //
  // P0 (Cam, Day 33): the preview claims "what candidates will see," so
  // it must mask EXACTLY like the public job page (publicLocName in
  // app/jobs/[id]/page.tsx): an anonymize_name location renders
  // "Dental Office in {city}" — never its real name — and the DSO name
  // is suppressed when ANY selected location hides its affiliation or
  // its name. Employer-only surfaces (the picker on the left) keep
  // showing real names; the leak was only in the candidate-eye pane.
  const selectedLocs = locations.filter((l) => selectedLocationIds.has(l.id));
  const selectedLocationNames = selectedLocs.map((l) =>
    l.anonymizeName
      ? l.city
        ? `Dental Office in ${l.city}`
        : "A dental office"
      : l.name
  );
  const previewDsoName =
    selectedLocs.length === 0 ||
    selectedLocs.every(
      (l) => (l.publicDsoAffiliation ?? true) && !l.anonymizeName
    )
      ? dsoName
      : undefined;
  const roleLabelForPreview =
    ROLE_OPTIONS.find((r) => r.value === roleCategory)?.label ?? roleCategory;
  const employmentLabelForPreview =
    EMPLOYMENT_OPTIONS.find((e) => e.value === employmentType)?.label ??
    employmentType;

  // Lane 6 — Matchability, recomputed per keystroke (pure fn over the
  // engine's own gating rules + text detectors). Clinical track only —
  // corporate jobs go through the corporate wizard.
  const matchability = useMemo(
    () =>
      computeClinicalMatchability({
        title,
        description,
        requirements,
        compType,
        compMin,
        compMax,
        compModel: compModelState.compModel,
        estAnnualMin: compModelState.estAnnualMin,
        estAnnualMax: compModelState.estAnnualMax,
        skills,
        specialty: Array.from(specialty),
        minYearsExperience,
        benefits,
        scheduleDays: Array.from(scheduleDays),
        profile: profileFlags,
      }),
    [
      title,
      description,
      requirements,
      compType,
      compMin,
      compMax,
      compModelState.compModel,
      compModelState.estAnnualMin,
      compModelState.estAnnualMax,
      skills,
      specialty,
      minYearsExperience,
      benefits,
      scheduleDays,
      profileFlags,
    ]
  );
  const STEP_INDEX: Record<string, number> = {
    basics: 0,
    details: 1,
    description: 2,
  };

  // #128 — the deal card the candidate will see (shared formatter with
  // the public page). Null headline for simple model = preview keeps
  // its legacy comp chip.
  const dealCard = useMemo(
    () => formatDealCard(dealCardInputFromState(compModelState)),
    [compModelState]
  );

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-8 xl:items-start">
    <div className="space-y-8 max-w-[820px]">
      {/* v1.8 — draft autosave banner. Only on create mode (draftKey
          is null in edit mode). Renders until the user picks Restore
          or Start fresh. */}
      {draftFound && !draftDismissed && (
        <div className="border border-heritage/50 bg-heritage/10 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-ink mb-0.5">
              We saved a draft of an in-progress job posting.
            </p>
            <p className="text-xs text-slate-meta">
              Last edit {timeAgoShort(new Date(draftFound.savedAt))} ago. Resume where you left off?
            </p>
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={restoreDraft}
              className="px-4 py-2 bg-primary text-primary-foreground text-2xs font-bold tracking-[1.5px] uppercase hover:bg-primary/90 transition-colors"
            >
              Restore draft
            </button>
            <button
              type="button"
              onClick={dismissDraft}
              className="px-4 py-2 border border-[var(--rule-strong)] text-ink text-2xs font-bold tracking-[1.5px] uppercase hover:bg-cream transition-colors"
            >
              Start fresh
            </button>
          </div>
        </div>
      )}
      {/* Note 5 — contextual help. First-run nudge (create only) + a
          walkthrough drawer that's always one tap away. */}
      {mode !== "edit" && stepIdx === 0 && (
        <Coachmark
          id="wizard"
          message="First time posting a job? Tap any ⓘ for a quick explanation of a field — or open “How posting works” for the full walkthrough."
        />
      )}
      <div className="flex items-center justify-end">
        <HelpDrawer helpKey="jd.overview" triggerLabel="How posting works" />
      </div>
      <WizardShell
        steps={STEPS.map((s) => ({ id: s.id, label: s.short }))}
        currentIndex={stepIdx}
        maxWidthClass="max-w-[820px]"
        stickyTopClass="top-[64px] lg:top-0"
        eyebrow={
          <>
            <BrandLockup height={28} />
            <span className="text-xs font-bold uppercase tracking-[2px] text-slate-meta">
              post a job
            </span>
          </>
        }
        meterIcon={<BrandMark className="h-3.5 w-3.5" />}
        canJumpTo={(i) => i !== stepIdx && i <= maxStepReached}
        onJump={(i) => {
          setError(null);
          setStepIdx(i);
        }}
        onBack={back}
        onNext={() => {
          if (stepIdx < STEPS.length - 1) tryAdvance();
          else handleSubmit();
        }}
        nextLabel={
          stepIdx < STEPS.length - 1
            ? "Continue"
            : mode === "create"
              ? status === "active"
                ? "Publish job"
                : "Save draft"
              : "Save changes"
        }
        busy={pending}
        error={error}
      >
        {currentStep.id === "basics" && (
          <>
            <BasicsStep
              title={title}
              onTitle={setTitle}
              roleCategory={roleCategory}
              onRoleCategory={setRoleCategory}
              employmentType={employmentType}
              onEmploymentType={setEmploymentType}
              openings={openings}
              onOpenings={setOpenings}
              scope={scope}
              onScope={setScope}
              corporateFunction={corporateFunction}
              onCorporateFunction={setCorporateFunction}
              locations={locations}
              selectedLocationIds={selectedLocationIds}
              onToggleLocation={(id) => {
                setSelectedLocationIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                });
              }}
              onSetAllLocations={(ids) => {
                setSelectedLocationIds(new Set(ids));
              }}
            />
            {/* #83 Phase 4 — confidential-search toggle + assignees (create
                mode only; edit pages manage this via their own card). */}
            {mode === "create" && teammates.length >= 0 && (
              <div className="mt-6">
                <ConfidentialSearchFields
                  teammates={teammates}
                  confidential={confidential}
                  onConfidentialChange={setConfidential}
                  assigneeIds={confidentialAssigneeIds}
                  onAssigneeIdsChange={setConfidentialAssigneeIds}
                />
              </div>
            )}
          </>
        )}

        {currentStep.id === "description" && (
          <DescriptionStep
            description={description}
            onChange={setDescription}
            dealCard={dealCard}
            workerClassification={compModelState.workerClassification}
            roleCategory={roleCategory}
            roleLabel={
              ROLE_OPTIONS.find((r) => r.value === roleCategory)?.label ??
              roleCategory
            }
            title={title}
            onTitle={setTitle}
            locationIds={Array.from(selectedLocationIds)}
            // 2026-05-26 — Details context threaded to the AI JD generator
            // so the draft references the recruiter's actual choices
            // (pay, skills, benefits, requirements, schedule) instead of
            // guessing.
            compType={compType}
            compMin={compMin}
            compMax={compMax}
            compPeriod={compPeriod}
            variableCompEnabled={variableCompEnabled}
            variableCompTarget={variableCompTarget}
            variableCompStructure={variableCompStructure}
            bonusEnabled={bonusEnabled}
            bonusTarget={bonusTarget}
            bonusStructure={bonusStructure}
            equityOffered={equityOffered}
            skills={skills}
            benefits={benefits}
            requirements={requirements}
            // scheduleDays + specialty live in Set<string> on the wizard
            // (multi-select state); convert here to the array/string shape
            // the JD generator expects.
            scheduleDays={Array.from(scheduleDays)}
            scheduleEvenings={scheduleEvenings}
            scheduleWeekends={scheduleWeekends}
            minYearsExperience={minYearsExperience}
            specialty={Array.from(specialty).join(", ")}
            employmentType={employmentType}
          />
        )}

        {currentStep.id === "details" && (
          <DetailsStep
            roleCategory={roleCategory}
            benchmarkState={benchmarkState}
            benchmarkLocationId={benchmarkLocationId}
            compModelState={compModelState}
            onCompModelState={setCompModelState}
            compType={compType}
            onCompType={setCompType}
            compMin={compMin}
            onCompMin={setCompMin}
            compMax={compMax}
            onCompMax={setCompMax}
            compPeriod={compPeriod}
            onCompPeriod={setCompPeriod}
            compVisible={compVisible}
            onCompVisible={setCompVisible}
            variableCompEnabled={variableCompEnabled}
            onVariableCompEnabled={setVariableCompEnabled}
            variableCompTarget={variableCompTarget}
            onVariableCompTarget={setVariableCompTarget}
            variableCompStructure={variableCompStructure}
            onVariableCompStructure={setVariableCompStructure}
            bonusEnabled={bonusEnabled}
            onBonusEnabled={setBonusEnabled}
            bonusTarget={bonusTarget}
            onBonusTarget={setBonusTarget}
            bonusStructure={bonusStructure}
            onBonusStructure={setBonusStructure}
            equityOffered={equityOffered}
            onEquityOffered={setEquityOffered}
            equityNote={equityNote}
            onEquityNote={setEquityNote}
            skills={skills}
            onSkills={setSkills}
            benefits={benefits}
            onBenefits={setBenefits}
            requirements={requirements}
            onRequirements={setRequirements}
            hideStagesFromCandidate={hideStagesFromCandidate}
            onHideStagesFromCandidate={setHideStagesFromCandidate}
            specialty={specialty}
            onSpecialty={setSpecialty}
            minYearsExperience={minYearsExperience}
            onMinYearsExperience={setMinYearsExperience}
            scheduleDays={scheduleDays}
            onScheduleDays={setScheduleDays}
            scheduleEvenings={scheduleEvenings}
            onScheduleEvenings={setScheduleEvenings}
            scheduleWeekends={scheduleWeekends}
            onScheduleWeekends={setScheduleWeekends}
            externalLinks={externalLinks}
            onExternalLinks={setExternalLinks}
            verificationRequirements={verificationRequirements}
            onToggleVerificationRequirement={toggleVerificationRequirement}
            requiredLicenseTypes={requiredLicenseTypes}
            onRequiredLicenseTypes={setRequiredLicenseTypes}
            requiredCertifications={requiredCertifications}
            onRequiredCertifications={setRequiredCertifications}
            payTransparency={payTransparency}
            payExempt={payExempt}
            onPayExempt={setPayExempt}
          />
        )}

        {currentStep.id === "screening" && (
          <ScreeningStep
            roleCategory={roleCategory}
            questions={questions}
            onChange={setQuestions}
          />
        )}

        {currentStep.id === "preview" && (
          <PreviewStep
            mode={mode}
            title={title}
            dsoName={dsoName}
            roleCategory={roleCategory}
            employmentType={employmentType}
            locations={locations}
            selectedLocationIds={selectedLocationIds}
            description={description}
            compMin={compMin}
            compMax={compMax}
            compPeriod={compPeriod}
            compVisible={compVisible}
            skills={skills}
            benefits={benefits}
            requirements={requirements}
            questions={questions}
            status={status}
            onStatus={setStatus}
            onJumpTo={(stepId) => {
              const idx = STEPS.findIndex((s) => s.id === stepId);
              if (idx >= 0) setStepIdx(idx);
            }}
          />
        )}

        {savedFlash && mode === "edit" && (
          <div className="mt-6 bg-cream border-l-4 border-heritage p-4">
            <p className="text-sm text-ink font-semibold">
              Saved. Changes are live.
            </p>
          </div>
        )}
      </WizardShell>
    </div>

      {/* Lane 6 — the right pane IS the posting, updating per keystroke
          (resume-builder pattern). xl-only; the wizard stays the sole
          column below that. Sticky rides the page scroll — keep this
          chain free of overflow wrappers (hard rule). */}
      <aside className="hidden xl:block sticky top-6 space-y-4">
        <PostingPreview
          title={title}
          roleLabel={roleLabelForPreview}
          employmentTypeLabel={employmentLabelForPreview}
          dsoName={previewDsoName}
          locationNames={selectedLocationNames}
          compVisible={compVisible}
          compType={compType}
          compMin={compMin}
          compMax={compMax}
          compPeriod={compPeriod}
          scheduleDays={Array.from(scheduleDays)}
          scheduleEvenings={scheduleEvenings}
          scheduleWeekends={scheduleWeekends}
          benefits={benefits}
          skills={skills}
          descriptionHtml={description}
          questionCount={questions.length}
          dealCard={dealCard}
        />
        <MatchabilityMeter
          result={matchability}
          onJumpToStep={(step) => {
            setError(null);
            setStepIdx(STEP_INDEX[step] ?? 0);
          }}
          canJumpToStep={(step) =>
            (STEP_INDEX[step] ?? 0) <= maxStepReached
          }
        />
      </aside>
    </div>
  );
}

/* ───── Step 1 — Basics ───── */

function BasicsStep({
  title,
  onTitle,
  roleCategory,
  onRoleCategory,
  employmentType,
  onEmploymentType,
  openings,
  onOpenings,
  scope,
  onScope,
  corporateFunction,
  onCorporateFunction,
  locations,
  selectedLocationIds,
  onToggleLocation,
  onSetAllLocations,
}: {
  title: string;
  onTitle: (v: string) => void;
  roleCategory: string;
  onRoleCategory: (v: string) => void;
  employmentType: string;
  onEmploymentType: (v: string) => void;
  openings: string;
  onOpenings: (v: string) => void;
  scope: JobScope;
  onScope: (v: JobScope) => void;
  corporateFunction: string;
  onCorporateFunction: (v: string) => void;
  locations: LocationOption[];
  selectedLocationIds: Set<string>;
  onToggleLocation: (id: string) => void;
  /** Bulk setter — pass full id list to select all, empty array to clear. */
  onSetAllLocations: (ids: string[]) => void;
}) {
  return (
    <div className="space-y-7">
      <div>
        <div className="text-2xs font-bold tracking-[2.5px] uppercase text-heritage-deep mb-2">
          Basics
        </div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.4px] text-ink leading-tight">
          What is the job and where is it open?
        </h2>
      </div>

      <Input
        label="Job title"
        required
        placeholder="Associate Dentist — General"
        value={title}
        onChange={onTitle}
      />

      {/* 5G.c follow-up (Cam catch 2026-05-13) — role_category is a
          clinical-vertical concept; for scope=corporate the corporate_function
          field replaces it. Hide the dropdown when on corporate scope so
          recruiters don't have to pick "Associate Dentist" for a CFO. */}
      <div
        className={
          scope === "corporate"
            ? "grid grid-cols-1 gap-5"
            : "grid grid-cols-1 sm:grid-cols-2 gap-5"
        }
      >
        {scope !== "corporate" && (
          <Select
            label="Role category"
            required
            value={roleCategory}
            onChange={onRoleCategory}
            options={
              roleCategory === "regional_manager"
                ? [...ROLE_OPTIONS, RM_LEGACY_OPTION]
                : ROLE_OPTIONS
            }
          />
        )}
        <Select
          label="Employment type"
          required
          value={employmentType}
          onChange={onEmploymentType}
          options={EMPLOYMENT_OPTIONS}
        />
        <Input
          label="Number of openings"
          type="number"
          placeholder="1"
          value={openings}
          onChange={onOpenings}
        />
      </div>

      <div>
        <div className="flex items-baseline justify-between mb-3 gap-3 flex-wrap">
          <label className="block text-xs font-bold tracking-[2px] uppercase text-slate-body">
            {scope === "corporate" ? "Anchor location" : "Practice locations"}{" "}
            {scope === "corporate" ? (
              <span className="text-slate-meta font-normal normal-case tracking-[0.3px]">
                (optional)
              </span>
            ) : (
              <span className="text-heritage">*</span>
            )}
          </label>
          {/* 2026-05-26 — Select all / Clear all bulk actions for multi-location
              DSOs. Hidden in corporate scope (single anchor) and when there's
              only one location to pick (no value-add). */}
          {scope !== "corporate" && locations.length >= 2 && (
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => onSetAllLocations(locations.map((l) => l.id))}
                disabled={selectedLocationIds.size === locations.length}
                className="text-heritage hover:text-heritage-deep font-semibold uppercase tracking-[1.5px] disabled:text-slate-meta disabled:cursor-not-allowed"
              >
                Select all
              </button>
              <span className="text-slate-meta">·</span>
              <button
                type="button"
                onClick={() => onSetAllLocations([])}
                disabled={selectedLocationIds.size === 0}
                className="text-slate-body hover:text-ink font-semibold uppercase tracking-[1.5px] disabled:text-slate-meta disabled:cursor-not-allowed"
              >
                Clear all
              </button>
              <span className="text-slate-meta normal-case tracking-normal">
                ({selectedLocationIds.size}/{locations.length})
              </span>
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-[var(--rule)] border border-[var(--rule)]">
          {locations.map((loc) => {
            const checked = selectedLocationIds.has(loc.id);
            return (
              <label
                key={loc.id}
                className={`flex items-start gap-3 p-4 cursor-pointer transition-colors ${
                  checked ? "bg-cream" : "bg-card hover:bg-cream/60"
                }`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 accent-heritage flex-shrink-0"
                  checked={checked}
                  onChange={() => onToggleLocation(loc.id)}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-sm font-semibold text-ink">
                    {loc.name}
                    {loc.anonymizeName ? (
                      <span
                        className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-ink text-ivory text-2xs font-bold tracking-[0.8px] uppercase"
                        title="This practice's name is hidden from candidates — listings show 'Dental Office in {city}'."
                      >
                        Name hidden
                      </span>
                    ) : loc.publicDsoAffiliation === false ? (
                      <span
                        className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-heritage/15 text-heritage-deep text-2xs font-bold tracking-[0.8px] uppercase"
                        title="Your dental-group name is hidden from candidates on this location's listings."
                      >
                        Anonymous
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs text-slate-meta tracking-[0.3px]">
                    {[loc.city, loc.state].filter(Boolean).join(", ") ||
                      "Address not set"}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-slate-meta">
          {scope === "corporate"
            ? "Corporate roles are DSO-wide. Pick an anchor practice if the role reports out of one, or leave blank for fully remote / floating roles."
            : scope === "regional"
              ? "Tag every practice this regional role covers. Hiring managers at any tagged practice will see this job."
              : "Tag every location this job is open at. We render separate location-specific listings on the public job board automatically."}
        </p>
        {/* #98 (Day 28) — explain the privacy badges so the tags aren't a
            mystery on this screen. Only shown when a selected/listed location
            actually carries one. Privacy itself is set per location in
            Settings → Locations (not edited here). */}
        {locations.some(
          (l) => l.anonymizeName || l.publicDsoAffiliation === false
        ) && (
          <div className="mt-3 border border-[var(--rule)] bg-cream/50 p-3 text-xs leading-relaxed text-slate-body">
            <span className="font-bold uppercase tracking-[1px] text-2xs text-slate-meta">
              What the tags mean
            </span>
            <ul className="mt-1.5 space-y-1">
              {locations.some((l) => l.publicDsoAffiliation === false) && (
                <li>
                  <span className="font-semibold">Anonymous</span> — your
                  dental-group name is hidden from candidates on this
                  location&apos;s listings (the practice name still shows).
                </li>
              )}
              {locations.some((l) => l.anonymizeName) && (
                <li>
                  <span className="font-semibold">Name hidden</span> — even the
                  practice name is hidden; listings read &ldquo;Dental Office in
                  {" "}
                  {"{city}"}.&rdquo;
                </li>
              )}
            </ul>
            <p className="mt-1.5 text-slate-meta">
              Change a location&apos;s privacy in Settings → Locations.
            </p>
          </div>
        )}
      </div>

      <div>
        <label className="block text-xs font-bold tracking-[2px] uppercase text-slate-body mb-3">
          Job scope
        </label>
        <div className="space-y-2">
          {SCOPE_OPTIONS
            // #105 (Day 28) — DSO-wide is removed from the practice wizard: as
            // built it stripped the clinical role category and duplicated the
            // Corporate wizard. Corporate roles belong in the Corporate wizard;
            // a clinical role "anywhere" is Regional + Select-all. Still shown
            // if THIS job is already corporate-scoped (legacy edit back-compat).
            .filter((opt) => opt.value !== "corporate" || scope === "corporate")
            .map((opt) => (
            <label
              key={opt.value}
              className={
                "flex items-start gap-3 px-4 py-3 border cursor-pointer transition-colors " +
                (scope === opt.value
                  ? "bg-heritage/[0.08] border-heritage"
                  : "bg-card border-[var(--rule-strong)] hover:bg-cream")
              }
            >
              <input
                type="radio"
                name="scope"
                checked={scope === opt.value}
                onChange={() => onScope(opt.value)}
                className="mt-1 accent-heritage"
              />
              <div className="flex-1">
                <div className="text-sm font-bold text-ink">
                  {opt.label}
                </div>
                <div className="text-xs text-slate-body mt-0.5 leading-relaxed">
                  {opt.helper}
                </div>
              </div>
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-meta">
          Scope controls who on your team can see this job. Owners, admins,
          and recruiters always see every job — this only changes what
          hiring managers see.
        </p>
        {/* #99 (Day 28) — DSO-wide roles are corporate roles, and we now have a
            purpose-built Corporate job wizard (remote/hybrid, report-to chains,
            corporate functions). Nudge — don't force — the recruiter there
            instead of posting a corporate-flavored job from the practice flow. */}
        {scope === "corporate" && (
          <div className="mt-3 border-l-4 border-heritage bg-heritage/[0.06] p-3.5">
            <p className="text-xs font-semibold text-ink">
              DSO-wide roles have their own wizard.
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-body">
              The Corporate job wizard is built for HQ / region-wide roles —
              in-office vs. remote vs. hybrid, travel expectations, and
              report-to chains. You can keep posting here, but the corporate
              flow will fit a DSO-wide role better.
            </p>
            <a
              href="/employer/jobs/new/corporate"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[1.5px] text-heritage-deep hover:text-ink transition-colors"
            >
              Switch to the Corporate wizard →
            </a>
          </div>
        )}
      </div>

      {/* 5G.c — corporate function selector. Only surfaces when
          scope=corporate. Lets the recruiter slot the role into one of
          The functions powering the Corporate tab filter + landing pages. */}
      {scope === "corporate" && (
        <div>
          <label
            htmlFor="corporate_function"
            className="block text-xs font-bold tracking-[2px] uppercase text-slate-body mb-2"
          >
            Corporate function{" "}
            <span className="text-slate-meta font-normal normal-case tracking-[0.3px]">
              (optional)
            </span>
          </label>
          <select
            id="corporate_function"
            value={corporateFunction}
            onChange={(e) => onCorporateFunction(e.target.value)}
            className="w-full max-w-[420px] h-[44px] px-3 bg-card border border-[var(--rule-strong)] text-ink text-sm focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
          >
            <option value="">Not specified</option>
            {CORPORATE_FUNCTIONS.map((f) => (
              <option key={f.slug} value={f.slug}>
                {f.label}
              </option>
            ))}
          </select>
          <p className="mt-2 text-xs text-slate-meta">
            Powers the Corporate Roles tab filter on the public job board
            and the role-family landing pages. Leave as &ldquo;Not
            specified&rdquo; if the role doesn&apos;t cleanly fit one
            function.
          </p>
        </div>
      )}
    </div>
  );
}

/* ───── Step 2 — Description ───── */

function DescriptionStep({
  description,
  onChange,
  dealCard,
  workerClassification,
  roleCategory,
  roleLabel,
  title,
  onTitle,
  locationIds,
  compType,
  compMin,
  compMax,
  compPeriod,
  variableCompEnabled,
  variableCompTarget,
  variableCompStructure,
  bonusEnabled,
  bonusTarget,
  bonusStructure,
  equityOffered,
  skills,
  benefits,
  requirements,
  scheduleDays,
  scheduleEvenings,
  scheduleWeekends,
  minYearsExperience,
  specialty,
  employmentType,
}: {
  description: string;
  onChange: (v: string) => void;
  /** #128 — structured deal context for the AI generator (canonical
   * phrasing from formatDealCard; null headline = simple model). */
  dealCard: { headline: string | null; estRange: string | null; chips: string[] };
  workerClassification: string;
  roleCategory: string;
  roleLabel: string;
  title: string;
  onTitle: (v: string) => void;
  /**
   * Threaded down from the wizard's selectedLocationIds Set so the AI
   * JD generator can resolve the affiliation context before drafting
   * (Phase 4.5.b launch-blocker).
   */
  locationIds: string[];
  // 2026-05-26 — Details-step context forwarded to the AI JD generator so
  // the draft references the recruiter's real choices instead of guessing.
  compType: CompensationType;
  compMin: string;
  compMax: string;
  compPeriod: string;
  variableCompEnabled: boolean;
  variableCompTarget: string;
  variableCompStructure: string;
  bonusEnabled: boolean;
  bonusTarget: string;
  bonusStructure: string;
  equityOffered: boolean;
  skills: string[];
  benefits: string[];
  requirements: string;
  scheduleDays: ReadonlyArray<string>;
  scheduleEvenings: boolean;
  scheduleWeekends: boolean;
  minYearsExperience: string;
  specialty: string;
  employmentType: string;
}) {
  return (
    <div className="space-y-6">
      <div>
        <div className="text-2xs font-bold tracking-[2.5px] uppercase text-heritage-deep mb-2">
          Description
        </div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.4px] text-ink leading-tight">
          Tell candidates about the role.
        </h2>
        <p className="mt-2 text-xs text-slate-meta leading-relaxed">
          The AI draft below uses the comp, skills, benefits, and schedule you
          set on the previous step — so the result is grounded in your actual
          job, not a generic template.
        </p>
      </div>

      <JdGeneratorPanel
        roleCategory={roleCategory}
        roleLabel={roleLabel}
        locationIds={locationIds}
        details={{
          compType,
          compMin,
          compMax,
          compPeriod,
          variableCompEnabled,
          variableCompTarget,
          variableCompStructure,
          bonusEnabled,
          bonusTarget,
          bonusStructure,
          equityOffered,
          skills,
          benefits,
          requirements,
          scheduleDays: [...scheduleDays],
          scheduleEvenings,
          scheduleWeekends,
          minYearsExperience,
          specialty,
          employmentType,
          // #128 — structured deal grounding (canonical phrasing).
          dealSummary: dealCard.headline ?? undefined,
          dealEstRange: dealCard.estRange ?? undefined,
          dealChips: dealCard.chips.length ? dealCard.chips : undefined,
          workerClassification: workerClassification || undefined,
        }}
        onApplyTitle={(t) => onTitle(t)}
        onApplyDescription={(html) => onChange(html)}
        onApplyAll={({ title: t, descriptionHtml }) => {
          onTitle(t);
          onChange(descriptionHtml);
        }}
      />

      {title.trim() && (
        <p className="text-xs text-slate-meta">
          Job title is currently:{" "}
          <span className="font-bold text-ink">{title}</span>. Edit it from the
          Basics step.
        </p>
      )}

      {/* data-jd-editor-anchor lets JdGeneratorPanel scroll the editor
          into view after an "Apply" so operators see their AI draft
          land in editable state below. */}
      <div data-jd-editor-anchor="true" className="scroll-mt-24">
        <JobDescriptionEditor
          value={description}
          onChange={onChange}
          placeholder="Describe the role, responsibilities, day-to-day, and what makes this DSO a great place to work…"
        />
      </div>
      <p className="text-xs text-slate-meta">
        Headings, bold/italic, lists, links, and blockquotes are supported. Skip
        H1 — that&apos;s reserved for the page title. The AI draft above is a
        read-only preview — your edits live below.
      </p>
    </div>
  );
}

/* ───── Step 3 — Compensation & details ───── */

function DetailsStep({
  roleCategory,
  benchmarkState,
  benchmarkLocationId,
  compModelState,
  onCompModelState,
  compType,
  onCompType,
  compMin,
  onCompMin,
  compMax,
  onCompMax,
  compPeriod,
  onCompPeriod,
  compVisible,
  onCompVisible,
  variableCompEnabled,
  onVariableCompEnabled,
  variableCompTarget,
  onVariableCompTarget,
  variableCompStructure,
  onVariableCompStructure,
  bonusEnabled,
  onBonusEnabled,
  bonusTarget,
  onBonusTarget,
  bonusStructure,
  onBonusStructure,
  equityOffered,
  onEquityOffered,
  equityNote,
  onEquityNote,
  skills,
  onSkills,
  benefits,
  onBenefits,
  requirements,
  onRequirements,
  hideStagesFromCandidate,
  onHideStagesFromCandidate,
  specialty,
  onSpecialty,
  minYearsExperience,
  onMinYearsExperience,
  scheduleDays,
  onScheduleDays,
  scheduleEvenings,
  onScheduleEvenings,
  scheduleWeekends,
  onScheduleWeekends,
  externalLinks,
  onExternalLinks,
  verificationRequirements,
  onToggleVerificationRequirement,
  requiredLicenseTypes,
  onRequiredLicenseTypes,
  requiredCertifications,
  onRequiredCertifications,
  payTransparency,
  payExempt,
  onPayExempt,
}: {
  roleCategory: string;
  benchmarkState: string | null;
  benchmarkLocationId: string | null;
  // #128 — structured dental comp (model picker + atoms).
  compModelState: CompModelState;
  onCompModelState: (next: CompModelState) => void;
  compType: CompensationType;
  onCompType: (v: CompensationType) => void;
  compMin: string;
  onCompMin: (v: string) => void;
  compMax: string;
  onCompMax: (v: string) => void;
  compPeriod: string;
  onCompPeriod: (v: string) => void;
  compVisible: boolean;
  onCompVisible: (v: boolean) => void;
  // 2026-05-14 — composable compensation components. Numeric targets are
  // strings here (wizard-state convention).
  variableCompEnabled: boolean;
  onVariableCompEnabled: (v: boolean) => void;
  variableCompTarget: string;
  onVariableCompTarget: (v: string) => void;
  variableCompStructure: string;
  onVariableCompStructure: (v: string) => void;
  bonusEnabled: boolean;
  onBonusEnabled: (v: boolean) => void;
  bonusTarget: string;
  onBonusTarget: (v: string) => void;
  bonusStructure: string;
  onBonusStructure: (v: string) => void;
  equityOffered: boolean;
  onEquityOffered: (v: boolean) => void;
  equityNote: string;
  onEquityNote: (v: string) => void;
  // v1.6 — string[] (canonical chip-picker), not legacy comma-string.
  skills: string[];
  onSkills: (v: string[]) => void;
  benefits: string[];
  onBenefits: (v: string[]) => void;
  requirements: string;
  onRequirements: (v: string) => void;
  hideStagesFromCandidate: boolean;
  onHideStagesFromCandidate: (v: boolean) => void;
  specialty: Set<string>;
  onSpecialty: (v: Set<string>) => void;
  minYearsExperience: string;
  onMinYearsExperience: (v: string) => void;
  scheduleDays: Set<string>;
  onScheduleDays: (v: Set<string>) => void;
  scheduleEvenings: boolean;
  onScheduleEvenings: (v: boolean) => void;
  scheduleWeekends: boolean;
  onScheduleWeekends: (v: boolean) => void;
  externalLinks: ExternalLinkPair[];
  onExternalLinks: (v: ExternalLinkPair[]) => void;
  verificationRequirements: Set<string>;
  onToggleVerificationRequirement: (v: VerificationTypeValue) => void;
  // Punch #3 — structured credential requirements.
  requiredLicenseTypes: Set<string>;
  onRequiredLicenseTypes: (v: Set<string>) => void;
  requiredCertifications: Set<string>;
  onRequiredCertifications: (v: Set<string>) => void;
  payTransparency: {
    requiresRange: boolean;
    requiresBenefits: boolean;
    coveredLabel: string;
    message: string;
    remoteRisk: boolean;
    remoteRiskLabel: string;
  } | null;
  payExempt: boolean;
  onPayExempt: (v: boolean) => void;
}) {
  return (
    <div className="space-y-7">
      <div>
        <div className="text-2xs font-bold tracking-[2.5px] uppercase text-heritage-deep mb-2">
          Compensation & details
        </div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.4px] text-ink leading-tight">
          Pay, perks, and must-haves.
        </h2>
      </div>

      {/* 2026-05-14 — composable compensation editor. #128 (2026-06-12):
          wrapped by CompModelBuilder — "Simple range" renders this exact
          section untouched via the children slot; structured dental
          models (straight %, guarantee + %, draw, salary-vs-%) swap in
          the dental atoms. */}
      <CompModelBuilder
        state={compModelState}
        onState={onCompModelState}
        roleCategory={roleCategory}
        specialty={specialty}
        payTransparency={
          payTransparency
            ? {
                requiresRange: payTransparency.requiresRange,
                coveredLabel: payTransparency.coveredLabel,
              }
            : null
        }
      >
      <CompensationSection
        accent="heritage"
        roleCategory={roleCategory}
        benchmarkState={benchmarkState}
        benchmarkLocationId={benchmarkLocationId}
        benchmarkSpecialty={Array.from(specialty)}
        enforcement={
          payTransparency
            ? { ...payTransparency, exempt: payExempt, onExempt: onPayExempt }
            : undefined
        }
        compType={compType}
        onCompType={onCompType}
        compMin={compMin}
        onCompMin={onCompMin}
        compMax={compMax}
        onCompMax={onCompMax}
        compPeriod={compPeriod}
        onCompPeriod={onCompPeriod}
        compVisible={compVisible}
        onCompVisible={onCompVisible}
        variableCompEnabled={variableCompEnabled}
        onVariableCompEnabled={onVariableCompEnabled}
        variableCompTarget={variableCompTarget}
        onVariableCompTarget={onVariableCompTarget}
        variableCompStructure={variableCompStructure}
        onVariableCompStructure={onVariableCompStructure}
        onSwitchToSalaryVsPercent={() => {
          onCompModelState(
            salaryVsPercentFromSimple(compModelState, {
              compMin,
              compPeriod,
              variableCompStructure,
            })
          );
          onVariableCompEnabled(false);
        }}
        bonusEnabled={bonusEnabled}
        onBonusEnabled={onBonusEnabled}
        bonusTarget={bonusTarget}
        onBonusTarget={onBonusTarget}
        bonusStructure={bonusStructure}
        onBonusStructure={onBonusStructure}
        equityOffered={equityOffered}
        onEquityOffered={onEquityOffered}
        equityNote={equityNote}
        onEquityNote={onEquityNote}
      />
      </CompModelBuilder>

      <fieldset className="border border-[var(--rule)] p-6 bg-cream/40">
        <legend className="px-2 text-xs font-bold tracking-[2px] uppercase text-heritage-deep">
          Match scoring
        </legend>
        <p className="mt-1 text-xs text-slate-meta leading-relaxed">
          These fields drive PracticeFit — the proprietary match score
          candidates and recruiters see on every application. Both are
          optional; the score adapts to whatever you fill in.
        </p>
        <div className="mt-4">
          <label className="block text-xs font-semibold text-ink mb-2">
            Specialty <span className="text-slate-meta font-normal">(pick any that apply)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {SPECIALTY_OPTIONS.map((opt) => {
              const checked = specialty.has(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    const next = new Set(specialty);
                    if (checked) next.delete(opt.value);
                    else next.add(opt.value);
                    onSpecialty(next);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    checked
                      ? "bg-heritage-deep text-primary-foreground border-heritage-deep"
                      : "bg-card text-ink border-[var(--rule)] hover:border-heritage"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
        {/* Punch #3 — structured credential requirements. Same chip
            pattern as specialty; canonical values so the fit engine and
            future knockout/filter phases read them as data, not text. */}
        <div className="mt-5">
          <label className="block text-xs font-semibold text-ink mb-2">
            Required license{" "}
            <span className="text-slate-meta font-normal">
              (pick any that qualify)
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            {LICENSE_TYPES.map((opt) => {
              const checked = requiredLicenseTypes.has(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    const next = new Set(requiredLicenseTypes);
                    if (checked) next.delete(opt.value);
                    else next.add(opt.value);
                    onRequiredLicenseTypes(next);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    checked
                      ? "bg-heritage-deep text-primary-foreground border-heritage-deep"
                      : "bg-card text-ink border-[var(--rule)] hover:border-heritage"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-2xs text-slate-meta">
            Any one of the selected licenses qualifies. Leave empty if the
            role doesn&apos;t require a license.
          </p>
        </div>
        <div className="mt-5">
          <label className="block text-xs font-semibold text-ink mb-2">
            Required certifications{" "}
            <span className="text-slate-meta font-normal">(optional)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {CERTIFICATION_KINDS.map((opt) => {
              const checked = requiredCertifications.has(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    const next = new Set(requiredCertifications);
                    if (checked) next.delete(opt.value);
                    else next.add(opt.value);
                    onRequiredCertifications(next);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    checked
                      ? "bg-heritage-deep text-primary-foreground border-heritage-deep"
                      : "bg-card text-ink border-[var(--rule)] hover:border-heritage"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-2xs text-slate-meta">
            Feeds the match score directly — more reliable than naming certs
            in the description text.
          </p>
        </div>
        <div className="mt-5">
          <Input
            label="Minimum years of dental experience (optional)"
            type="number"
            placeholder="e.g. 2"
            value={minYearsExperience}
            onChange={onMinYearsExperience}
          />
          <p className="mt-1 text-2xs text-slate-meta">
            Leave blank if there&apos;s no minimum. The score excludes this
            dimension when blank — it doesn&apos;t penalize newer candidates.
          </p>
        </div>
        <div className="mt-5">
          <label className="block text-xs font-semibold text-ink mb-2">
            Staffed days{" "}
            <span className="text-slate-meta font-normal">(optional)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {[
              { value: "mon", label: "Mon" },
              { value: "tue", label: "Tue" },
              { value: "wed", label: "Wed" },
              { value: "thu", label: "Thu" },
              { value: "fri", label: "Fri" },
              { value: "sat", label: "Sat" },
              { value: "sun", label: "Sun" },
            ].map((opt) => {
              const checked = scheduleDays.has(opt.value);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    const next = new Set(scheduleDays);
                    if (checked) next.delete(opt.value);
                    else next.add(opt.value);
                    onScheduleDays(next);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    checked
                      ? "bg-heritage-deep text-primary-foreground border-heritage-deep"
                      : "bg-card text-ink border-[var(--rule)] hover:border-heritage"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            <label className="inline-flex items-start gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={scheduleEvenings}
                onChange={(e) => onScheduleEvenings(e.target.checked)}
                className="mt-1 accent-heritage"
              />
              <span>Evening hours (5pm or later)</span>
            </label>
            <label className="inline-flex items-start gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={scheduleWeekends}
                onChange={(e) => onScheduleWeekends(e.target.checked)}
                className="mt-1 accent-heritage"
              />
              <span>Weekend shifts (Sat/Sun)</span>
            </label>
          </div>
          <p className="mt-2 text-2xs text-slate-meta">
            Powers PracticeFit&apos;s schedule overlap dimension. Leave blank if
            scheduling is flexible — the score excludes the dimension when no
            days/flags are set.
          </p>
        </div>
      </fieldset>

      {/* v1.6 — both fields use the SAME canonical pool the candidate
          side draws from, so skills + benefits no longer require exact
          string matches between sides. Type to search; pick canonical
          chips. Custom values still allowed (Enter to add) but matching
          works best on the canonical vocabulary. */}
      <ChipArrayInput
        label="Preferred skills"
        values={skills}
        onChange={onSkills}
        // Role-aware ordering: skills tied to the selected role surface
        // first in the quick-add chips (capped at 12), then universal
        // skills, then everything else alphabetically. Falls back to the
        // alphabetical flat list when role is unknown.
        options={getAllDentalSkillsPrioritized(roleCategory)}
        placeholder="Search skills — type and press Enter for custom"
        helper="Skills you'd like to see in candidates — not a hard filter. PracticeFit rewards candidates who match a few of these; missing skills don't disqualify anyone."
      />
      <ChipArrayInput
        label="Benefits"
        values={benefits}
        onChange={onBenefits}
        options={BENEFITS}
        placeholder="Search benefits — type and press Enter for custom"
        helper="Standard DSO benefits package. Pick what applies; the chip-picker keeps phrasing consistent across listings."
      />

      {/* E1.12 Slice B — external links recruiter UX. Surfaces below
          benefits since the typical use is "here's the benefits PDF" or
          "here's a video tour" — adjacent context. */}
      <ExternalLinksField
        initial={externalLinks}
        onChange={onExternalLinks}
      />

      {/* Note 6 (Dave 2026-05-21) — Requirements moved from a raw free-text
          textarea to a role-aware chip picker. Stored value stays a newline-
          joined string (jobs.requirements text column unchanged; the listing
          renders it whitespace-pre-wrap, so each chip lands on its own line
          exactly as before). Custom typing is still allowed (Enter to add) so
          nothing is lost — there's just less free-typing by default. */}
      <ChipArrayInput
        label="Requirements"
        values={requirements
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean)}
        onChange={(vals) => onRequirements(vals.join("\n"))}
        options={getJobRequirementsPrioritized(roleCategory)}
        placeholder="Search requirements — type and press Enter for custom"
        helper="Must-haves for the role — license, education, experience. Pick from role-specific suggestions or type your own; each becomes one line on the listing."
      />

      {/* 5G.e Tier 2 — verification requirements checklist. Shared
          component, mounted as its own fieldset after Requirements /
          external links. */}
      <VerificationRequirements
        accent="heritage"
        selected={verificationRequirements}
        onToggle={onToggleVerificationRequirement}
      />

      {/* Candidate visibility — escape-hatch toggle for sensitive roles. We
          ship candidate-transparent by default (DSO Hire's stance), but the
          toggle is here for the rare role (executive, sensitive search)
          where the employer wants minimal stage visibility on the candidate
          side. */}
      <fieldset className="border border-[var(--rule)] p-6 bg-cream/40">
        <legend className="px-2 text-xs font-bold tracking-[2px] uppercase text-heritage-deep">
          Candidate visibility
          <HelpTip helpKey="jd.visibility" className="ml-1.5" />
        </legend>
        <label className="mt-2 flex items-start gap-2.5 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={hideStagesFromCandidate}
            onChange={(e) => onHideStagesFromCandidate(e.target.checked)}
            className="mt-1 accent-heritage"
          />
          <div>
            <div className="font-bold mb-1">
              Hide pipeline stages from candidates
            </div>
            <div className="text-xs text-slate-body leading-relaxed">
              Candidates normally see Submitted, In review, Interview or
                Offer, once something real has happened: you’ve invited them or
                sent a letter, not when you move a card. Turn this on for a
                sensitive role and they’ll see &ldquo;In review&rdquo; until
                they reach Offer or Hired.
              Most roles should leave this off.
            </div>
          </div>
        </label>
      </fieldset>
    </div>
  );
}

/* ───── Step 4 — Screening questions ───── */

function ScreeningStep({
  roleCategory,
  questions,
  onChange,
}: {
  roleCategory: string;
  questions: WizardScreeningQuestion[];
  onChange: (qs: WizardScreeningQuestion[]) => void;
}) {
  // Cam UX cleanup 2026-05-13 — collapsed-card mode. Expanded set tracks
  // which question IDs are currently expanded. By default ALL questions
  // start collapsed (so reopening a job with 14 questions shows a list,
  // not a wall of forms). Newly-added questions auto-expand so the user
  // can fill them in without an extra click.
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addQuestion = (kind: ScreeningQuestionKind) => {
    const newQ: WizardScreeningQuestion = {
      id: `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      persisted: false,
      prompt: "",
      helper_text: null,
      kind,
      options:
        kind === "single_select" || kind === "multi_select"
          ? [
              { id: `opt_${Date.now()}_a`, label: "" },
              { id: `opt_${Date.now()}_b`, label: "" },
            ]
          : kind === "scale"
            ? // #71 — a scale stores its two end labels in `options`, keyed
              // 'low'/'high' so the candidate-side slider can read them.
              [
                { id: "low", label: "" },
                { id: "high", label: "" },
              ]
            : null,
      required: false,
      sort_order: questions.length,
    };
    onChange([...questions, newQ]);
    // Newly-added cards auto-expand.
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add(newQ.id);
      return next;
    });
  };

  const updateQ = (id: string, patch: Partial<WizardScreeningQuestion>) => {
    onChange(questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const removeQ = (id: string) => {
    onChange(questions.filter((q) => q.id !== id));
  };

  const move = (id: string, direction: -1 | 1) => {
    const idx = questions.findIndex((q) => q.id === id);
    if (idx < 0) return;
    const target = idx + direction;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  // #73 — drag-to-reorder. Collapsed cards are drag targets; the up/down
  // arrows stay as a fallback. Pure array reorder, no data risk.
  const dragIndex = useRef<number | null>(null);
  const reorder = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return;
    const next = [...questions];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="text-2xs font-bold tracking-[2.5px] uppercase text-heritage-deep mb-2">
          Screening questions
        </div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.4px] text-ink leading-tight">
          What do you want to know up front?
        </h2>
        <p className="mt-3 text-sm text-slate-body leading-relaxed">
          Optional. Candidates answer these as part of their application — pick
          the ones that actually filter. You can add more later.
        </p>
      </div>

      <HelpDisclosure helpKey="jd.screening" />

      <RecommendedQuestionsPanel
        roleCategory={roleCategory}
        questions={questions}
        onChange={onChange}
      />

      {questions.length === 0 && (
        <div className="border border-dashed border-[var(--rule-strong)] p-6 text-center bg-cream/40">
          <p className="text-sm text-slate-body mb-4">
            No screening questions yet.
          </p>
          <p className="text-xs text-slate-meta">
            Add a question below to get started.
          </p>
        </div>
      )}

      {questions.length >= 2 && (
        <p className="text-xs text-slate-meta">
          Drag a collapsed card to reorder — or use the arrows.
        </p>
      )}

      {questions.map((q, idx) => {
        const collapsed = !expandedIds.has(q.id);
        return (
          <div
            key={q.id}
            draggable={collapsed}
            onDragStart={(e) => {
              dragIndex.current = idx;
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (dragIndex.current !== null && dragIndex.current !== idx)
                e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIndex.current !== null) reorder(dragIndex.current, idx);
              dragIndex.current = null;
            }}
            onDragEnd={() => {
              dragIndex.current = null;
            }}
            className={collapsed ? "cursor-grab active:cursor-grabbing" : ""}
          >
            <QuestionCard
              question={q}
              index={idx}
              total={questions.length}
              onUpdate={(patch) => updateQ(q.id, patch)}
              onRemove={() => removeQ(q.id)}
              onMove={(dir) => move(q.id, dir)}
              expanded={expandedIds.has(q.id)}
              onToggleExpand={() => toggleExpand(q.id)}
            />
          </div>
        );
      })}

      <div>
        <div className="text-xs font-bold tracking-[2px] uppercase text-slate-body mb-3">
          Add a question
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              "short_text",
              "long_text",
              "yes_no",
              "single_select",
              "multi_select",
              "number",
              "scale",
            ] as ScreeningQuestionKind[]
          ).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => addQuestion(k)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[var(--rule-strong)] text-ink text-2xs font-bold tracking-[1.5px] uppercase hover:bg-cream transition-colors"
            >
              <Plus className="h-3 w-3" />
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function QuestionCard({
  question,
  index,
  total,
  onUpdate,
  onRemove,
  onMove,
  expanded,
  onToggleExpand,
}: {
  question: WizardScreeningQuestion;
  index: number;
  total: number;
  onUpdate: (patch: Partial<WizardScreeningQuestion>) => void;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  /** Cam UX cleanup — collapsed cards show a single-line summary instead
      of the full editor form. Saves vertical scroll for jobs with many
      questions. */
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const isSelect =
    question.kind === "single_select" || question.kind === "multi_select";
  const isScale = question.kind === "scale";
  const scaleLabel = (id: "low" | "high") =>
    (question.options ?? []).find((o) => o.id === id)?.label ?? "";

  const updateOption = (id: string, label: string) => {
    if (!question.options) return;
    onUpdate({
      options: question.options.map((o) =>
        o.id === id ? { ...o, label } : o
      ),
    });
  };

  const addOption = () => {
    const newOpt: ScreeningQuestionOption = {
      id: `opt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: "",
    };
    onUpdate({ options: [...(question.options ?? []), newOpt] });
  };

  const removeOption = (id: string) => {
    onUpdate({ options: (question.options ?? []).filter((o) => o.id !== id) });
  };

  return (
    <div
      id={`screening-q-${question.id}`}
      className="border border-[var(--rule)] p-5 bg-card"
    >
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span className="text-2xs font-bold tracking-[2px] uppercase text-slate-meta">
            Q{index + 1}
          </span>
          <span className="text-xs font-bold tracking-[2px] uppercase text-heritage-deep px-2 py-1 bg-heritage/[0.08]">
            {KIND_LABELS[question.kind]}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            className="p-1.5 text-slate-meta hover:text-ink hover:bg-cream transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Move up"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            className="p-1.5 text-slate-meta hover:text-ink hover:bg-cream transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Move down"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="p-1.5 text-danger hover:text-danger hover:bg-danger-bg transition-colors"
            aria-label="Remove question"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Cam UX cleanup 2026-05-13 — collapsed-mode summary. One line:
          prompt + required/knockout chips. Click anywhere or hit Edit to
          expand into the full editor. Newly-added questions start
          expanded; previously-existing questions start collapsed. */}
      {!expanded && (
        <button
          type="button"
          onClick={onToggleExpand}
          className="w-full text-left -mx-1 px-1 py-1 group rounded hover:bg-cream/50 transition-colors"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 text-sm text-ink truncate">
              {question.prompt.trim() ? (
                question.prompt
              ) : (
                <span className="italic text-slate-meta">
                  (empty prompt — click Edit to fill in)
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {question.required && (
                <span className="text-2xs font-bold tracking-[1.2px] uppercase text-heritage-deep">
                  Required
                </span>
              )}
              {question.knockout && (
                <span className="text-2xs font-bold tracking-[1.2px] uppercase text-warning bg-warning-bg px-1.5 py-0.5">
                  Knockout
                </span>
              )}
              <span className="text-2xs font-bold tracking-[1.5px] uppercase text-heritage-deep group-hover:text-ink transition-colors ml-2">
                Edit →
              </span>
            </div>
          </div>
        </button>
      )}

      {expanded && (
      <div className="space-y-3">
        <Input
          label="Prompt"
          required
          placeholder="What is your ideal start date?"
          value={question.prompt}
          onChange={(v) => onUpdate({ prompt: v })}
        />
        <Input
          label="Helper text (optional)"
          placeholder="Show this under the question to clarify what you want."
          value={question.helper_text ?? ""}
          onChange={(v) => onUpdate({ helper_text: v || null })}
        />

        {isSelect && (
          <div>
            <label className="block text-xs font-bold tracking-[2px] uppercase text-slate-body mb-2">
              Options <span className="text-heritage">*</span>
            </label>
            <div className="space-y-2">
              {(question.options ?? []).map((opt, idx) => (
                <div key={opt.id} className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-meta w-6">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={opt.label}
                    onChange={(e) => updateOption(opt.id, e.target.value)}
                    placeholder={`Option ${idx + 1}`}
                    className="flex-1 px-3 py-2 bg-cream border border-[var(--rule-strong)] text-ink text-sm placeholder:text-slate-meta focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => removeOption(opt.id)}
                    disabled={(question.options ?? []).length <= 2}
                    className="p-2 text-danger hover:text-danger hover:bg-danger-bg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    aria-label="Remove option"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={addOption}
              className="mt-2 inline-flex items-center gap-1.5 text-2xs font-bold tracking-[1.5px] uppercase text-heritage-deep hover:text-ink transition-colors"
            >
              <Plus className="h-3 w-3" />
              Add option
            </button>
          </div>
        )}

        {isScale && (
          <div>
            <label className="block text-[0.889rem] font-bold text-ink mb-1.5">
              Slider end labels <span className="text-heritage">*</span>
            </label>
            <p className="mb-2.5 text-xs text-slate-meta">
              Candidates drag a <strong>1–5</strong> slider between these two
              ends — best for attitude or comfort-level questions. For a count
              or amount (e.g. &ldquo;how many locations&rdquo;), use a{" "}
              <strong>Number</strong> question instead.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Left end (1)"
                placeholder="e.g. Prefer clinical focus"
                value={scaleLabel("low")}
                onChange={(v) => updateOption("low", v)}
              />
              <Input
                label="Right end (5)"
                placeholder="e.g. I love patient interaction"
                value={scaleLabel("high")}
                onChange={(v) => updateOption("high", v)}
              />
            </div>
          </div>
        )}

        <label className="flex items-center gap-2.5 text-sm text-ink cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={question.required}
            onChange={(e) => onUpdate({ required: e.target.checked })}
            className="accent-heritage"
          />
          <span>Required — candidate must answer this to submit.</span>
        </label>

        {/* E2.10 — Soft knockout toggle + per-kind correct-answer authoring.
            short_text + long_text don't support knockout (free text is too
            ambiguous to evaluate); for those kinds we render a disabled-
            state explainer rather than the checkbox. */}
        <KnockoutAuthoring question={question} onUpdate={onUpdate} />

        {/* Cam UX cleanup — collapse button at the bottom of the expanded
            editor so the recruiter can stash the question after editing
            it without scrolling up. */}
        <div className="pt-2 border-t border-[var(--rule)] mt-1">
          <button
            type="button"
            onClick={onToggleExpand}
            className="text-2xs font-bold tracking-[1.5px] uppercase text-heritage-deep hover:text-ink transition-colors"
          >
            ↑ Collapse this question
          </button>
        </div>
      </div>
      )}
    </div>
  );
}

/**
 * Knockout authoring sub-form. Renders the "Mark as knockout" checkbox and,
 * when checked, a per-kind correct-answer editor.
 *
 * Exported so the edit-page (/employer/jobs/[id]/edit) can render the same
 * authoring UI inside its sibling QuestionCard. Both surfaces operate on
 * the same WizardScreeningQuestion shape, so the component is portable;
 * keeping them in sync via a single import is preferable to maintaining
 * two copies that drift over time. Cam catch 2026-05-13 PM — toggle was
 * only wired into the wizard's QuestionCard, not the edit-page's local
 * copy, so existing jobs couldn't be tagged as knockout.
 */
export function KnockoutAuthoring({
  question,
  onUpdate,
}: {
  question: WizardScreeningQuestion;
  onUpdate: (patch: Partial<WizardScreeningQuestion>) => void;
}) {
  const kind = question.kind;
  const supported =
    kind === "yes_no" ||
    kind === "single_select" ||
    kind === "multi_select" ||
    kind === "number";

  if (!supported) {
    return (
      <div className="flex items-start gap-2.5 text-xs text-slate-meta pt-1">
        <span className="mt-0.5">·</span>
        <span>
          Knockout filtering isn&apos;t available for free-text questions —
          there&apos;s no reliable way to auto-evaluate the answer. Use a
          yes/no, select, or number question if you need knockout behavior.
        </span>
      </div>
    );
  }

  const checked = Boolean(question.knockout);
  const ca = (question.knockout_correct_answer ?? {}) as Record<string, unknown>;

  const setKnockout = (next: boolean) => {
    if (!next) {
      onUpdate({ knockout: false, knockout_correct_answer: null });
      return;
    }
    // Seed a sensible default correct-answer per kind so the UI doesn't
    // start in a "no value" state.
    let seed: Record<string, unknown>;
    if (kind === "yes_no") seed = { expected: "yes" };
    else if (kind === "single_select") seed = { expected_option_ids: [] };
    else if (kind === "multi_select") seed = { must_include_option_ids: [] };
    else seed = { operator: ">=", value: 0 };
    onUpdate({ knockout: true, knockout_correct_answer: seed });
  };

  const patchCorrect = (patch: Record<string, unknown>) => {
    onUpdate({
      knockout_correct_answer: { ...ca, ...patch },
    });
  };

  const toggleOptionId = (optId: string, field: string) => {
    const current = Array.isArray(ca[field])
      ? (ca[field] as string[]).slice()
      : [];
    const idx = current.indexOf(optId);
    if (idx >= 0) current.splice(idx, 1);
    else current.push(optId);
    patchCorrect({ [field]: current });
  };

  return (
    <div className="pt-1">
      <label className="flex items-center gap-2.5 text-sm text-ink cursor-pointer">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => setKnockout(e.target.checked)}
          className="accent-amber-700"
        />
        <span>
          Mark as <strong className="text-warning">knockout</strong> —
          flag the application when the candidate&apos;s answer doesn&apos;t
          match.{" "}
          <span className="text-slate-meta font-normal">
            (No auto-reject; just a visible flag on your kanban.)
          </span>
        </span>
      </label>

      {checked && (
        <div className="mt-3 ml-7 border-l-2 border-warning pl-4 py-1">
          <div className="text-2xs font-bold tracking-[1.5px] uppercase text-warning mb-2">
            Correct answer
          </div>

          {kind === "yes_no" && (
            <div className="flex items-center gap-4">
              {(["yes", "no"] as const).map((v) => (
                <label
                  key={v}
                  className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer"
                >
                  <input
                    type="radio"
                    name={`knockout_yn_${question.id}`}
                    checked={ca.expected === v}
                    onChange={() => patchCorrect({ expected: v })}
                    className="accent-heritage"
                  />
                  <span className="capitalize">{v} is correct</span>
                </label>
              ))}
            </div>
          )}

          {kind === "single_select" && (
            <div className="space-y-1.5">
              <p className="text-2xs text-slate-meta mb-1">
                Check any option(s) the candidate must pick to pass.
              </p>
              {(question.options ?? []).map((opt) => {
                const isChecked = Array.isArray(ca.expected_option_ids)
                  ? (ca.expected_option_ids as string[]).includes(opt.id)
                  : false;
                return (
                  <label
                    key={opt.id}
                    className="flex items-center gap-2 text-xs text-ink cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() =>
                        toggleOptionId(opt.id, "expected_option_ids")
                      }
                      className="accent-heritage"
                    />
                    <span>{opt.label || "(empty label)"}</span>
                  </label>
                );
              })}
              {(question.options ?? []).length === 0 && (
                <p className="text-xs text-slate-meta italic">
                  Add options above first.
                </p>
              )}
            </div>
          )}

          {kind === "multi_select" && (
            <div className="space-y-1.5">
              <p className="text-2xs text-slate-meta mb-1">
                Check option(s) the candidate must include in their selection
                to pass.
              </p>
              {(question.options ?? []).map((opt) => {
                const isChecked = Array.isArray(ca.must_include_option_ids)
                  ? (ca.must_include_option_ids as string[]).includes(opt.id)
                  : false;
                return (
                  <label
                    key={opt.id}
                    className="flex items-center gap-2 text-xs text-ink cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() =>
                        toggleOptionId(opt.id, "must_include_option_ids")
                      }
                      className="accent-heritage"
                    />
                    <span>{opt.label || "(empty label)"}</span>
                  </label>
                );
              })}
              {(question.options ?? []).length === 0 && (
                <p className="text-xs text-slate-meta italic">
                  Add options above first.
                </p>
              )}
            </div>
          )}

          {kind === "number" && (
            <div className="flex items-center gap-2">
              <select
                value={String(ca.operator ?? ">=")}
                onChange={(e) => patchCorrect({ operator: e.target.value })}
                className="h-[36px] px-2 bg-card border border-[var(--rule-strong)] text-ink text-sm focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
              >
                <option value=">=">≥ at least</option>
                <option value="<=">≤ at most</option>
                <option value="=">= exactly</option>
              </select>
              <input
                type="number"
                value={String(ca.value ?? "")}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  patchCorrect({
                    value: Number.isFinite(n) ? n : 0,
                  });
                }}
                className="h-[36px] w-32 px-3 bg-card border border-[var(--rule-strong)] text-ink text-sm focus:outline-none focus:border-heritage focus:ring-1 focus:ring-heritage transition-colors"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ───── Step 5 — Preview ───── */

function PreviewStep({
  mode,
  title,
  dsoName,
  roleCategory,
  employmentType,
  locations,
  selectedLocationIds,
  description,
  compMin,
  compMax,
  compPeriod,
  compVisible,
  skills,
  benefits,
  requirements,
  questions,
  status,
  onStatus,
  onJumpTo,
}: {
  mode: "create" | "edit";
  title: string;
  dsoName?: string;
  roleCategory: string;
  employmentType: string;
  locations: LocationOption[];
  selectedLocationIds: Set<string>;
  description: string;
  compMin: string;
  compMax: string;
  compPeriod: string;
  compVisible: boolean;
  skills: string[];
  benefits: string[];
  requirements: string;
  questions: WizardScreeningQuestion[];
  status: string;
  onStatus: (v: string) => void;
  onJumpTo: (id: StepId) => void;
}) {
  const role =
    ROLE_OPTIONS.find((r) => r.value === roleCategory)?.label ?? roleCategory;
  const employment =
    EMPLOYMENT_OPTIONS.find((e) => e.value === employmentType)?.label ??
    employmentType;
  const selectedLocations = locations.filter((l) =>
    selectedLocationIds.has(l.id)
  );

  // #75 — "view as candidate" preview toggle. Renders the posting the way a
  // candidate sees it (masked employer identity included) vs. the employer
  // review. Pre-save, so it's rendered from the in-memory wizard state.
  const [viewAsCandidate, setViewAsCandidate] = useState(false);
  const candidateEmployerLabel = (() => {
    const anon = selectedLocations.find((l) => l.anonymizeName);
    if (anon) return `Dental practice in ${anon.city ?? "your area"}`;
    const priv = selectedLocations.find((l) => l.publicDsoAffiliation === false);
    if (priv) return priv.name;
    return dsoName || "Your practice";
  })();

  // Pre-publish name-leak nudge (anonymity, 2026-06-04). Masking hides the
  // structured name, but free text the recruiter typed (title/body) can still
  // leak it. When any selected location is private/anonymized, scan and warn.
  const anySelectedMasked = selectedLocations.some(
    (l) => l.publicDsoAffiliation === false || l.anonymizeName === true
  );
  const namesToCheck: string[] = [];
  if (anySelectedMasked) {
    // A private location hides the corporate DSO name.
    if (dsoName) namesToCheck.push(dsoName);
    // An anonymized location hides its practice name too.
    for (const l of selectedLocations) {
      if (l.anonymizeName) namesToCheck.push(l.name);
    }
  }
  const leakedNames =
    namesToCheck.length > 0
      ? findNameLeaks(
          [title, stripHtml(description), requirements],
          namesToCheck
        )
      : [];

  return (
    <div className="space-y-6">
      <div>
        <div className="text-2xs font-bold tracking-[2.5px] uppercase text-heritage-deep mb-2">
          Preview & publish
        </div>
        <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.4px] text-ink leading-tight">
          Final check before it goes live.
        </h2>
      </div>

      <div className="inline-flex rounded-full border border-[var(--rule)] bg-cream p-1 text-xs font-bold uppercase tracking-[1px]">
        <button
          type="button"
          onClick={() => setViewAsCandidate(false)}
          className={
            "rounded-full px-3.5 py-1.5 transition-colors " +
            (!viewAsCandidate
              ? "bg-primary text-primary-foreground"
              : "text-slate-body hover:text-ink")
          }
        >
          Employer review
        </button>
        <button
          type="button"
          onClick={() => setViewAsCandidate(true)}
          className={
            "rounded-full px-3.5 py-1.5 transition-colors " +
            (viewAsCandidate
              ? "bg-primary text-primary-foreground"
              : "text-slate-body hover:text-ink")
          }
        >
          View as candidate
        </button>
      </div>

      {leakedNames.length > 0 && (
        <div className="border-l-4 border-warning bg-warning-bg p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-warning flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-warning">
                This listing is set to private, but the text still names{" "}
                {leakedNames.map((n, i) => (
                  <span key={n}>
                    {i > 0 ? ", " : ""}
                    <span className="font-extrabold">&ldquo;{n}&rdquo;</span>
                  </span>
                ))}
                .
              </p>
              <p className="mt-1 text-xs text-warning/80 leading-relaxed">
                Candidates will still see{" "}
                {leakedNames.length === 1 ? "that name" : "those names"} in the
                title or description even though the practice identity is masked
                everywhere else. Use the <strong>Edit</strong> links below to
                reword it, or publish anyway if that&apos;s intentional.
              </p>
            </div>
          </div>
        </div>
      )}

      {!viewAsCandidate && (
        <>
      <ReviewBlock label="Basics" onEdit={() => onJumpTo("basics")}>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
          <Row label="Title" value={title || "—"} />
          <Row label="Role" value={role} />
          <Row label="Employment" value={employment} />
          <Row
            label="Locations"
            value={
              selectedLocations.length > 0
                ? selectedLocations.map((l) => l.name).join(", ")
                : "—"
            }
          />
        </dl>
      </ReviewBlock>

      <ReviewBlock label="Description" onEdit={() => onJumpTo("description")}>
        {description.replace(/<[^>]*>/g, "").trim() ? (
          <div
            className="dso-prose text-sm"
            dangerouslySetInnerHTML={{ __html: description }}
          />
        ) : (
          <p className="text-sm text-slate-meta italic">
            No description yet.
          </p>
        )}
      </ReviewBlock>

      <ReviewBlock label="Compensation & details" onEdit={() => onJumpTo("details")}>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
          <Row
            label="Pay range"
            value={formatComp(compMin, compMax, compPeriod)}
          />
          <Row label="Public" value={compVisible ? "Yes" : "Hidden"} />
          {skills.length > 0 && (
            <Row label="Skills" value={skills.join(", ")} />
          )}
          {benefits.length > 0 && (
            <Row label="Benefits" value={benefits.join(", ")} />
          )}
        </dl>
        {requirements.trim() && (
          <div className="mt-3 pt-3 border-t border-[var(--rule)]">
            <div className="text-2xs font-bold tracking-[1.5px] uppercase text-slate-meta mb-1">
              Requirements
            </div>
            <pre className="text-sm text-ink whitespace-pre-wrap font-sans leading-relaxed">
              {requirements}
            </pre>
          </div>
        )}
      </ReviewBlock>

      <ReviewBlock
        label={`Screening questions (${questions.length})`}
        onEdit={() => onJumpTo("screening")}
      >
        {questions.length === 0 ? (
          <p className="text-sm text-slate-meta italic">
            None — candidates apply with just resume + cover letter.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {questions.map((q, idx) => (
              <li key={q.id} className="text-sm">
                <span className="text-slate-meta font-bold mr-2">
                  {idx + 1}.
                </span>
                <span className="text-ink">{q.prompt || "(empty prompt)"}</span>
                {q.required && (
                  <span className="ml-2 text-2xs font-bold tracking-[1.5px] uppercase text-heritage-deep">
                    required
                  </span>
                )}
                <span className="ml-2 text-2xs tracking-[0.5px] uppercase text-slate-meta">
                  · {KIND_LABELS[q.kind]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </ReviewBlock>
        </>
      )}

      {viewAsCandidate && (
        <CandidateJobPreview
          employerLabel={candidateEmployerLabel}
          title={title}
          role={role}
          employment={employment}
          locationLabel={
            selectedLocations
              .map((l) => [l.city, l.state].filter(Boolean).join(", "))
              .filter(Boolean)
              .join(" · ") || null
          }
          description={description}
          comp={compVisible ? formatComp(compMin, compMax, compPeriod) : null}
          benefits={benefits}
          requirements={requirements}
          questionCount={questions.length}
        />
      )}

      <div className="border border-[var(--rule)] p-5 bg-cream/40">
        <label className="block text-xs font-bold tracking-[2px] uppercase text-slate-body mb-3">
          Publish status
        </label>
        <div className="space-y-2">
          {(mode === "edit" ? STATUS_OPTIONS_EDIT : STATUS_OPTIONS).map(
            (opt) => (
              <label
                key={opt.value}
                className={
                  "flex items-center gap-3 px-4 py-2.5 border cursor-pointer transition-colors " +
                  (status === opt.value
                    ? "bg-heritage/[0.08] border-heritage"
                    : "bg-card border-[var(--rule-strong)] hover:bg-cream")
                }
              >
                <input
                  type="radio"
                  name="status"
                  checked={status === opt.value}
                  onChange={() => onStatus(opt.value)}
                  className="accent-heritage"
                />
                <span className="text-sm text-ink">{opt.label}</span>
                {opt.value === "active" && status === opt.value && (
                  <Check className="h-3.5 w-3.5 text-heritage-deep ml-auto" />
                )}
              </label>
            )
          )}
        </div>
      </div>
    </div>
  );
}

/* #75 — candidate-eye-view of the posting, rendered from in-memory wizard
   state (the job isn't saved yet, so we can't link the public page). */
function CandidateJobPreview({
  employerLabel,
  title,
  role,
  employment,
  locationLabel,
  description,
  comp,
  benefits,
  requirements,
  questionCount,
}: {
  employerLabel: string;
  title: string;
  role: string;
  employment: string;
  locationLabel: string | null;
  description: string;
  comp: string | null;
  benefits: string[];
  requirements: string;
  questionCount: number;
}) {
  const hasDesc = description.replace(/<[^>]*>/g, "").trim().length > 0;
  const chip =
    "rounded-full bg-cream px-3 py-1 text-xs font-semibold text-slate-body";
  return (
    <div className="border border-[var(--rule)] bg-card p-6 sm:p-8">
      <div className="mb-3 text-2xs font-bold uppercase tracking-[2px] text-heritage-deep">
        How candidates see this
      </div>
      <div className="text-xs font-semibold text-slate-meta">
        {employerLabel}
      </div>
      <h3 className="mt-1 text-2xl font-extrabold leading-tight tracking-[-0.5px] text-ink">
        {title || "Untitled role"}
      </h3>
      <div className="mt-3 flex flex-wrap gap-2">
        <span className={chip}>{role}</span>
        <span className={chip}>{employment}</span>
        {locationLabel && <span className={chip}>{locationLabel}</span>}
        {comp && (
          <span className="rounded-full bg-heritage/10 px-3 py-1 text-xs font-semibold text-heritage-deep">
            {comp}
          </span>
        )}
      </div>
      {hasDesc ? (
        <div
          className="dso-prose mt-5 text-sm"
          dangerouslySetInnerHTML={{ __html: description }}
        />
      ) : (
        <p className="mt-5 text-sm italic text-slate-meta">
          No description yet — candidates would see an empty role description.
        </p>
      )}
      {benefits.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 text-2xs font-bold uppercase tracking-[1.5px] text-slate-meta">
            Benefits
          </div>
          <div className="flex flex-wrap gap-2">
            {benefits.map((b) => (
              <span
                key={b}
                className="rounded-full border border-[var(--rule)] px-3 py-1 text-xs text-slate-body"
              >
                {b}
              </span>
            ))}
          </div>
        </div>
      )}
      {requirements.trim() && (
        <div className="mt-5">
          <div className="mb-1 text-2xs font-bold uppercase tracking-[1.5px] text-slate-meta">
            Requirements
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink">
            {requirements}
          </pre>
        </div>
      )}
      <p className="mt-6 border-t border-[var(--rule)] pt-4 text-xs text-slate-meta">
        {questionCount > 0
          ? `${questionCount} screening question${questionCount === 1 ? "" : "s"} on apply.`
          : "Candidates apply with just resume + cover letter."}
      </p>
    </div>
  );
}

function ReviewBlock({
  label,
  onEdit,
  children,
}: {
  label: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="border border-[var(--rule)] p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="text-xs font-bold tracking-[2px] uppercase text-slate-body">
          {label}
        </div>
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex items-center gap-1 text-2xs font-bold tracking-[1.5px] uppercase text-heritage-deep hover:text-ink transition-colors"
        >
          <Pencil className="h-3 w-3" />
          Edit
        </button>
      </div>
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-2xs font-bold tracking-[1.5px] uppercase text-slate-meta">
        {label}
      </dt>
      <dd className="text-sm text-ink mt-0.5">{value}</dd>
    </div>
  );
}

function formatComp(min: string, max: string, period: string): string {
  if (!min && !max) return "—";
  const periodLabel: Record<string, string> = {
    hourly: "/hr",
    daily: "/day",
    annual: "/yr",
  };
  const suffix = period ? periodLabel[period] ?? "" : "";
  // Format with thousands separators ($190,000) — state holds raw digits.
  const fmt = (s: string) => {
    const d = s.replace(/[^\d]/g, "");
    return d ? Number(d).toLocaleString("en-US") : s;
  };
  if (!max) return `$${fmt(min)}+${suffix}`;
  if (!min) return `up to $${fmt(max)}${suffix}`;
  return `$${fmt(min)}–$${fmt(max)}${suffix}`;
}

/* ───── Validation ───── */

function validateQuestions(
  questions: WizardScreeningQuestion[]
): string | null {
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q.prompt.trim()) {
      return `Question ${i + 1}: prompt is empty.`;
    }
    if (q.kind === "single_select" || q.kind === "multi_select") {
      if (!q.options || q.options.length < 2) {
        return `Question ${i + 1}: needs at least 2 options.`;
      }
      for (let j = 0; j < q.options.length; j++) {
        if (!q.options[j].label.trim()) {
          return `Question ${i + 1}: option ${j + 1} is empty.`;
        }
      }
    }
    // #90 (Day 28) — a scale question stores its two end labels in options;
    // catch a missing label here with a numbered, human message instead of
    // letting it hit the DB's screening_options_present constraint and surface
    // a raw error the recruiter can't act on.
    if (q.kind === "scale") {
      const opts = q.options ?? [];
      const low = (opts.find((o) => o.id === "low")?.label ?? opts[0]?.label ?? "").trim();
      const high = (opts.find((o) => o.id === "high")?.label ?? opts[1]?.label ?? "").trim();
      if (!low || !high) {
        return `Question ${i + 1} (scale): add a label for both the low and high end of the slider.`;
      }
    }
  }
  return null;
}

/* ───── Reusable inputs ───── */

function Input({
  label,
  required,
  type = "text",
  placeholder,
  value,
  onChange,
}: {
  label: string;
  required?: boolean;
  type?: string;
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <FieldShell
      label={
        <>
          {label} {required && <span className="text-heritage">*</span>}
        </>
      }
    >
      <TextField
        value={value}
        onChange={onChange}
        type={type === "number" ? "number" : "text"}
        inputMode={type === "number" ? "numeric" : undefined}
        placeholder={placeholder}
      />
    </FieldShell>
  );
}

function Select({
  label,
  required,
  value,
  onChange,
  options,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <FieldShell
      label={
        <>
          {label} {required && <span className="text-heritage">*</span>}
        </>
      }
    >
      <SelectField
        value={value}
        onChange={onChange}
        options={options}
        widthClass="w-full"
      />
    </FieldShell>
  );
}
