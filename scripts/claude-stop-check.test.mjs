import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  MAX_BLOCKS,
  decide,
  parseInput,
  truncate,
} from "./claude-stop-check.mjs";

test("passes clean runs, blocks failures, then gives up", () => {
  assert.equal(decide({ failed: false, blocks: 0 }), "pass");
  assert.equal(decide({ failed: false, blocks: MAX_BLOCKS }), "pass");
  assert.equal(decide({ failed: true, blocks: 0 }), "block");
  assert.equal(decide({ failed: true, blocks: MAX_BLOCKS - 1 }), "block");
  assert.equal(decide({ failed: true, blocks: MAX_BLOCKS }), "give-up");
  assert.equal(MAX_BLOCKS, 3, "CLAUDE.md documents 3 retries");
});

test("truncates long reports, strips colour, says how much was cut", () => {
  const long = Array.from({ length: 100 }, (_, i) => `line ${String(i)}`);
  const report = truncate(long.join("\n")).split("\n");
  assert.equal(report.length, 81);
  assert.equal(report.at(-1), "… 20 more lines");
  assert.equal(truncate("a\nb\n"), "a\nb");
  assert.equal(truncate(long.slice(0, 80).join("\n")).split("\n").length, 80);
  assert.equal(
    truncate(long.slice(0, 81).join("\n")).split("\n").at(-1),
    "… 1 more lines"
  );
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
  assert.equal(parseInput({ session_id: 3 }).session, "unknown");
  assert.deepEqual(parseInput({ stop_hook_active: "yes", cwd: 3 }), {
    session: "unknown",
    cwd: ".",
    retry: false,
  });
});

// End to end: the real script against a throwaway repo whose astro, ESLint
// and Prettier are stubs that log each call and fail while STUB_FAIL is set.
const HOOK = join(import.meta.dirname, "claude-stop-check.mjs");

function makeRepo() {
  const root = mkdtempSync(join(tmpdir(), "stop-check-"));
  const git = (/** @type {string[]} */ ...args) =>
    spawnSync("git", args, { cwd: root, encoding: "utf8" });
  git("init", "-q");
  writeFileSync(join(root, ".gitignore"), "node_modules/\ncalls.log\n");
  writeFileSync(join(root, "a.ts"), "export {};\n");
  git("add", "--all");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
  const bin = join(root, "node_modules", ".bin");
  mkdirSync(bin, { recursive: true });
  for (const tool of ["astro", "eslint", "prettier"]) {
    const stub = join(bin, tool);
    writeFileSync(
      stub,
      `#!/bin/sh\necho ${tool} >> "${join(root, "calls.log")}"\n[ -n "$STUB_FAIL" ] && { echo "${tool} broke"; exit 1; }\nexit 0\n`
    );
    chmodSync(stub, 0o755);
  }
  return root;
}

/**
 * @param {string} root
 * @param {{ retry?: boolean, fail?: boolean, stdin?: string }} [options]
 */
function stop(root, { retry = false, fail = false, stdin } = {}) {
  rmSync(join(root, "calls.log"), { force: true });
  const payload = JSON.stringify({
    session_id: "s1",
    cwd: root,
    stop_hook_active: retry,
  });
  const result = spawnSync("node", [HOOK], {
    input: stdin ?? payload,
    encoding: "utf8",
    env: { ...process.env, STUB_FAIL: fail ? "1" : "" },
  });
  let calls = 0;
  try {
    calls = readFileSync(join(root, "calls.log"), "utf8")
      .trim()
      .split("\n").length;
  } catch {
    // No stub ran.
  }
  return {
    code: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    calls,
  };
}

test("blocks a failing tree, then gives up after the retries", () => {
  const root = makeRepo();
  const first = stop(root, { fail: true });
  assert.equal(first.code, 2);
  assert.match(first.stderr, /astro check failed:\nastro broke/);
  for (let retry = 1; retry < MAX_BLOCKS; retry++) {
    assert.equal(stop(root, { fail: true, retry: true }).code, 2);
  }
  const last = stop(root, { fail: true, retry: true });
  assert.equal(last.code, 0);
  assert.match(last.stdout, /still failing after 3 retries/);
  assert.equal(stop(root, { fail: true }).code, 2, "a new turn blocks again");
});

test("a new turn restarts the retry count", () => {
  const root = makeRepo();
  stop(root, { fail: true });
  stop(root, { fail: true, retry: true });
  assert.equal(stop(root, { fail: true }).code, 2);
  assert.equal(stop(root, { fail: true, retry: true }).code, 2);
  assert.equal(stop(root, { fail: true, retry: true }).code, 2);
});

test("skips a tree that already passed, and rechecks after an edit", () => {
  const root = makeRepo();
  assert.deepEqual([stop(root).code, stop(root).calls], [0, 0]);
  writeFileSync(join(root, "b.ts"), "export const b = 1;\n");
  const edited = stop(root);
  assert.equal(edited.code, 0);
  assert.equal(edited.calls, 3);
});

test("fails open when it can't run the checks", () => {
  const root = makeRepo();
  const garbled = stop(root, { fail: true, stdin: "not json" });
  assert.deepEqual([garbled.code, garbled.calls], [0, 0]);
  assert.match(garbled.stdout, /unreadable hook input/);
  rmSync(join(root, "node_modules"), { recursive: true });
  const missing = stop(root, { fail: true });
  assert.equal(missing.code, 0);
  assert.match(missing.stdout, /dependencies aren't installed/);
});
