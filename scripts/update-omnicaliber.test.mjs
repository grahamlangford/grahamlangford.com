import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import {
  addEntry,
  changesByRule,
  chicagoDate,
  movePin,
  pullRequestBody,
  summarize,
} from "./update-omnicaliber.mjs";

/** @typedef {Parameters<typeof summarize>[0]} RunDiff */

const finished = { command: { outcome: "succeeded" }, completion: "complete" };
const SHA = "a".repeat(40);
// Sets the script's clock to the evening of December 30 in Chicago, already the 31st in UTC.
const LATE_EVENING = `data:text/javascript,${encodeURIComponent(
  'import { mock } from "node:test"; mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-31T03:00:00Z") });'
)}`;
const dash = { rule_id: "omnicaliber/no-em-dash" };
const sync = { rule_id: "omnicaliber/sync" };

/**
 * @param {Partial<RunDiff>} [parts]
 * @returns {RunDiff}
 */
function diffOf(parts) {
  return {
    old: finished,
    new: finished,
    counts: { unchanged: 9 },
    findings: [],
    coverage: [],
    ...parts,
  };
}

test("counts differences by rule and kind, leaving out unchanged findings", () => {
  const findings = [
    { state: "resolved", old: [sync], new: [] },
    { state: "new", old: [], new: [sync, sync] },
    { state: "uncertain", old: [dash], new: [] },
    { state: "uncertain", old: [dash], new: [] },
    { state: "unchanged", old: [dash], new: [dash] },
    { state: "changed", old: [sync], new: [sync] },
  ];
  assert.deepEqual(changesByRule(diffOf({ findings })), [
    { rule: dash.rule_id, difference: "uncertain findings", count: 2 },
    { rule: sync.rule_id, difference: "changed findings", count: 1 },
    { rule: sync.rule_id, difference: "new findings", count: 2 },
    { rule: sync.rule_id, difference: "resolved findings", count: 1 },
  ]);
});

test("reports a rule that starts or stops running, even with no findings", () => {
  const coverage = [
    { kind: "rule_removed", rule: sync.rule_id },
    { kind: "rule_removed", rule: sync.rule_id },
    { kind: "rule_added", rule: dash.rule_id },
    { kind: "artifact_removed" },
    { kind: "artifact_added" },
    { kind: "rule_scope", rule: sync.rule_id },
  ];
  assert.deepEqual(changesByRule(diffOf({ coverage })), [
    { rule: "every rule", difference: "files no longer read", count: 1 },
    { rule: "every rule", difference: "files now read", count: 1 },
    { rule: dash.rule_id, difference: "files it now checks", count: 1 },
    { rule: sync.rule_id, difference: "files it no longer checks", count: 2 },
  ]);
});

test("reports text and file sets read differently, not ones that match", () => {
  const unread = { unread: { line: 3 } };
  const skipped = { skipped: { rule: sync.rule_id } };
  const coverage = [
    { kind: "artifact_scope", old: [skipped], new: [unread] },
    { kind: "artifact_scope", old: [unread], new: [unread, skipped] },
    { kind: "file_sets", old: [{ members: 2 }], new: [{ members: 1 }] },
    { kind: "file_sets", old: [{ members: 2 }], new: [{ members: 2 }] },
  ];
  assert.deepEqual(changesByRule(diffOf({ coverage })), [
    { rule: "every rule", difference: "change in file sets", count: 1 },
    { rule: "every rule", difference: "files read differently", count: 1 },
  ]);
});

test("dates entries in Chicago", () => {
  assert.equal(chicagoDate(new Date("2026-12-31T03:00:00Z")), "2026-12-30");
});

test("summarizes the differences in a table", () => {
  const findings = [
    { state: "uncertain", old: [dash], new: [] },
    { state: "new", old: [], new: [sync] },
  ];
  assert.equal(
    summarize(diffOf({ findings }), "0.14.0"),
    `Differences from 0.14.0, recorded by the workflow and not reviewed:

| Rule | Difference | Count |
| ---- | ---------- | ----: |
| \`omnicaliber/no-em-dash\` | uncertain findings | 1 |
| \`omnicaliber/sync\` | new findings | 1 |`
  );
});

test("says so when nothing changed", () => {
  assert.equal(
    summarize(diffOf(), "0.14.0"),
    "No change here since 0.14.0 (9 findings)."
  );
});

