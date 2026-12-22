import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// OmniCaliber reads omnicaliber/project.json's path pattern with Rust's regex syntax; this is the
// same pattern in JavaScript's, so a path it misses goes unchecked by references-exist.
/** @type {unknown} */
const parsed = JSON.parse(readFileSync("omnicaliber/project.json", "utf8"));
const project =
  /** @type {{ reference_types: { name: string, references: string }[] }} */ (
    parsed
  );
const types = project.reference_types;
const repoPath = types.find(type => type.name === "repo-path");
assert.ok(repoPath);
const pattern = new RegExp(repoPath.references.replace("(?P<", "(?<"), "u");

test("the repo-path pattern matches every tracked file", () => {
  const files = execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  assert.deepEqual(
    files.filter(file => !pattern.test(`\`${file}\``)),
    []
  );
});

test("the repo-path pattern matches every tracked top-level directory", () => {
  const dirs = execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter(file => file.includes("/"))
    .map(file => `${file.slice(0, file.indexOf("/"))}/`);
  assert.deepEqual(
    [...new Set(dirs)].filter(dir => !pattern.test(`\`${dir}\``)),
    []
  );
});

test("the repo-path pattern skips code that isn't a repo path", () => {
  for (const code of [
    "omnicaliber/sync",
    "my-post.md",
    "*.test.ts",
    "dist/_headers",
    "src",
  ]) {
    assert.equal(pattern.test(`\`${code}\``), false, code);
  }
});
