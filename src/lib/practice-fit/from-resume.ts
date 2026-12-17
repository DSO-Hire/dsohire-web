/**
 * What a resume can honestly tell the fit engine (2026-12-17).
 *
 * Cam's rule: a resume is a partial picture, so it may support a match but
 * must never sink one. Three consequences, enforced here and in compute.ts:
 *   1. Only fill what the profile left blank, and only from fields the
 *      parser was reasonably sure about.
 *   2. Something a resume doesn't mention is "not mentioned", never "missing".
 *      compute.ts drops those factors instead of scoring them low.
 *   3. Read job titles strictly. "Assistant Manager" at a shoe store is not a
 *      dental assistant, and a wrong guess would put words in their mouth.
 *
 * Pure and client-safe: no I/O.
 */

import type { CandidateFitInputs, FitDimensionKey } from "./types";
import type { CanonicalRole } from "./role-canonicalize";

/** Titles clear enough to read a dental role from, most specific first. */
const TITLE_ROLES: Array<[RegExp, CanonicalRole]> = [
  [/\b(dental )?hygienist\b|\brdh\b/i, "hygienist"],
  [/\bdental therapist\b/i, "dental_therapist"],
  [/\bsteriliz\w+ (tech|assistant)/i, "sterilization_tech"],
  [/\b(dental|orthodontic|denture|ceramic\w*) (lab|laboratory)\b.*\btech|\bdental technician\b/i, "lab_tech"],
  [/\btreatment (plan )?coordinator\b/i, "treatment_coordinator"],
  [/\b(dental )?(insurance|financial|billing) coordinator\b/i, "financial_coordinator"],
  [/\bscheduling coordinator\b/i, "scheduling_coordinator"],
  [
    /\b(dental|orthodontic|ortho|oral surgery|surgical|endodontic|periodontal|pediatric dental) (surgical )?assistant\b|\b(rda|cda|efda|rdaef)\b/i,
    "assistant",
  ],
  [/\bpractice administrator\b/i, "practice_administrator"],
  [/\b(dental )?(office|practice) manager\b/i, "office_manager"],
  [/\bregional (operations )?(manager|director)\b.*\bdent|\bdent\w*\b.*\bregional (operations )?(manager|director)\b/i, "regional_manager"],
  [/\b(orthodontist|endodontist|periodontist|prosthodontist|pedodontist|pediatric dentist|oral (and maxillofacial )?surgeon)\b/i, "specialist_dentist"],
  [/\b(associate |general |lead |staff |owner )?dentist\b|\bd\.?d\.?s\b|\bd\.?m\.?d\b/i, "associate_dentist"],
  [/\bfront (desk|office)\b|\breceptionist\b|\bpatient (care |service |services )?(coordinator|representative)\b/i, "front_desk"],
];

export function dentalRoleFromTitle(title: string | null | undefined): CanonicalRole | null {
  const t = (title ?? "").trim();
  if (!t) return null;
  for (const [re, role] of TITLE_ROLES) if (re.test(t)) return role;
  return null;
}

export interface ResumeFacts {
  /** Canonical role key read from recent work, plus the title as written. */
  role: CanonicalRole | null;
  role_title: string | null;
  license_states: string[];
  certifications: string[];
  pms_systems: string[];
  skills: string[];
  specialties: string[];
  years_dental: number | null;
  /** "City, ST" */
  home: string | null;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strings = (v: unknown): string[] =>
  list(v).filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim());

/** A field's value, unless the parser itself wasn't sure. */
function sure(field: unknown): unknown {
  if (!isObj(field) || field.confidence === "low") return null;
  return field.value ?? null;
}
const text = (field: unknown): string | null => {
  const v = sure(field);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};

const US_STATE = /^[A-Z]{2}$/;
const unique = (xs: string[]) => Array.from(new Set(xs));

/** How far back a dental job still says something about the role. */
const RECENT_JOBS = 3;