test("refuses a run that didn't finish, old or new", () => {
  for (const run of [
    { command: { outcome: "failed" }, completion: "complete" },
    { command: { outcome: "succeeded" }, completion: "partial" },
  ]) {
    for (const parts of [{ old: run }, { new: run }]) {
      assert.throws(() => summarize(diffOf(parts), "0.14.0"), /didn't finish/);
    }
  }
});

test("keeps the diff's own text out of the log", () => {
  for (const text of ["@someone omnicaliber", "a|b", "x`", "x".repeat(81)]) {
    const [finding, coverage] = changesByRule(
      diffOf({
        findings: [{ state: text, old: [], new: [{ rule_id: text }] }],
        coverage: [{ kind: "rule_added", rule: text }],
      })
    );
    assert.equal(finding?.rule, "unrecognized", text);
    assert.equal(coverage?.rule, "unrecognized", text);
    const differences = [finding.difference, coverage.difference].sort();
    assert.deepEqual(differences, [
      "files it now checks",
      "unrecognized findings",
    ]);
  }
  /** @type {unknown} */
  const counts = { unchanged: "9\n\n@someone [a](b)" };
  const diff = diffOf({ counts: /** @type {RunDiff["counts"]} */ (counts) });
  assert.throws(() => summarize(diff, "0.14.0"), /isn't a number/);
});

test("adds the entry above the newest one", () => {
  const intro = "# Log\n\nEntries start with ## and a version.\n\n";
  const entries = "## 0.14.0: second\n\nText.\n\n## 0.13.0: first\n\nText.\n";
  assert.equal(
    addEntry(intro + entries, {
      version: "0.16.0",
      date: "2026-12-30",
      summary: "Same.",
    }),
    `${intro}## 0.16.0 (2026-12-30): automatic update\n\nSame.\n\n${entries}`
  );
  assert.throws(() =>
    addEntry("# Log\n", { version: "0.16.0", date: "", summary: "" })
  );
});

test("moves a pin, and refuses none, two, or one it can't read", () => {
  const release = { version: "9.8.7", sha: SHA };
  const pin = `- uses: omnicaliber/omnicaliber/github@${"b".repeat(40)} # v0.14.0`;
  assert.equal(
    movePin(`${pin}\n  with:\n`, release),
    `- uses: omnicaliber/omnicaliber/github@${SHA} # v9.8.7\n  with:\n`
  );
  for (const action of ["steps: []", `${pin}\n${pin}\n`, `${pin}-rc.1\n`]) {
    assert.throws(() => movePin(action, release), /exactly one/);
  }
});

test("puts the versions, differences, and links in the pull request body", () => {
  const body = pullRequestBody({
    from: "0.14.0",
    version: "0.16.0",
    summary: "Same.",
    runUrl: "https://example.com/run",
  });
  for (const text of [
    "from 0.14.0 to 0.16.0",
    "\nSame.\n",
    "/releases/tag/v0.16.0",
    "https://example.com/run",
  ]) {
    assert.ok(body.includes(text), text);
  }
});

test("updates this repo's files, or none of them", () => {
  const directory = mkdtempSync(join(tmpdir(), "update-omnicaliber-"));
  const files = [
    ".github/actions/omnicaliber-setup/action.yml",
    ".github/actions/omnicaliber-report/action.yml",
    "omnicaliber/DOGFOOD.md",
    "omnicaliber/version",
  ];
  /** @param {string} file */
  const read = file => readFileSync(join(directory, file), "utf8");
  const script = resolve("scripts/update-omnicaliber.mjs");
  /** @param {Record<string, string>} [environment] */
  const run = environment =>
    spawnSync(process.execPath, ["--import", LATE_EVENING, script], {
      cwd: directory,
      encoding: "utf8",
      env: {
        ...process.env,
        NEWEST: "9.8.7",
        NEWEST_SHA: SHA,
        RUN_DIFF: join(directory, "diff.json"),
        PR_BODY: join(directory, "body.md"),
        RUN_URL: "https://example.com/run",
        ...environment,
      },
    });
  try {
    for (const file of files) {
      cpSync(file, join(directory, file));
    }
    writeFileSync(join(directory, "diff.json"), JSON.stringify(diffOf()));

    const refused = /not a release and its commit/;
    assert.match(run({ NEWEST_SHA: "main" }).stderr, refused);
    assert.match(run({ NEWEST_SHA: `${SHA}a` }).stderr, refused);
    assert.match(run({ NEWEST: "null" }).stderr, refused);
    assert.match(run({ NEWEST: "9.8.7-rc.1" }).stderr, refused);
    const log = read("omnicaliber/DOGFOOD.md");
    writeFileSync(join(directory, "omnicaliber/DOGFOOD.md"), "# Log\n");
    assert.match(run().stderr, /has no entries/);
    writeFileSync(join(directory, "omnicaliber/DOGFOOD.md"), log);
    for (const file of files) {
      assert.equal(read(file), readFileSync(file, "utf8"), file);
    }

    const pinned = read("omnicaliber/version").trim();
    assert.equal(run().status, 0);
    for (const action of files.slice(0, 2)) {
      assert.ok(read(action).includes(`@${SHA} # v9.8.7\n`), action);
    }
    assert.match(
      read("omnicaliber/DOGFOOD.md"),
      /^## 9\.8\.7 \(2026-12-30\): automatic update\n\nNo change here since/m
    );
    assert.equal(read("omnicaliber/version"), "9.8.7\n");
    const body = read("body.md");
    assert.ok(body.includes(`from ${pinned} to 9.8.7`));
    assert.ok(body.includes(`No change here since ${pinned} `));
    assert.ok(body.includes("https://example.com/run"));
  } finally {
    rmSync(directory, { recursive: true });
  }
});
