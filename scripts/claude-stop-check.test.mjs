import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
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

// End to end: the real hook against a throwaway repo with stub tools.
const HOOK = join(import.meta.dirname, "claude-stop-check.mjs");
/** @type {string[]} */
const roots = [];
after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * @param {string} cwd
 * @param {string[]} args
 */
function git(cwd, ...args) {
  return spawnSync("git", args, { cwd, encoding: "utf8" }).stdout;
}

function makeRepository() {
  const root = mkdtempSync(join(tmpdir(), "stop-check-"));
  roots.push(root);
  git(root, "init", "-q");
  writeFileSync(join(root, ".gitignore"), "node_modules/\ncalls.log\n");
  writeFileSync(join(root, "a.ts"), "export {};\n");
  git(root, "add", "--all");
  git(root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "i");
  const bin = join(root, "node_modules", ".bin");
  mkdirSync(bin, { recursive: true });
  for (const tool of ["astro", "eslint", "prettier"]) {
    const stub = join(bin, tool);
    writeFileSync(
      stub,
      [
        "#!/bin/sh",
        // astro finishes late, so ESLint started alongside it would log first.
        tool === "astro" ? "sleep 0.3" : "",
        `echo ${tool} >> "${join(root, "calls.log")}"`,
        `case "$STUB_FAIL" in *${tool}*)`,
        `  echo "${tool} broke"; seq 2 "\${STUB_LINES:-1}"; exit 1;;`,
        "esac",
        "",
      ].join("\n")
    );
    chmodSync(stub, 0o755);
  }
  return root;
}

/**
 * @param {string} root
 * @param {{ retry?: boolean, fail?: boolean | string, stdin?: string, session?: string, cwd?: string, lines?: number }} [options]
 *   `fail` is true for every tool, or the names of the tools that fail.
 */
function stop(
  root,
  {
    retry = false,
    fail = false,
    stdin,
    session = "s1",
    cwd = root,
    lines = 1,
  } = {}
) {
  rmSync(join(root, "calls.log"), { force: true });
  const payload = JSON.stringify({
    session_id: session,
    cwd,
    stop_hook_active: retry,
  });
  const result = spawnSync("node", [HOOK], {
    input: stdin ?? payload,
    encoding: "utf8",
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: root,
      STUB_LINES: String(lines),
      STUB_FAIL: fail === true ? "astro eslint prettier" : fail || "",
    },
  });
  /** @type {string[]} */
  let order = [];
  try {
    order = readFileSync(join(root, "calls.log"), "utf8").trim().split("\n");
  } catch {
    // No stub ran.
  }
  return {
    code: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    calls: order.length,
    order,
  };
}

test("blocks a failing tree, then gives up after the retries", () => {
  const root = makeRepository();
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
  const root = makeRepository();
  stop(root, { fail: true });
  stop(root, { fail: true, retry: true });
  assert.equal(stop(root, { fail: true }).code, 2);
  assert.equal(stop(root, { fail: true, retry: true }).code, 2);
  assert.equal(stop(root, { fail: true, retry: true }).code, 2);
});

test("skips a tree that already passed, and rechecks after an edit", () => {
  const root = makeRepository();
  assert.deepEqual([stop(root).code, stop(root).calls], [0, 0]);
  writeFileSync(join(root, "b.ts"), "export const b = 1;\n");
  const edited = stop(root);
  assert.equal(edited.code, 0);
  assert.equal(edited.calls, 3);
});

