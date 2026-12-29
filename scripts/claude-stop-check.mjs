// Claude Code Stop hook (.claude/settings.json): runs CI's astro check,
// ESLint and Prettier before a turn ends, so errors surface before CI does.
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";

// Retries allowed in one turn: a check the agent can't fix shouldn't trap
// it in a loop.
// omnicaliber-sync-begin: /CLAUDE.md#agent-turns
export const MAX_BLOCKS = 3;
// omnicaliber-sync-end
const MAX_REPORT_LINES = 80;

/**
 * @param {{ failed: boolean, blocks: number }} state
 * @returns {"pass" | "block" | "give-up"}
 */
export function decide({ failed, blocks }) {
  if (!failed) {
    return "pass";
  }
  return blocks < MAX_BLOCKS ? "block" : "give-up";
}

/** @param {string} text */
export function truncate(text) {
  const lines = stripVTControlCharacters(text).trimEnd().split("\n");
  if (lines.length <= MAX_REPORT_LINES) {
    return lines.join("\n");
  }
  const rest = lines.length - MAX_REPORT_LINES;
  return [...lines.slice(0, MAX_REPORT_LINES), `… ${rest} more lines`].join(
    "\n"
  );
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

/**
 * @param {string[]} args
 * @param {string} cwd
 * @param {NodeJS.ProcessEnv} [env]
 */
function git(args, cwd, env = process.env) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

/**
 * @param {string} root
 * @param {string} name
 */
function gitPath(root, name) {
  return git(["rev-parse", "--path-format=absolute", "--git-path", name], root);
}

/**
 * Real paths of every checkout of the project's repo: the main one and its
 * linked worktrees.
 * @param {string} project
 */
function checkouts(project) {
  return (
    (git(["worktree", "list", "--porcelain"], project) ?? "")
      .split("\n")
      .filter(line => line.startsWith("worktree "))
      .map(line => line.slice("worktree ".length))
      // A worktree deleted without `git worktree prune` is still listed.
      .filter(path => existsSync(path))
      .map(path => realpathSync(path))
  );
}

/**
 * The tree of the working copy, untracked files included, built in a scratch
 * index so the real one is untouched.
 * @param {string} root
 */
function workingTree(root) {
  const index = gitPath(root, "index");
  if (!index || !existsSync(index)) {
    return undefined;
  }
  const scratch = gitPath(
    root,
    `claude-stop-check-index-${String(process.pid)}`
  );
  if (!scratch) {
    return undefined;
  }
  copyFileSync(index, scratch);
  const env = { ...process.env, GIT_INDEX_FILE: scratch };
  try {
    return git(["add", "--all"], root, env) === undefined
      ? undefined
      : git(["write-tree"], root, env);
  } finally {
    rmSync(scratch, { force: true });
    rmSync(`${scratch}.lock`, { force: true });
  }
}

/**
 * @param {string} command
 * @param {string[]} args
 * @param {string} cwd
 * @returns {Promise<{ ok: boolean, output: string }>}
 */
function run(command, args, cwd) {
  return new Promise(resolve => {
    const child = spawn(command, args, { cwd });
    let output = "";
    child.stdout.on("data", chunk => (output += String(chunk)));
    child.stderr.on("data", chunk => (output += String(chunk)));
    child.on("close", code => {
      resolve({ ok: code === 0, output });
    });
    child.on("error", error => {
      resolve({ ok: false, output: error.message });
    });
  });
}

/**
 * ESLint runs after astro check because its type-aware rules read the types
 * astro check generates.
 * @param {string} bin
 * @param {string} root
 * @returns {Promise<string>} what failed, or "" when everything passed
 */
async function check(bin, root) {
  const [types, format] = await Promise.all([
    run(join(bin, "astro"), ["check"], root),
    run(join(bin, "prettier"), ["--check", "."], root),
  ]);
  const lint = await run(join(bin, "eslint"), ["."], root);
  /** @type {[{ ok: boolean, output: string }, string][]} */
  const results = [
    [types, "astro check"],
    [lint, "ESLint"],
    [format, "Prettier (fix with pnpm format)"],
  ];
  return results
    .filter(([result]) => !result.ok)
    .map(([result, name]) => `${name} failed:\n${truncate(result.output)}`)
    .join("\n\n");
}

/**
 * @param {string} message
 * @returns {never}
 */
function allowWithNote(message) {
  console.log(JSON.stringify({ systemMessage: message }));
  process.exit(0);
}

/** @param {string} file */
function readOr(file, fallback = "") {
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    return fallback;
  }
}

async function main() {
  /** @type {unknown} */
  let raw;
  try {
    raw = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    allowWithNote("Stop check skipped: unreadable hook input.");
  }
  const input = parseInput(raw);

  const root = git(["rev-parse", "--show-toplevel"], input.cwd);
  if (!root) {
    process.exit(0);
  }
  // Only checkouts git itself registered for this project: a nested repo, or
  // a planted .git file pointing at ours, must not get its own tools run.
  const project = process.env["CLAUDE_PROJECT_DIR"];
  if (project && !checkouts(project).includes(realpathSync(root))) {
    process.exit(0);
  }

  const bin = join(root, "node_modules", ".bin");
  const tools = ["astro", "eslint", "prettier"];
  if (!tools.every(name => existsSync(join(bin, name)))) {
    allowWithNote(
      "Stop check skipped: dependencies aren't installed (run pnpm install)."
    );
  }

  // State lives in the git directory, private to this checkout. The stamp is
  // shared by every session on it.
  const stamp = gitPath(root, "claude-stop-check-passed");
  const counter = gitPath(root, `claude-stop-check-blocks-${input.session}`);
  if (!stamp || !counter) {
    process.exit(0);
  }

  // stop_hook_active is set when a Stop hook forced this continuation, so a
  // turn that starts fresh starts the count over.
  const blocks = input.retry ? Number(readOr(counter, "0")) || 0 : 0;
  rmSync(counter, { force: true });

  const tree = workingTree(root);
  if (tree && readOr(stamp) === tree) {
    process.exit(0);
  }

  const report = await check(bin, root);
  const decision = decide({ failed: report !== "", blocks });
  if (decision === "pass") {
    if (tree) {
      writeFileSync(stamp, tree);
    }
    process.exit(0);
  }
  if (decision === "give-up") {
    allowWithNote(
      `Stop check still failing after ${String(MAX_BLOCKS)} retries; ending the turn anyway. Run pnpm lint, pnpm format:check and pnpm build to see the errors.`
    );
  }
  writeFileSync(counter, String(blocks + 1));
  console.error(
    `Fix these before ending the turn. An error in a file you didn't edit may predate this session: if so, report it rather than changing unrelated code.\n\n${report}`
  );
  process.exit(2);
}

if (import.meta.main) {
  await main();
}
