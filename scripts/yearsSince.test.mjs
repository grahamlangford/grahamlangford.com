import assert from "node:assert/strict";
import { test } from "node:test";

import { yearsSince } from "../src/utils/yearsSince.ts";

test("counts a full year only from the start of the anniversary month", () => {
  assert.equal(yearsSince("2014-03", new Date(2026, 1, 28)), 11);
  assert.equal(yearsSince("2014-03", new Date(2026, 2, 1)), 12);
  assert.equal(yearsSince("2014-03", new Date(2026, 11, 17)), 12);
});

test("is zero before the first anniversary", () => {
  assert.equal(yearsSince("2014-03", new Date(2014, 2, 1)), 0);
  assert.equal(yearsSince("2014-03", new Date(2015, 1, 28)), 0);
});

test("rejects a value that is not YYYY-MM", () => {
  assert.throws(() => yearsSince("March 2014"), /Expected YYYY-MM/);
});