test("fails open when it can't run the checks", () => {
  const root = makeRepository();
  const garbled = stop(root, { fail: true, stdin: "not json" });
  assert.deepEqual([garbled.code, garbled.calls], [0, 0]);
  assert.match(garbled.stdout, /unreadable hook input/);
  rmSync(join(root, "node_modules"), { recursive: true });
  const missing = stop(root, { fail: true });
  assert.equal(missing.code, 0);
  assert.match(missing.stdout, /dependencies aren't installed/);
});

test("each tool blocks on its own, and ESLint runs after astro check", () => {
  /** @type {[string, string][]} */
  const cases = [
    ["astro", "astro check failed"],
    ["eslint", "ESLint failed"],
    ["prettier", "Prettier (fix with pnpm format) failed"],
  ];
  for (const [tool, header] of cases) {
    const result = stop(makeRepository(), { fail: tool });
    assert.equal(result.code, 2, tool);
    assert.equal(result.stderr.split(" failed:").length - 1, 1, tool);
    assert.ok(result.stderr.includes(header), tool);
    assert.ok(
      result.order.indexOf("astro") < result.order.indexOf("eslint"),
      "ESLint reads the types astro check generates"
    );
  }
});

test("leaves the real index alone", () => {
  const root = makeRepository();
  writeFileSync(join(root, "b.ts"), "export const b = 1;\n");
  stop(root);
  assert.equal(git(root, "diff", "--cached", "--name-only"), "");
  assert.match(git(root, "status", "--porcelain"), /^\?\? b\.ts$/m);
  const gitDirectory = join(root, ".git");
  assert.deepEqual(
    readdirSync(gitDirectory).filter(name =>
      name.startsWith("claude-stop-check-index")
    ),
    [],
    "the scratch index is removed"
  );
});

test("caps each tool's report at 80 lines", () => {
  const result = stop(makeRepository(), { fail: "eslint", lines: 100 });
  const section = result.stderr.slice(result.stderr.indexOf("ESLint failed:"));
  assert.equal(section.trimEnd().split("\n").length, 82);
  assert.match(section, /… 20 more lines\s*$/);
});

test("blocks when a tool can't be run at all", () => {
  const root = makeRepository();
  chmodSync(join(root, "node_modules", ".bin", "eslint"), 0o644);
  assert.equal(stop(root).code, 2);
});

test("shares the pass stamp across sessions, but not the retry count", () => {
  const root = makeRepository();
  assert.equal(stop(root, { session: "s1" }).code, 0);
  assert.equal(stop(root, { session: "s2" }).calls, 0);
  writeFileSync(join(root, "b.ts"), "export const b = 1;\n");
  stop(root, { fail: true, session: "s1" });
  stop(root, { fail: true, session: "s1", retry: true });
  stop(root, { fail: true, session: "s1", retry: true });
  assert.equal(stop(root, { fail: true, session: "s2", retry: true }).code, 2);
});

test("stays out of directories that aren't this project's repo", () => {
  const root = makeRepository();
  const outside = mkdtempSync(join(tmpdir(), "no-git-"));
  roots.push(outside);
  const result = stop(root, { fail: true, cwd: outside });
  assert.deepEqual([result.code, result.stderr, result.calls], [0, "", 0]);
  const nested = makeRepository();
  const foreign = stop(root, { fail: true, cwd: nested });
  assert.deepEqual([foreign.code, foreign.calls], [0, 0]);
});

test("refuses a planted .git file that points at the project", () => {
  const root = makeRepository();
  const planted = makeRepository();
  rmSync(join(planted, ".git"), { recursive: true });
  writeFileSync(join(planted, ".git"), `gitdir: ${join(root, ".git")}\n`);
  const result = stop(planted, { fail: true });
  assert.deepEqual([result.code, result.calls], [0, 0]);
});

test("checks a linked worktree of the project", () => {
  const root = makeRepository();
  const worktree = join(mkdtempSync(join(tmpdir(), "stop-wt-")), "wt");
  roots.push(worktree);
  git(root, "worktree", "add", "-q", worktree);
  cpSync(join(root, "node_modules"), join(worktree, "node_modules"), {
    recursive: true,
  });
  // A second worktree, deleted without pruning, must not break the check.
  const gone = join(mkdtempSync(join(tmpdir(), "stop-wt-")), "gone");
  roots.push(gone);
  git(root, "worktree", "add", "-q", gone);
  rmSync(gone, { recursive: true });
  const result = spawnSync("node", [HOOK], {
    input: JSON.stringify({ session_id: "w", cwd: worktree }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, STUB_FAIL: "astro" },
  });
  assert.equal(result.status, 2);
});
