// Runs the update workflow's shell scripts against a scratch git remote and a stand-in for gh.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const BOT = "updates[bot]";
const BRANCH = "omnicaliber-update";
const TITLE = "Update OmniCaliber to 9.8.7";

// Answers each request with the first line of its file, dropping that line while more are left.
// The answer "fail" stands for an error.
const GH = `#!/usr/bin/env bash
echo "$*" >> "$STUB/calls"
case "$*" in
  "auth setup-git") exit 0 ;;
  *matching-refs*) file=refs ;;
  *compare/*) file=compare ;;
  *"pulls?state=open"*) file=open ;;
  *"--method PATCH"*) file=patched ;;
  *"/pulls -f"*) file=created ;;
  *"/pulls/7"*) file=pull ;;
  *users/*) file=user ;;
  *rules/branches*) file=rules ;;
  *check-runs*) file=checks ;;
  *) echo "unexpected gh $*" >&2; exit 1 ;;
esac
answer=$(head -1 "$STUB/$file")
if [[ $(wc -l < "$STUB/$file") -gt 1 ]]; then
  rest=$(tail -n +2 "$STUB/$file")
  echo "$rest" > "$STUB/$file"
fi
[[ "$answer" != '"fail"' ]] || exit 1
echo "$answer"
`;

/**
 * @param {string} script
 * @param {(directory: string) => Record<string, unknown[]>} answersFor
 */
function runScript(script, answersFor) {
  const directory = mkdtempSync(join(tmpdir(), "omnicaliber-pr-"));
  const bin = join(directory, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), GH);
  writeFileSync(join(bin, "sleep"), "#!/bin/sh\n");
  chmodSync(join(bin, "gh"), 0o755);
  chmodSync(join(bin, "sleep"), 0o755);
  writeFileSync(join(directory, "body.md"), "Body.\n");
  writeFileSync(join(directory, "calls"), "");
  writeFileSync(join(directory, "output"), "");
  try {
    const answers = { user: [{ id: 1 }], ...answersFor(directory) };
    for (const [file, lines] of Object.entries(answers)) {
      const text = lines.map(line => `${JSON.stringify(line)}\n`).join("");
      writeFileSync(join(directory, file), text);
    }
    const { status, stdout, stderr } = spawnSync("bash", [resolve(script)], {
      cwd: directory,
      encoding: "utf8",
      timeout: 20_000,
      env: {
        ...process.env,
        PATH: `${bin}:${process.env["PATH"] ?? ""}`,
        HOME: directory,
        STUB: directory,
        GITHUB_REPOSITORY: "o/r",
        GITHUB_REPOSITORY_OWNER: "o",
        GITHUB_OUTPUT: join(directory, "output"),
        BOT,
        BRANCH,
        NEWEST: "9.8.7",
        PR_BODY: join(directory, "body.md"),
        NUMBER: "7",
        SHA: "a",
      },
    });
    return {
      status,
      text: stdout + stderr,
      calls: readFileSync(join(directory, "calls"), "utf8"),
      output: readFileSync(join(directory, "output"), "utf8"),
      remote: remoteLog(directory),
      tip: remoteGit(directory, "rev-parse", BRANCH),
      emails: remoteGit(directory, "log", "-1", "--format=%ae %ce", BRANCH),
      changed: remoteGit(directory, "diff", "--name-only", "main", BRANCH),
    };
  } finally {
    rmSync(directory, { recursive: true });
  }
}

