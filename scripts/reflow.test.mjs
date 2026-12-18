import assert from "node:assert/strict";
import { test } from "node:test";
import { formatReflow } from "./reflow.mjs";

test("reports sideways scrolling with its width", () => {
  assert.deepEqual(formatReflow("/a/", { overflow: 42, clipped: [] }), [
    "/a/: scrolls sideways by 42px (WCAG 1.4.10)",
  ]);
});

test("reports each element that clips text", () => {
  assert.deepEqual(
    formatReflow("/a/", { overflow: 0, clipped: ["div.one", "p#two"] }),
    ["/a/: clips text in div.one", "/a/: clips text in p#two"]
  );
});

test("reports nothing when the page fits", () => {
  assert.deepEqual(formatReflow("/a/", { overflow: 0, clipped: [] }), []);
});

test("reports both when a page scrolls sideways and clips text", () => {
  assert.deepEqual(
    formatReflow("/a/", { overflow: 42, clipped: ["div.one"] }),
    [
      "/a/: scrolls sideways by 42px (WCAG 1.4.10)",
      "/a/: clips text in div.one",
    ]
  );
});

test("reports even 1px of sideways scrolling", () => {
  assert.deepEqual(formatReflow("/a/", { overflow: 1, clipped: [] }), [
    "/a/: scrolls sideways by 1px (WCAG 1.4.10)",
  ]);
});
