/**
 * What an employer sees of a candidate: one rule for the employer page and
 * the candidate's own preview. Written as people, because that's who it protects.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { employerViewOf, type EmployerViewInput } from "./anonymity";

const maria: EmployerViewInput = {
  full_name: "Maria Lopez",
  headline: "Front desk lead at Riverfront Family Dental",
  summary: "Four years running the front desk at Riverfront.",
  avatar_url: "https://example.com/maria.jpg",
  linkedin_url: "https://linkedin.com/in/maria",
  resume_url: "resumes/maria.pdf",
  anonymous_mode: false,
  contact_info_visibility: "after_apply",
  resume_visibility: "after_apply",
  current_title: "Front Desk Lead",
  current_location_city: "Tulsa",
};

test("before applying, contact links and resume follow her settings (default: hidden)", () => {
  const v = employerViewOf(maria, false);
  assert.equal(v.full_name, "Maria Lopez");
  assert.equal(v.linkedin_url, null);
  assert.equal(v.resume_url, null);
  assert.equal(v.headline, maria.headline);
});

test("contact set to always and resume to verified DSOs: both show before applying", () => {
  const v = employerViewOf({ ...maria, contact_info_visibility: "always", resume_visibility: "verified_dso_only" }, false);
  assert.equal(v.linkedin_url, maria.linkedin_url);
  assert.equal(v.resume_url, maria.resume_url);
});

test("anonymous: no name, photo, headline, summary or links, whatever else is set", () => {
  const v = employerViewOf({ ...maria, anonymous_mode: true, contact_info_visibility: "always", resume_visibility: "public" }, false);
  assert.equal(v.masked, true);
  assert.equal(v.full_name, "Front Desk Lead in Tulsa");
  assert.equal(v.headline, null);
  assert.equal(v.summary, null);
  assert.equal(v.avatar_url, null);
  assert.equal(v.linkedin_url, null);
  assert.equal(v.resume_url, null);
});

test("after she applies to that employer, everything shows, even in anonymous mode", () => {
  const v = employerViewOf({ ...maria, anonymous_mode: true }, true);
  assert.equal(v.masked, false);
  assert.equal(v.full_name, "Maria Lopez");
  assert.equal(v.linkedin_url, maria.linkedin_url);
});
