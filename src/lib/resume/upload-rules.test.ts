import { test } from "node:test";
import assert from "node:assert/strict";
import {
  directUploadName,
  GUEST_PENDING_FOLDER,
  RESUME_MAX_BYTES,
  resumeProblem,
  safeResumeName,
} from "./upload-rules";

const ID = "3f2b8c1e-0d4a-4b6f-9a55-1c2d3e4f5a6b";

test("resumeProblem accepts PDF and Word up to 10 MB", () => {
  assert.equal(resumeProblem({ type: "application/pdf", size: RESUME_MAX_BYTES }), null);
  assert.match(resumeProblem({ type: "application/pdf", size: RESUME_MAX_BYTES + 1 })!, /10 MB/);
  assert.match(resumeProblem({ type: "image/png", size: 10 })!, /PDF or Word/);
});

test("safeResumeName keeps the extension and drops anything unsafe", () => {
  assert.equal(safeResumeName("My CV (final).pdf"), "My_CV__final_.pdf");
  assert.equal(safeResumeName("a/../b.pdf"), "a_.._b.pdf");
  assert.ok(safeResumeName("x".repeat(300) + ".docx").endsWith(".docx"));
  assert.equal(safeResumeName(""), "resume");
});

test("directUploadName accepts only paths we issued in that folder", () => {
  assert.equal(directUploadName(`${GUEST_PENDING_FOLDER}/${ID}-cv.pdf`, GUEST_PENDING_FOLDER), "cv.pdf");
  assert.equal(directUploadName(`user-a/${ID}-cv.pdf`, "user-a"), "cv.pdf");
  for (const bad of [
    `guest/${ID}/1-cv.pdf`, // someone else's saved resume
    `user-b/${ID}-cv.pdf`,
    `${GUEST_PENDING_FOLDER}/../${ID}-cv.pdf`,
    `${GUEST_PENDING_FOLDER}/${ID}-a/b.pdf`,
    `${GUEST_PENDING_FOLDER}/cv.pdf`,
    "",
  ]) {
    assert.equal(directUploadName(bad, GUEST_PENDING_FOLDER), null, bad);
  }
});
