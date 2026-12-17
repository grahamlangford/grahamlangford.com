import assert from "node:assert/strict";
import { test } from "node:test";

import { yearsSince } from "./yearsSince.ts";

void test("counts a full year only from the start of the anniversary month", () => {
  assert.equal(yearsSince("2014-03", new Date(2026, 1, 28)), 11);
  assert.equal(yearsSince("2014-03", new Date(2026, 2, 1)), 12);
  assert.equal(yearsSince("2014-03", new Date(2026, 11, 17)), 12);
});

void test("is zero before the first anniversary", () => {
  assert.equal(yearsSince("2014-03", new Date(2014, 2, 1)), 0);
  assert.equal(yearsSince("2014-03", new Date(2015, 1, 28)), 0);
});

void test("accepts every month from 01 to 12", () => {
  for (let month = 1; month <= 12; month++) {
    const since = `2014-${String(month).padStart(2, "0")}`;
    assert.equal(yearsSince(since, new Date(2026, 11, 31)), 12);
  }
});

void test("rejects a value that is not YYYY-MM", () => {
  assert.throws(() => yearsSince("March 2014"), /Expected YYYY-MM/);
  assert.throws(() => yearsSince("2014-03-15"), /Expected YYYY-MM/);
  assert.throws(() => yearsSince("2014-13"), /Expected YYYY-MM/);
  assert.throws(() => yearsSince("2014-00"), /Expected YYYY-MM/);
});
