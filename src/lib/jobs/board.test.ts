import { test } from "node:test";
import assert from "node:assert/strict";
import {
  annualPayForSort,
  boardEmployer,
  boardPay,
  postedLabel,
  summarize,
  weekLabel,
} from "./board-view";
import { clearedFilters, hasActiveFilters, jobsHref, type BoardFilters } from "./board-filters";
import { effectiveAnnualMax } from "./saved-search-filters";

const comp = (
  min: number | null,
  max: number | null,
  period = "hourly",
  type = "range",
  visible = true,
) => ({
  compensation_min: min,
  compensation_max: max,
  compensation_period: period,
  compensation_type: type,
  compensation_visible: visible,
});

test("boardPay words each kind of pay honestly", () => {
  assert.deepEqual(boardPay(comp(19, 28)), { prefix: "", figure: "$19–$28", unit: "an hour" });
  assert.deepEqual(boardPay(comp(180000, null, "annual")), {
    prefix: "From",
    figure: "$180K",
    unit: "a year",
  });
  assert.deepEqual(boardPay(comp(null, 25, "hourly", "up_to")), {
    prefix: "Up to",
    figure: "$25",
    unit: "an hour",
  });
  assert.equal(boardPay(comp(22.5, 22.5))?.figure, "$22.50");
  assert.equal(boardPay(comp(187500, 200000, "annual"))?.figure, "$187.5K–$200K");
  assert.equal(boardPay(comp(19, 28, "hourly", "range", false)), null);
  assert.equal(boardPay(comp(19, 28, "hourly", "doe")), null);
  assert.equal(boardPay(comp(null, null)), null);
});

test("pay sort compares hourly and salaried roles on a yearly basis", () => {
  assert.ok(
    annualPayForSort(comp(60, 70)) > annualPayForSort(comp(90000, 100000, "annual")),
  );
  assert.equal(annualPayForSort(comp(19, 28, "hourly", "range", false)), -1);
});

test("a pay floor counts as published pay in the min-pay filter", () => {
  assert.equal(effectiveAnnualMax(comp(180000, null, "annual")), 180000);
  assert.equal(effectiveAnnualMax(comp(19, 28)), 28 * 2080);
  assert.equal(effectiveAnnualMax(comp(null, null)), null);
});

test("employer name never reveals a private parent or a hidden practice", () => {
  const loc = { name: "Elm Dental", city: "Austin", isPublic: true, anonymize: false };
  const hidden = { ...loc, isPublic: false };
  assert.deepEqual(boardEmployer("Parent Group", [loc]), {
    name: "Parent Group",
    isGroup: true,
  });
  assert.equal(boardEmployer("Parent Group", [hidden]).name, "Elm Dental");
  assert.equal(
    boardEmployer("Parent Group", [{ ...hidden, anonymize: true }]).name,
    "Dental Office in Austin",
  );
  assert.equal(boardEmployer("Parent Group", [loc, hidden]).name, "Multiple locations");
});

test("week, posted and summary labels", () => {
  assert.equal(weekLabel(["fri", "mon", "tue", "wed", "thu"]), "Monday to Friday");
  assert.equal(weekLabel(["mon", "wed", "fri"]), "Mon, Wed, Fri");
  assert.equal(weekLabel([]), "");
  const now = new Date("2026-12-17T18:00:00Z");
  assert.equal(postedLabel("2026-12-17T15:48:00Z", now), "2h ago");
  assert.equal(postedLabel("2026-12-04T15:41:00Z", now), "13 days ago");
  assert.equal(summarize("Aaaa bbbb cccc dddd", 12), "Aaaa bbbb…");
});

const base: BoardFilters = {
  q: "",
  states: [],
  employment: "",
  category: "",
  posted: "",
  comp: "",
  near: "",
  within: "25",
  surface: "practice",
  fn: "",
  sort: "newest",
  view: "list",
};

test("jobsHref carries only what is set", () => {
  assert.equal(jobsHref(base), "/jobs");
  assert.equal(
    jobsHref({ ...base, states: ["TX", "OK"], comp: "50k" }),
    "/jobs?state=TX&state=OK&comp=50k",
  );
  assert.equal(jobsHref({ ...base, near: "Austin, TX" }), "/jobs?near=Austin%2C+TX&within=25");
  assert.equal(jobsHref({ ...base, fn: "finance", view: "map" }), "/jobs?view=map");
  assert.equal(
    jobsHref({ ...base, surface: "corporate", fn: "finance", view: "map" }),
    "/jobs?surface=corporate&function=finance",
  );
  assert.equal(hasActiveFilters({ ...base, sort: "pay" }), false);
  assert.equal(
    jobsHref(clearedFilters({ ...base, q: "x", near: "Austin, TX", sort: "pay" })),
    "/jobs?sort=pay",
  );
});
