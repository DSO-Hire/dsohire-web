/**
 * Privacy matrix: pretend jobs (in memory only, never stored or published)
 * pushed through every outbound renderer the product uses. Fails if any
 * surface shows something an employer chose to hide.
 *
 * Surfaces: Indeed/LinkedIn XML feed, careers iframe HTML, public JSON API,
 * and the JobPosting JSON-LD (the same builder /jobs/[id] uses).
 * Confidential / internal-only / distribution-off / inactive jobs are removed
 * earlier, in SQL (list_distribution_jobs) and by isJobIndexable; those
 * exclusions are covered in google-indexing.test.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  selectDistributableJobs,
  publicJobToJson,
  buildJobPostingJsonLd,
  type DistributionRpcRow,
  type PublicJob,
} from "./public-jobs";
import { buildIndeedFeedXml } from "./indeed-feed";
import { renderEmbedHtml } from "./embed-html";
import { textNamesParent, privateJobLeaksParentName, scopeRowsToDso } from "./privacy";

const DSO = { dso_id: "dso-n", dso_name: "Northstar Dental Partners", dso_slug: "northstar-dental-partners" };

function row(o: Partial<DistributionRpcRow> & { job_id: string }): DistributionRpcRow {
  return {
    title: "Dental Hygienist",
    slug: "dental-hygienist",
    description: "<p>Join a friendly team. Great patients, modern equipment.</p>",
    employment_type: "full_time",
    role_category: "dental_hygienist",
    scope: "location",
    posted_at: "2026-12-01T00:00:00Z",
    expires_at: null,
    compensation_min: 45,
    compensation_max: 55,
    compensation_period: "hourly",
    compensation_visible: true,
    is_public_affiliated: true,
    locations: [],
    ...DSO,
    ...o,
  };
}

const loc = (o: Record<string, unknown>) => ({
  name: "Northstar Dental Partners - Main St",
  city: "Springfield",
  state: "MO",
  address_line1: "100 Main St",
  postal_code: "65801",
  public_dso_affiliation: true,
  anonymize_name: false,
  ...o,
});

const ROWS: DistributionRpcRow[] = [
  // 1. Fully open, public-affiliated: may show the DSO name.
  row({ job_id: "open", locations: [loc({})] }),
  // 2. Practice hides its corporate parent (private affiliation).
  row({
    job_id: "private",
    is_public_affiliated: false,
    locations: [loc({ name: "Smith Family Dental", public_dso_affiliation: false, address_line1: "22 Oak Ave", postal_code: "65802" })],
  }),
  // 3. Private affiliation AND the practice hides its own name.
  row({
    job_id: "anon",
    is_public_affiliated: false,
    locations: [loc({ name: "Hidden Smile Studio", public_dso_affiliation: false, anonymize_name: true, address_line1: "742 Evergreen Ter", postal_code: "65899" })],
  }),
  // 4. Public-affiliated but pay hidden.
  row({ job_id: "nopay", compensation_visible: false, compensation_min: 987654, compensation_max: 987655, locations: [loc({})] }),
  // 5. Private affiliation, but the employer typed the parent name in the text.
  row({
    job_id: "leaky",
    is_public_affiliated: false,
    description: "<p>Smith Family Dental is proud to be part of <strong>Northstar</strong>.</p>",
    locations: [loc({ name: "Smith Family Dental", public_dso_affiliation: false })],
  }),
  // 6. Private affiliation across several practices.
  row({
    job_id: "multi",
    is_public_affiliated: false,
    locations: [
      loc({ name: "Smith Family Dental", public_dso_affiliation: false }),
      loc({ name: "Oak Ridge Dental", public_dso_affiliation: false, city: "Joplin" }),
    ],
  }),
];

/** Every outbound rendering of a set of jobs, as one string. */
function renderAll(jobs: PublicJob[], source: string): string {
  return [
    buildIndeedFeedXml(jobs, { source, buildDate: "Mon, 07 Dec 2026 00:00:00 GMT" }),
    renderEmbedHtml(jobs, { slug: DSO.dso_slug, source }),
    JSON.stringify(jobs.map((j) => publicJobToJson(j, source))),
    JSON.stringify(jobs.map((j) => buildJobPostingJsonLd(j))),
  ].join("\n");
}

