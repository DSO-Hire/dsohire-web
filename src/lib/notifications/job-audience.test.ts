import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { memberCanAccessJob, type JobAccessFacts, type TeamRole } from "./job-audience";

function job(over: Partial<JobAccessFacts> = {}): JobAccessFacts {
  return {
    confidential: false,
    jobLocationIds: ["loc-tulsa"],
    assignedDsoUserIds: [],
    managerLocations: new Map([
      ["hm-tulsa", ["loc-tulsa"]],
      ["hm-okc", ["loc-okc"]],
    ]),
    ...over,
  };
}

const can = (dsoUserId: string, role: TeamRole, facts: JobAccessFacts) =>
  memberCanAccessJob({ dsoUserId, role }, facts);

describe("memberCanAccessJob (mirrors user_can_access_job)", () => {
  it("owner, admin and recruiter see an ordinary job", () => {
    assert.equal(can("o", "owner", job()), true);
    assert.equal(can("a", "admin", job()), true);
    assert.equal(can("r", "recruiter", job()), true);
  });

  it("a hiring manager sees only jobs at their own offices", () => {
    assert.equal(can("hm-tulsa", "hiring_manager", job()), true);
    assert.equal(can("hm-okc", "hiring_manager", job()), false);
    assert.equal(can("hm-none", "hiring_manager", job()), false);
  });

  it("a hiring manager sees a multi-office job if any office is theirs", () => {
    assert.equal(can("hm-okc", "hiring_manager", job({ jobLocationIds: ["loc-tulsa", "loc-okc"] })), true);
  });

  it("a job with no offices is hidden from hiring managers", () => {
    assert.equal(can("hm-tulsa", "hiring_manager", job({ jobLocationIds: [] })), false);
    assert.equal(can("r", "recruiter", job({ jobLocationIds: [] })), true);
  });

  it("confidential: only owners, admins and assigned teammates", () => {
    const c = job({ confidential: true, assignedDsoUserIds: ["r-assigned", "hm-tulsa"] });
    assert.equal(can("o", "owner", c), true);
    assert.equal(can("a", "admin", c), true);
    assert.equal(can("r", "recruiter", c), false);
    assert.equal(can("r-assigned", "recruiter", c), true);
    assert.equal(can("hm-tulsa", "hiring_manager", c), true);
  });

  it("confidential: an assigned hiring manager still needs a matching office", () => {
    const c = job({ confidential: true, assignedDsoUserIds: ["hm-okc"] });
    assert.equal(can("hm-okc", "hiring_manager", c), false);
  });
});
