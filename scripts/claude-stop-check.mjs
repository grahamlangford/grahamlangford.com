// Claude Code Stop hook: type-check the project and lint the files this
// branch changed before an agent's turn ends, so errors surface here
// instead of a CI run later. Wired up in .claude/settings.json.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LINTABLE = /\.(?:[cm]?js|tsx?|astro)$/;
// Retries allowed in one turn: a check the agent can't fix shouldn't trap
// it in a loop.
export const MAX_BLOCKS = 3;
const MAX_REPORT_LINES = 80;
// astro check colours its output whatever NO_COLOR says.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

/**
 * Lintable paths from `git diff --name-only` and `git ls-files` output.
 * @param {string} gitOutput
 * @param {(path: string) => boolean} exists
 */
export function lintableFiles(gitOutput, exists) {
  const paths = gitOutput
    .split("\n")
    .map(line => line.trim())
    .filter(line => LINTABLE.test(line) && exists(line));
  return [...new Set(paths)].sort();
}

/**
 * @param {{ failed: boolean, blocks: number }} state
 * @returns {"pass" | "block" | "give-up"}
 */
export function decide({ failed, blocks }) {
  if (!failed) return "pass";
  return blocks < MAX_BLOCKS ? "block" : "give-up";
}

/** @param {string} text */
export function truncate(text) {
  const lines = text.replace(ANSI, "").trimEnd().split("\n");
  if (lines.length <= MAX_REPORT_LINES) return lines.join("\n");
  const rest = lines.length - MAX_REPORT_LINES;
  return [...lines.slice(0, MAX_REPORT_LINES), `… ${rest} more lines`].join(
    "\n"
  );
}

/**
 * @param {string} command
 * @param {string[]} args
 * @param {string} cwd
 */
function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  return {
    ok: result.status === 0,
    output: `${result.stdout}${result.stderr}`,
  };
}

/**
 * @param {string} message
 * @returns {never}
 */
function allowWithNote(message) {
  console.log(JSON.stringify({ systemMessage: message }));
  process.exit(0);
}

/** @param {string} root */
function changedFiles(root) {
  const base = run("git", ["merge-base", "origin/main", "HEAD"], root);
  const since = base.ok ? base.output.trim() : "HEAD";
  const diff = run("git", ["diff", "--name-only", since], root);
  const untracked = run(
    "git",
    ["ls-files", "--others", "--exclude-standard"],
    root
  );
  return lintableFiles(`${diff.output}\n${untracked.output}`, path =>
    existsSync(join(root, path))
  );
}

/**
 * @param {string} bin
 * @param {string} root
 * @param {string[]} files
 */
function check(bin, root, files) {
  const types = run(join(bin, "astro"), ["check"], root);
  const lint = run(join(bin, "eslint"), ["--", ...files], root);
  const report = [
    types.ok ? "" : `astro check failed:\n${truncate(types.output)}`,
    lint.ok ? "" : `ESLint failed:\n${truncate(lint.output)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { failed: !types.ok || !lint.ok, report };
}

/**
 * The fields this hook reads from Claude Code's Stop payload.
 * @param {unknown} raw
 */
export function parseInput(raw) {
  const fields =
    typeof raw === "object" && raw !== null
      ? /** @type {Record<string, unknown>} */ (raw)
      : {};
  const { session_id: id, cwd, stop_hook_active: retry } = fields;
  return {
    session: typeof id === "string" ? id.replace(/[^\w-]/g, "") : "unknown",
    cwd: typeof cwd === "string" ? cwd : ".",
    retry: retry === true,
  };
}

function main() {
  /** @type {unknown} */
  let raw = {};
  try {
    raw = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    // Fail open: a payload this hook can't read shouldn't block the agent.
  }
  const input = parseInput(raw);

  const top = run("git", ["rev-parse", "--show-toplevel"], input.cwd);
  if (!top.ok) process.exit(0);
  const root = top.output.trim();

  const bin = join(root, "node_modules", ".bin");
  if (!existsSync(join(bin, "eslint")) || !existsSync(join(bin, "astro"))) {
    allowWithNote(
      "Stop check skipped: dependencies aren't installed (run pnpm install)."
    );
  }

  const files = changedFiles(root);
  if (files.length === 0) process.exit(0);
  const { failed, report } = check(bin, root, files);

  // stop_hook_active marks a retry after this hook blocked, so the count
  // starts over on each new turn.
  const counter = join(tmpdir(), `claude-stop-check-${input.session}`);
  const blocks =
    input.retry && existsSync(counter)
      ? Number(readFileSync(counter, "utf8")) || 0
      : 0;

  const decision = decide({ failed, blocks });
  if (decision === "pass") {
    rmSync(counter, { force: true });
    process.exit(0);
  }
  if (decision === "give-up") {
    rmSync(counter, { force: true });
    allowWithNote(
      `Stop check still failing after ${String(MAX_BLOCKS)} retries; ending the turn anyway. Run pnpm lint and pnpm build to see the errors.`
    );
  }
  writeFileSync(counter, String(blocks + 1));
  console.error(`Fix these before ending the turn.\n\n${report}`);
  process.exit(2);
}

if (import.meta.main) main();