/** @type {(cwd: string, ...args: string[]) => string} */
function git(cwd, ...args) {
  const identity = [
    "-c",
    "user.name=Someone",
    "-c",
    "user.email=s@example.com",
  ];
  return execFileSync("git", [...identity, ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

/** @type {(directory: string, ...args: string[]) => string} */
function remoteGit(directory, ...args) {
  try {
    return git(join(directory, "remote.git"), ...args);
  } catch {
    return "";
  }
}

/** @param {string} directory */
function remoteLog(directory) {
  return remoteGit(directory, "log", "--format=%an: %s", BRANCH).split("\n");
}

/**
 * A clone with an update ready to commit. With `branch`, the remote's update branch has one commit.
 * @param {string} directory
 * @param {{ branch: boolean }} options
 */
function scratchRepository(directory, { branch }) {
  git(directory, "init", "--quiet", "--bare", "remote.git");
  git(directory, "init", "--quiet", "--initial-branch=main");
  git(directory, "remote", "add", "origin", join(directory, "remote.git"));
  mkdirSync(join(directory, "omnicaliber"));
  mkdirSync(join(directory, ".github/actions"), { recursive: true });
  writeFileSync(join(directory, "omnicaliber/version"), "9.8.5\n");
  writeFileSync(join(directory, ".github/actions/action.yml"), "\n");
  git(directory, "add", "omnicaliber", ".github");
  git(directory, "commit", "--quiet", "--message", "Base");
  git(directory, "push", "--quiet", "origin", "main");
  let tip = "";
  if (branch) {
    git(
      directory,
      "commit",
      "--quiet",
      "--allow-empty",
      "--message",
      "Earlier"
    );
    git(directory, "push", "--quiet", "origin", `HEAD:${BRANCH}`);
    tip = git(directory, "rev-parse", "HEAD");
    git(directory, "reset", "--quiet", "--hard", "HEAD~1");
  }
  writeFileSync(join(directory, "omnicaliber/version"), "9.8.7\n");
  writeFileSync(join(directory, ".github/actions/action.yml"), "moved\n");
  return tip;
}

/**
 * @param {{
 *   tip?: string,
 *   author?: string,
 *   committer?: string,
 *   pulls?: { title: string, mergeable: boolean | null }[],
 * }} options
 */
function openScript({ tip, author = BOT, committer = BOT, pulls = [] }) {
  return runScript("scripts/open-omnicaliber-pr.sh", directory => {
    const real = scratchRepository(directory, { branch: tip !== undefined });
    const ref = `refs/heads/${BRANCH}`;
    const refs = [
      { ref: `${ref}-2`, object: { sha: "other" } },
      ...(tip === undefined ? [] : [{ ref, object: { sha: tip || real } }]),
    ];
    const commit = {
      author: { login: author },
      committer: { login: committer },
    };
    return {
      refs: [refs],
      compare: [{ commits: [commit] }],
      open: [pulls.length === 0 ? [] : [{ number: 7 }]],
      pull: pulls.map(pull => ({ ...pull, head: { sha: "head" } })),
      created: [{ number: 7 }],
      patched: [{}],
    };
  });
}
const rebuilt = [`${BOT}: ${TITLE}`, "Someone: Base"];
const untouched = ["Someone: Earlier", "Someone: Base"];
const older = { title: "Update OmniCaliber to 9.8.6", mergeable: true };

test("opens the first pull request", () => {
  const { status, text, calls, output, ...pushed } = openScript({});
  assert.equal(status, 0, text);
  assert.deepEqual(pushed.remote, rebuilt);
  assert.equal(
    pushed.changed,
    ".github/actions/action.yml\nomnicaliber/version"
  );
  // GitHub links a commit to the bot, so it counts as the bot's, only by this address.
  const email = "1+updates[bot]@users.noreply.github.com";
  assert.equal(pushed.emails, `${email} ${email}`);
  assert.match(
    calls,
    /pulls\?state=open&base=main&head=o:omnicaliber-update$/m
  );
  assert.match(
    calls,
    /\/pulls -f title=Update OmniCaliber to 9\.8\.7 -F body=@\S+ -f head=omnicaliber-update -f base=main$/m
  );
  assert.equal(output, `number=7\nsha=${pushed.tip}\n`);
});

test("refreshes the open pull request for a newer release", () => {
  const { status, text, remote, calls, output, tip } = openScript({
    tip: "",
    pulls: [older],
  });
  assert.equal(status, 0, text);
  assert.deepEqual(remote, rebuilt);
  assert.match(
    calls,
    /--method PATCH repos\/o\/r\/pulls\/7 -f title=Update OmniCaliber to 9\.8\.7 -F body=@/
  );
  assert.equal(output, `number=7\nsha=${tip}\n`);
});

test("leaves a pull request alone that already has the update", () => {
  for (const mergeable of [true, null]) {
    const { status, text, remote, output } = openScript({
      tip: "",
      author: "someone",
      pulls: [{ title: TITLE, mergeable }],
    });
    assert.equal(status, 0, text);
    assert.deepEqual(remote, untouched);
    assert.equal(output, "number=7\nsha=head\n");
  }
});

test("rebuilds its own pull request when it conflicts with main", () => {
  const { status, text, remote } = openScript({
    tip: "",
    pulls: [
      { title: TITLE, mergeable: null },
      { title: TITLE, mergeable: false },
    ],
  });
  assert.equal(status, 0, text);
  assert.deepEqual(remote, rebuilt);
});

test("never overwrites someone else's commits", () => {
  for (const [name, options] of Object.entries({
    commit: { author: "someone", committer: "someone", pulls: [older] },
    amended: { committer: "someone", pulls: [older] },
    "no open pull request": { author: "someone" },
    conflict: {
      author: "someone",
      pulls: [{ title: TITLE, mergeable: false }],
    },
  })) {
    const { status, text, remote } = openScript({ tip: "", ...options });
    assert.equal(status, 1, name);
    assert.match(text, /commits from someone else/, name);
    assert.deepEqual(remote, untouched, name);
  }
});

test("fails rather than overwrite a commit pushed after it looked", () => {
  const { status, text, remote } = openScript({
    tip: "0123456789".repeat(4),
    pulls: [older],
  });
  assert.notEqual(status, 0);
  assert.match(text, /stale info/);
  assert.deepEqual(remote, untouched);
});

/** @type {(name: string, conclusion: string | null) => object} */
const check = (name, conclusion) => ({
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
});
const RULES = [
  { type: "deletion" },
  {
    type: "required_status_checks",
    parameters: {
      required_status_checks: [{ context: "Build" }, { context: "ESLint" }],
    },
  },
];

/** @param {{ rules?: object[], pull?: unknown[], checks: (object[] | string)[] }} options */
function waitScript({ rules = RULES, pull, checks }) {
  return runScript("scripts/wait-for-pr.sh", () => ({
    rules: [rules],
    pull: pull ?? [{ head: { sha: "a" }, mergeable: true }],
    checks: checks.map(runs =>
      typeof runs === "string" ? runs : { check_runs: runs }
    ),
  }));
}
const passed = [check("Build", "success"), check("ESLint", "success")];

test("waits for every required check, ignoring the others", () => {
  const { status, text, calls } = waitScript({
    checks: [
      [check("Build", "success")],
      [check("Build", "success"), check("ESLint", null)],
      [...passed, check("Optional", "failure")],
    ],
  });
  assert.equal(status, 0, text);
  assert.equal(calls.match(/check-runs/g)?.length, 3);
});

test("counts a skipped or neutral check as passed", () => {
  const { status, text } = waitScript({
    checks: [[check("Build", "skipped"), check("ESLint", "neutral")]],
  });
  assert.equal(status, 0, text);
});

test("doesn't judge the commit from before the push", () => {
  const { status, text, calls } = waitScript({
    pull: [
      { head: { sha: "before" }, mergeable: true },
      { head: { sha: "a" }, mergeable: true },
    ],
    checks: [passed],
  });
  assert.equal(status, 0, text);
  assert.doesNotMatch(calls, /commits\/before\//);
});

test("moves on when someone pushed before it first looked", () => {
  const { status, text, calls } = waitScript({
    pull: [{ head: { sha: "b" }, mergeable: true }],
    checks: [passed],
  });
  assert.equal(status, 0, text);
  assert.match(calls, /commits\/b\/check-runs/);
});

test("retries after GitHub fails to answer", () => {
  const { status, text } = waitScript({
    pull: ["fail", { head: { sha: "a" }, mergeable: true }],
    checks: ["fail", passed],
  });
  assert.equal(status, 0, text);
});

test("goes by the newest run of a check, in whatever order they come", () => {
  const runs = [
    { ...check("Build", "failure"), id: 1 },
    { ...check("Build", "success"), id: 2 },
  ];
  for (const builds of [runs, runs.toReversed()]) {
    const checks = [[...builds, check("ESLint", "success")]];
    const { status, text } = waitScript({ checks });
    assert.equal(status, 0, text);
  }
});

test("fails when a required check does", () => {
  const { status, text } = waitScript({
    checks: [[check("Build", "failure"), check("ESLint", null)]],
  });
  assert.equal(status, 1);
  assert.match(text, /failed: Build/);
});

test("waits for GitHub to work out a conflict, and fails on one", () => {
  const { status, text } = waitScript({
    pull: [
      { head: { sha: "a" }, mergeable: null },
      { head: { sha: "a" }, mergeable: false },
    ],
    checks: [passed],
  });
  assert.equal(status, 1);
  assert.match(text, /conflicts with main/);
});

test("follows a push that cancels the checks it was watching", () => {
  const { status, text, calls } = waitScript({
    pull: [
      { head: { sha: "a" }, mergeable: true },
      { head: { sha: "b" }, mergeable: true },
    ],
    checks: [[check("Build", "cancelled")], passed],
  });
  assert.equal(status, 0, text);
  assert.match(calls, /commits\/b\/check-runs/);
});

test("stops waiting once the pull request is merged or closed", () => {
  const { status, text } = waitScript({
    pull: [
      { state: "open", head: { sha: "a" }, mergeable: true },
      { state: "closed", head: { sha: "a" }, mergeable: null },
    ],
    checks: [[]],
  });
  assert.equal(status, 0, text);
  assert.match(text, /merged or closed/);
});

test("fails when main requires no checks", () => {
  const { status, text } = waitScript({ rules: [], checks: [[]] });
  assert.equal(status, 1);
  assert.match(text, /requires no checks/);
});