const global = selectDistributableJobs(ROWS);
const byId = new Map(global.map((j) => [j.id, j]));

test("hidden-parent jobs never show the DSO name on any surface", () => {
  for (const id of ["private", "anon", "multi"]) {
    const job = byId.get(id);
    assert.ok(job, `${id} should still be distributed (masked)`);
    const out = renderAll([job], "indeed");
    assert.doesNotMatch(out, /northstar/i, `${id} leaked the parent name`);
  }
});

test("masked employer names are exactly right", () => {
  assert.equal(byId.get("open")?.employerName, "Northstar Dental Partners");
  assert.equal(byId.get("private")?.employerName, "Smith Family Dental");
  assert.equal(byId.get("anon")?.employerName, "Dental Office in Springfield");
  assert.equal(byId.get("multi")?.employerName, "Multiple locations");
});

test("a practice that hides its name never shows its name, street or zip", () => {
  const out = renderAll([byId.get("anon")!], "indeed");
  assert.doesNotMatch(out, /Hidden Smile Studio/);
  assert.doesNotMatch(out, /742 Evergreen/);
  assert.doesNotMatch(out, /65899/);
  assert.match(out, /Springfield/); // city is fine
});

test("hidden pay never appears on any surface", () => {
  const out = renderAll([byId.get("nopay")!], "indeed");
  assert.doesNotMatch(out, /987654|987,654|987655/);
  assert.doesNotMatch(out, /baseSalary/);
});

test("a hidden-parent job whose own text names the parent never leaves DSO Hire", () => {
  assert.equal(byId.has("leaky"), false);
  assert.doesNotMatch(renderAll(global, "indeed"), /proud to be part of/);
});

test("per-DSO surfaces (widget, iframe, JSON API, per-DSO feed) list only public-affiliated jobs", () => {
  const scoped = selectDistributableJobs(ROWS, DSO.dso_slug).map((j) => j.id).sort();
  assert.deepEqual(scoped, ["nopay", "open"]);
  const out = renderAll(selectDistributableJobs(ROWS, DSO.dso_slug), `careers-embed:${DSO.dso_slug}`);
  for (const hidden of ["Smith Family Dental", "Oak Ridge Dental", "Hidden Smile Studio", "Dental Office in"]) {
    assert.doesNotMatch(out, new RegExp(hidden), `${hidden} appeared under the DSO's own slug`);
  }
});

test("scopeRowsToDso keeps other DSOs out of a slug-scoped list", () => {
  const other = row({ job_id: "other", dso_slug: "someone-else", dso_name: "Someone Else Dental" });
  assert.deepEqual(scopeRowsToDso([...ROWS, other], DSO.dso_slug).map((r) => r.job_id).sort(), ["nopay", "open"]);
  assert.equal(scopeRowsToDso([...ROWS, other], undefined).length, ROWS.length + 1);
});

test("parent-name detection: full name and distinctive core, whole words only", () => {
  assert.equal(textNamesParent("Heartland Dental", "Part of the Heartland family"), true);
  assert.equal(textNamesParent("Heartland Dental", "<p>HEARTLAND&nbsp;DENTAL supported office</p>"), true);
  assert.equal(textNamesParent("Heartland Dental", "A heart for land conservation"), false);
  // Generic-only names fall back to the full name (no false positives on "smile").
  assert.equal(textNamesParent("Smile Dental Group", "We love to smile"), false);
  assert.equal(textNamesParent("Smile Dental Group", "Smile Dental Group practice"), true);
  // Public-affiliation jobs are allowed to name their DSO.
  assert.equal(
    privateJobLeaksParentName({ isPublicAffiliated: true, dsoName: "Heartland Dental", title: "Heartland Dental hygienist", description: null }),
    false,
  );
});
