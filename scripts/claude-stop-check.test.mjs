import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_BLOCKS,
  decide,
  lintableFiles,
  parseInput,
  truncate,
} from "./claude-stop-check.mjs";

test("lints only source files that still exist, once each", () => {
  const output = [
    "src/a.ts",
    "src/b.astro",
    "scripts/c.mjs",
    "src/d.tsx",
    "src/content/posts/post.md",
    "src/styles/global.css",
    "src/deleted.ts",
    "src/a.ts",
    "",
  ].join("\n");
  const exists = (/** @type {string} */ path) => path !== "src/deleted.ts";
  assert.deepEqual(lintableFiles(output, exists), [
    "scripts/c.mjs",
    "src/a.ts",
    "src/b.astro",
    "src/d.tsx",
  ]);
});

test("passes clean runs, blocks failures, then gives up", () => {
  assert.equal(decide({ failed: false, blocks: 0 }), "pass");
  assert.equal(decide({ failed: false, blocks: MAX_BLOCKS }), "pass");
  assert.equal(decide({ failed: true, blocks: 0 }), "block");
  assert.equal(decide({ failed: true, blocks: MAX_BLOCKS - 1 }), "block");
  assert.equal(decide({ failed: true, blocks: MAX_BLOCKS }), "give-up");
});

test("truncates long reports and says how much was cut", () => {
  const long = Array.from({ length: 100 }, (_, i) => `line ${String(i)}`);
  const report = truncate(long.join("\n")).split("\n");
  assert.equal(report.length, 81);
  assert.equal(report.at(-1), "… 20 more lines");
  assert.equal(truncate("a\nb\n"), "a\nb");
  const esc = String.fromCharCode(27);
  assert.equal(truncate(`${esc}[91merror${esc}[0m here`), "error here");
});

test("reads the Stop payload defensively", () => {
  assert.deepEqual(
    parseInput({
      session_id: "ab-1/../x",
      cwd: "/repo",
      stop_hook_active: true,
    }),
    { session: "ab-1x", cwd: "/repo", retry: true }
  );
  assert.deepEqual(parseInput(null), {
    session: "unknown",
    cwd: ".",
    retry: false,
  });
  assert.deepEqual(parseInput({ stop_hook_active: "yes", cwd: 3 }), {
    session: "unknown",
    cwd: ".",
    retry: false,
  });
});
