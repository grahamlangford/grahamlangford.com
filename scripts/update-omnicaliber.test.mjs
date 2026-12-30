import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  addEntry,
  changesByRule,
  movePin,
  pullRequestBody,
  summarize,
} from "./update-omnicaliber.mjs";

const finished = { command: { outcome: "succeeded" }, completion: "complete" };
const SHA = "a".repeat(40);
const dash = { rule_id: "omnicaliber/no-em-dash" };
const sync = { rule_id: "omnicaliber/sync" };

/** @param {{ state: string, old: { rule_id: string }[], new: { rule_id: string }[] }[]} findings */
function diffOf(findings) {
  return { old: finished, new: finished, counts: { unchanged: 9 }, findings };
}

test("counts differences by rule and kind, leaving out unchanged findings", () => {
  const diff = diffOf([
    { state: "new", old: [], new: [sync] },
    { state: "uncertain", old: [dash], new: [] },
    { state: "uncertain", old: [dash], new: [] },
    { state: "unchanged", old: [dash], new: [dash] },
  ]);
  assert.deepEqual(changesByRule(diff), [
    { rule: "omnicaliber/no-em-dash", state: "uncertain", count: 2 },
    { rule: "omnicaliber/sync", state: "new", count: 1 },
  ]);
  assert.ok(
    summarize(diff, "0.14.0").includes(
      "| `omnicaliber/no-em-dash` | uncertain | 2 |"
    )
  );
});

test("says so when nothing changed", () => {
  assert.equal(
    summarize(diffOf([]), "0.14.0"),
    "No change here since 0.14.0 (9 findings)."
  );
});

test("refuses a run that didn't finish", () => {
  const crashed = { command: { outcome: "failed" }, completion: "partial" };
  assert.throws(() => summarize({ ...diffOf([]), new: crashed }, "0.14.0"));
});

test("keeps Markdown in a rule name out of the log", () => {
  const diff = diffOf([
    { state: "new", old: [], new: [{ rule_id: "x` @someone [a](b)" }] },
  ]);
  assert.equal(changesByRule(diff)[0]?.rule, "unrecognized");
});

test("adds the entry above the newest one", () => {
  const log = "# Log\n\nIntro.\n\n## 0.14.0: first\n\nText.\n";
  assert.equal(
    addEntry(log, { version: "0.16.0", date: "2026-12-30", summary: "Same." }),
    "# Log\n\nIntro.\n\n## 0.16.0 (2026-12-30): automatic update\n\nSame.\n\n## 0.14.0: first\n\nText.\n"
  );
  assert.throws(() =>
    addEntry("# Log\n", { version: "0.16.0", date: "", summary: "" })
  );
});

test("moves the one pin in each of the repo's OmniCaliber actions", () => {
  for (const name of ["setup", "report"]) {
    const file = `.github/actions/omnicaliber-${name}/action.yml`;
    const moved = movePin(readFileSync(file, "utf8"), {
      version: "9.8.7",
      sha: SHA,
    });
    assert.ok(moved.includes(`@${SHA} # v9.8.7\n`), file);
  }
  assert.throws(() => movePin("steps: []", { version: "9.8.7", sha: SHA }));
});

test("links the release notes and the run in the pull request body", () => {
  const body = pullRequestBody({
    from: "0.14.0",
    version: "0.16.0",
    summary: "Same.",
    runUrl: "https://example.com/run",
  });
  assert.ok(body.includes("/releases/tag/v0.16.0"));
  assert.ok(body.includes("https://example.com/run"));
});
