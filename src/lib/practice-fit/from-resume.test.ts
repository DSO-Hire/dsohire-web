/**
 * Resume scoring: a resume may support a match, never sink one.
 * Written as people, because that's who the rules protect.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { computePracticeFit } from "./compute";
import { fitSortValue, isRated, passesFitFloor } from "./buckets";
import { applyResume, dentalRoleFromTitle, readResume, readResumeFitChoice } from "./from-resume";
import type { CandidateFitInputs, FitInputs, FitResult, JobFitInputs } from "./types";

const TODAY = "2026-12-17";
const f = (value: unknown, confidence = "high") => ({ value, confidence });

const blank: CandidateFitInputs = {
  basis: "profile", resume_factors: [], resume_role_title: null, applied: true,
  desired_roles: [], current_title: null, desired_specialty: [], license_states: [], desired_locations: [],
  desired_location_points: [], pms_systems: [], certifications: [], skills: [], schedule_preferences: {},
  min_salary: null, salary_unit: null, temp_or_perm: null, dso_size_preference: null,
  years_experience_dental: null, work_pace: null, autonomy_pref: null, mentorship_pref: null,
  patient_facing_energy: null, practice_feel: null, ce_growth_importance: null, work_life_priority: null,
  comp_priority: null, comp_priorities: [], benefit_priorities: [], patient_population_pref: [],
  seniority_level: null, org_scale_experience: null, domain_background: null, domain_years: null,
  mgmt_span: null, pl_scope: null, work_mode_pref: null, travel_tolerance: null,
};
const job = (o: Partial<JobFitInputs> = {}): JobFitInputs => ({
  role_category: "dental_assistant", corporate_function: null, employment_type: "full_time",
  compensation_type: "range", compensation_min: 19, compensation_max: 28, compensation_period: "hourly",
  locations: [{ state: "TX", city: "Georgetown", latitude: 30.63, longitude: -97.68 }],
  skills: ["Four-handed dentistry", "Sterilization", "Digital x-rays"], pms_required: ["Open Dental"],
  certs_required: ["radiology", "cpr_bls"], specialty: [], min_years_experience: 1, benefits: [],
  schedule_days: [], schedule_evenings: false, schedule_weekends: false, seniority_target: null,
  org_scale_need: null, domain_preference: null, leadership_required: null, work_mode: null, travel_required: null, ...o,
});
const dso: FitInputs["dso"] = {
  location_count: 9, practice_pace: null, autonomy_level: null, mentorship_offered: null, practice_feel: null,
  ce_support: null, work_life_balance: null, patient_populations: [],
};
const resume = (o: Record<string, unknown> = {}, basics: Record<string, unknown> = {}) => ({
  basics: { years_experience_dental: f(null), current_location_city: f(null), current_location_state: f(null), ...basics },
  work_history: [], licenses: [], certifications: [], skills: [], desired_specialty: [], ...o,
});
const work = (title: string, pms: string[] = []) => ({ title: f(title), pms_systems_used: f(pms) });

function score(parse: unknown, jobOver: Partial<JobFitInputs> = {}, cand: Partial<CandidateFitInputs> = {}) {
  const facts = readResume(parse, TODAY);
  assert.ok(facts);
  const merged = applyResume({ ...blank, ...cand }, facts);
  if (merged.resume_factors.includes("location") && facts.home === "Round Rock, TX") {
    merged.desired_location_points = [{ lat: 30.51, lng: -97.68 }];
  }
  if (merged.resume_factors.includes("location") && facts.home === "Phoenix, AZ") {
    merged.desired_location_points = [{ lat: 33.45, lng: -112.07 }];
  }
  return computePracticeFit({ candidate: merged, job: job(jobOver), dso }) as FitResult;
}

const solid = resume(
  {
    work_history: [work("Registered Dental Assistant", ["Open Dental"])],
    certifications: [{ kind: f("radiology") }, { kind: f("cpr_bls") }],
    skills: ["Four-handed dentistry", "Sterilization", "Digital x-rays"],
  },
  { years_experience_dental: f(4), current_location_city: f("Round Rock"), current_location_state: f("TX") }
);

test("an experienced local assistant gets a real score, capped below Excellent", () => {
  const r = score(solid);
  assert.equal(r.basis, "resume");
  assert.ok(isRated(r));
  assert.equal(r.bucket, "strong");
  assert.ok(r.score <= 74);
  assert.equal(r.dimensions.role_fit.source, "resume");
});

test("a one-line resume is not scored", () => {
  const r = score(resume({ work_history: [work("Dental Assistant")] }));
  assert.equal(isRated(r), false);
});

test("an empty or unreadable resume is not scored", () => {
  assert.equal(isRated(score(resume())), false);
  assert.equal(readResume(null, TODAY), null);
  assert.equal(readResume({ error_kind: "empty_text" }, TODAY), null);
});

test("what the resume leaves out is a question, never a deduction", () => {
  const full = score(solid);
  const otherSoftware = score({ ...solid, work_history: [work("Registered Dental Assistant", ["Dentrix"])] });
  assert.equal(otherSoftware.dimensions.pms_fluency.scored, false);
  assert.equal(otherSoftware.dimensions.pms_fluency.not_on_resume, true);
  assert.ok(isRated(otherSoftware));
  assert.equal(otherSoftware.bucket, full.bucket);
});

test("living far away isn't held against someone who chose to apply", () => {
  const r = score({ ...solid, basics: { ...solid.basics, current_location_city: f("Phoenix"), current_location_state: f("AZ") } });
  assert.equal(r.dimensions.location.scored, false);
  assert.ok(isRated(r));
});

test("a career changer is not scored, and not dropped", () => {
  const r = score(
    resume({ work_history: [work("Restaurant General Manager"), work("Assistant Manager")], skills: ["Scheduling"] }),
    { role_category: "office_manager", certs_required: [], pms_required: [] }
  );
  assert.ok(r, "they stay visible");
  assert.equal(isRated(r), false);
  assert.ok(passesFitFloor(r, 75));
});

test("applying to a different dental role is not scored either", () => {
  const r = score(resume({ work_history: [work("Front Desk Receptionist")] }, { years_experience_dental: f(6) }), {
    role_category: "dentist",
  });
  assert.ok(r);
  assert.equal(isRated(r), false);
});

test("a hygienist whose resume lists no Texas license is capped, with the reason", () => {
  const hyg = resume(
    {
      work_history: [work("Dental Hygienist", ["Open Dental"])],
      certifications: [{ kind: f("radiology") }, { kind: f("cpr_bls") }],
      skills: ["Four-handed dentistry", "Sterilization", "Digital x-rays"],
    },
    { years_experience_dental: f(8), current_location_city: f("Round Rock"), current_location_state: f("TX") }
  );
  const none = score(hyg, { role_category: "dental_hygienist" });
  assert.equal(none.dimensions.license_state.not_on_resume, true);
  assert.ok(none.score <= 59);
  const other = score({ ...hyg, licenses: [{ state: f("AZ"), expires_date: f(null) }] }, { role_category: "dental_hygienist" });
  assert.equal(other.dimensions.license_state.not_on_resume, true);
  const yes = score({ ...hyg, licenses: [{ state: f("TX"), expires_date: f("2028-01") }] }, { role_category: "dental_hygienist" });
  assert.equal(yes.dimensions.license_state.raw, 100);
  assert.match(yes.dimensions.license_state.detail_employer, /haven't verified/);
  assert.ok(yes.score > none.score);
});

test("expired licenses and shaky reads aren't used", () => {
  const r = readResume(
    resume({
      licenses: [{ state: f("TX"), expires_date: f("2020-05") }, { state: f("OK", "low"), expires_date: f(null) }],
      work_history: [{ title: f("Dental Assistant", "low"), pms_systems_used: f(["Dentrix"], "low") }],
    }),
    TODAY
  );
  assert.deepEqual(r?.license_states, []);
  assert.deepEqual(r?.pms_systems, []);
  assert.equal(r?.role, null);
});

test("their own profile always beats the resume", () => {
  const facts = readResume(solid, TODAY)!;
  const merged = applyResume({ ...blank, desired_roles: ["hygienist"], skills: ["Perio charting"] }, facts);
  assert.deepEqual(merged.skills, ["Perio charting"]);
  assert.equal(merged.current_title, null);
});

test("nobody gets a low score without the assessment", () => {
  const weak: Partial<CandidateFitInputs> = {
    desired_roles: ["assistant"], desired_locations: ["Boston, MA"], desired_location_points: [{ lat: 42.36, lng: -71.06 }],
    pms_systems: ["Dentrix"], skills: ["Bookkeeping"], certifications: ["hipaa"], years_experience_dental: 0,
  };
  const run = (basis: CandidateFitInputs["basis"]) =>
    computePracticeFit({ candidate: { ...blank, ...weak, basis }, job: job(), dso }) as FitResult;
  const profile = run("profile");
  assert.ok(["low", "light"].includes(profile.bucket));
  assert.equal(isRated(profile), false);
  assert.equal(isRated(run("assessment")), true, "with the assessment, the score stands");
});

test("no score sorts between good and poor, and filters never hide it", () => {
  const unscored = score(resume());
  const strong = score(solid);
  assert.ok(fitSortValue(strong) > fitSortValue(unscored));
  assert.ok(fitSortValue(unscored) > fitSortValue({ ...strong, basis: "assessment", score: 20, bucket: "low" }));
  assert.ok(passesFitFloor(unscored, 60));
  assert.equal(passesFitFloor(null, 60), false);
});

test("titles are read strictly", () => {
  const cases: Array<[string, string | null]> = [
    ["Registered Dental Assistant", "assistant"], ["Orthodontic Assistant II", "assistant"], ["RDA", "assistant"],
    ["Assistant Manager", null], ["Administrative Assistant", null], ["Medical Assistant", null],
    ["Customer Service Representative", null], ["Store Manager", null], ["Dental Office Manager", "office_manager"],
    ["Dental Hygienist, RDH", "hygienist"], ["Associate Dentist", "associate_dentist"], ["Endodontist", "specialist_dentist"],
    ["Front Desk Coordinator", "front_desk"], ["Treatment Coordinator", "treatment_coordinator"], ["", null],
  ];
  for (const [title, want] of cases) assert.equal(dentalRoleFromTitle(title), want, title);
});

test("only scored when they saw the notice and didn't opt out", () => {
  const form = (o: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(o)) fd.set(k, v);
    return fd;
  };
  assert.equal(readResumeFitChoice(form({ resume_fit_notice: "1" })), true);
  assert.equal(readResumeFitChoice(form({ resume_fit_notice: "1", resume_fit_opt_out: "1" })), false);
  assert.equal(readResumeFitChoice(form({})), null);
});