export function readResume(parse: unknown, today: string): ResumeFacts | null {
  if (!isObj(parse) || !isObj(parse.basics)) return null;
  const basics = parse.basics;
  const jobs = list(parse.work_history).filter(isObj);

  let role: CanonicalRole | null = null;
  let roleTitle: string | null = null;
  for (const j of jobs.slice(0, RECENT_JOBS)) {
    const t = text(j.title);
    const r = dentalRoleFromTitle(t);
    if (r) {
      role = r;
      roleTitle = t;
      break;
    }
  }

  const states = list(parse.licenses)
    .filter(isObj)
    .filter((l) => {
      const ends = text(l.expires_date);
      return !ends || ends.slice(0, 10).padEnd(10, "~") >= today;
    })
    .map((l) => (text(l.state) ?? "").toUpperCase())
    .filter((s) => US_STATE.test(s));

  const city = text(basics.current_location_city);
  const state = (text(basics.current_location_state) ?? "").toUpperCase();
  const years = sure(basics.years_experience_dental);

  return {
    role,
    role_title: roleTitle,
    license_states: unique(states),
    certifications: unique(
      list(parse.certifications)
        .filter(isObj)
        .map((c) => text(c.kind))
        .filter((k): k is string => k !== null)
    ),
    pms_systems: unique(jobs.flatMap((j) => strings(sure(j.pms_systems_used)))),
    skills: unique(strings(parse.skills)),
    specialties: unique(strings(parse.desired_specialty)),
    // Zero usually means "couldn't tell", so it isn't evidence of anything.
    years_dental: typeof years === "number" && years > 0 && years <= 60 ? years : null,
    home: city && US_STATE.test(state) ? `${city}, ${state}` : null,
  };
}

/**
 * Fill the profile's blanks from the resume. Returns the merged inputs with
 * the factors that now rest on the resume. Anything the person entered
 * themselves always wins.
 */
export function applyResume(
  candidate: CandidateFitInputs,
  facts: ResumeFacts
): CandidateFitInputs {
  const used: FitDimensionKey[] = [];
  const next = { ...candidate };

  if (candidate.desired_roles.length === 0 && !candidate.current_title && facts.role) {
    next.current_title = facts.role;
    used.push("role_fit");
  }
  if (candidate.license_states.length === 0 && facts.license_states.length > 0) {
    next.license_states = facts.license_states;
    used.push("license_state");
    // The engine also reads location from license states, so that factor rests
    // on the resume too.
    if (candidate.desired_locations.length === 0 && !facts.home) used.push("location");
  }
  if (candidate.desired_locations.length === 0 && facts.home) {
    next.desired_locations = [facts.home];
    used.push("location");
  }
  if (candidate.certifications.length === 0 && facts.certifications.length > 0) {
    next.certifications = facts.certifications;
    used.push("certifications");
  }
  if (candidate.pms_systems.length === 0 && facts.pms_systems.length > 0) {
    next.pms_systems = facts.pms_systems;
    used.push("pms_fluency");
  }
  if (candidate.skills.length === 0 && facts.skills.length > 0) {
    next.skills = facts.skills;
    used.push("skills");
  }
  if (candidate.desired_specialty.length === 0 && facts.specialties.length > 0) {
    next.desired_specialty = facts.specialties;
    used.push("specialty");
  }
  if (candidate.years_experience_dental === null && facts.years_dental !== null) {
    next.years_experience_dental = facts.years_dental;
    used.push("years_experience");
  }

  if (used.length === 0) return candidate;
  return {
    ...next,
    basis: candidate.basis === "assessment" ? "assessment" : "resume",
    resume_factors: used,
    resume_role_title: used.includes("role_fit") ? facts.role_title : null,
  };
}

/**
 * The applicant's choice from <ResumeNotice>. Null when the notice wasn't on
 * the form they sent, which means their resume is never scored.
 */
export function readResumeFitChoice(form: FormData): boolean | null {
  if (form.get("resume_fit_notice") !== "1") return null;
  return form.get("resume_fit_opt_out") !== "1";
}
