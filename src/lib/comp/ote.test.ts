import { test } from "node:test";
import assert from "node:assert/strict";
import {
  looksLikeProductionPercent,
  parseProductionPercent,
  variableCountsTowardOte,
} from "./ote";

test("detects production and collections percentages", () => {
  assert.equal(looksLikeProductionPercent("25% of net production"), true);
  assert.equal(looksLikeProductionPercent("30 % of collections"), true);
  assert.equal(looksLikeProductionPercent("28% adjusted production after ramp"), true);
});

test("ignores non-production variable pay", () => {
  assert.equal(looksLikeProductionPercent("1.5% of closed deal value"), false);
  assert.equal(looksLikeProductionPercent("Quarterly bonus on production goals"), false);
  assert.equal(looksLikeProductionPercent(""), false);
  assert.equal(looksLikeProductionPercent(null), false);
});

test("parses rate and basis for seeding the structured model", () => {
  assert.deepEqual(parseProductionPercent("25% of net production"), { rate: 25, basis: "adjusted_production" });
  assert.deepEqual(parseProductionPercent("33% of collections"), { rate: 33, basis: "collections" });
  assert.deepEqual(parseProductionPercent("30% production"), { rate: 30, basis: "production" });
  assert.deepEqual(parseProductionPercent("1.5% of deal value"), { rate: null, basis: null });
});

test("clinical production % never rolls into OTE; corporate commission still does", () => {
  assert.equal(variableCountsTowardOte({ isCorporate: false, variableCompStructure: "25% of net production" }), false);
  assert.equal(variableCountsTowardOte({ isCorporate: false, variableCompStructure: "Annual retention bonus" }), true);
  assert.equal(variableCountsTowardOte({ isCorporate: true, variableCompStructure: "30% of collections above $50K/mo" }), true);
});
