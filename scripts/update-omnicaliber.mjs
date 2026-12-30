// Moves this repo to another OmniCaliber release: the version, the actions' pins, and a DOGFOOD.md
// entry. Run by .github/workflows/omnicaliber.yml; see omnicaliber/README.md.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const VERSION_FILE = "omnicaliber/version";
const LOG_FILE = "omnicaliber/DOGFOOD.md";
const ACTION_FILES = [
  ".github/actions/omnicaliber-setup/action.yml",
  ".github/actions/omnicaliber-report/action.yml",
];
const RELEASES = "https://github.com/omnicaliber/omnicaliber/releases";

/**
 * The parts of `omnicaliber run-diff --output-format json` this script reads.
 * @typedef {{ rule_id: string }} Finding
 * @typedef {{ command: { outcome: string }, completion: string }} Run
 * @typedef {{
 *   old: Run,
 *   new: Run,
 *   counts: { unchanged: number },
 *   findings: { state: string, old: Finding[], new: Finding[] }[],
 * }} RunDiff
 */

/**
 * The diff comes from a job that ran the new release, so its text isn't trusted in Markdown.
 * @param {string} text
 */
function plainName(text) {
  return /^[\w/-]{1,80}$/.test(text) ? text : "unrecognized";
}

/** @param {RunDiff} diff */
export function changesByRule(diff) {
  /** @type {Map<string, { rule: string, state: string, count: number }>} */
  const rows = new Map();
  for (const { state, old: before, new: after } of diff.findings) {
    if (state === "unchanged") {
      continue;
    }
    const rule = plainName((after[0] ?? before[0])?.rule_id ?? "");
    const label = plainName(state);
    const key = `${rule} ${label}`;
    const row = rows.get(key) ?? { rule, state: label, count: 0 };
    row.count += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort(
    (a, b) => a.rule.localeCompare(b.rule) || a.state.localeCompare(b.state)
  );
}

/**
 * @param {RunDiff} diff
 * @param {string} from
 */
export function summarize(diff, from) {
  for (const run of [diff.old, diff.new]) {
    if (run.command.outcome !== "succeeded" || run.completion !== "complete") {
      throw new Error("one of the compared runs didn't finish");
    }
  }
  const changes = changesByRule(diff);
  if (changes.length === 0) {
    return `No change here since ${from} (${diff.counts.unchanged} findings).`;
  }
  return [
    `Differences from ${from}, recorded by the workflow and not reviewed:`,
    "",
    "| Rule | Difference | Findings |",
    "| ---- | ---------- | -------: |",
    ...changes.map(
      ({ rule, state, count }) => `| \`${rule}\` | ${state} | ${count} |`
    ),
  ].join("\n");
}

/**
 * @param {string} log
 * @param {{ version: string, date: string, summary: string }} entry
 */
export function addEntry(log, { version, date, summary }) {
  const newest = log.search(/^## /m);
  if (newest === -1) {
    throw new Error(`${LOG_FILE} has no entries to add one above`);
  }
  const entry = `## ${version} (${date}): automatic update\n\n${summary}\n\n`;
  return log.slice(0, newest) + entry + log.slice(newest);
}

/**
 * @param {string} action
 * @param {{ version: string, sha: string }} release
 */
export function movePin(action, { version, sha }) {
  const pin =
    /(uses: omnicaliber\/omnicaliber\/[\w/-]+@)[\da-f]{40} # v\d+\.\d+\.\d+$/gm;
  if (action.match(pin)?.length !== 1) {
    throw new Error("expected exactly one OmniCaliber pin in the action");
  }
  return action.replace(pin, `$1${sha} # v${version}`);
}

/** @param {{ from: string, version: string, summary: string, runUrl: string }} update */
export function pullRequestBody({ from, version, summary, runUrl }) {
  return `Updates OmniCaliber from ${from} to ${version}, the newest release at least 7 days old.

${summary}

- Release notes: [${version}](${RELEASES}/tag/v${version}), and [any in between](${RELEASES}). Look for rules that are now off by default: their findings show up as \`uncertain\`.
- Every difference, line by line: [the run that opened this pull request](${runUrl}).

To say more in \`${LOG_FILE}\`, push to this branch. The workflow won't overwrite your commits.
`;
}

/** @param {string} name */
function requiredEnvironment(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} isn't set`);
  }
  return value;
}

function main() {
  const version = requiredEnvironment("NEWEST");
  const sha = requiredEnvironment("NEWEST_SHA");
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[\da-f]{40}$/.test(sha)) {
    throw new Error(`not a release and its commit: ${version} ${sha}`);
  }
  const from = readFileSync(VERSION_FILE, "utf8").trim();
  /** @type {unknown} */
  const parsed = JSON.parse(
    readFileSync(requiredEnvironment("RUN_DIFF"), "utf8")
  );
  const summary = summarize(/** @type {RunDiff} */ (parsed), from);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
  }).format(new Date());

  for (const file of ACTION_FILES) {
    writeFileSync(file, movePin(readFileSync(file, "utf8"), { version, sha }));
  }
  const log = readFileSync(LOG_FILE, "utf8");
  writeFileSync(LOG_FILE, addEntry(log, { version, date, summary }));
  writeFileSync(VERSION_FILE, `${version}\n`);
  writeFileSync(
    requiredEnvironment("PR_BODY"),
    pullRequestBody({
      from,
      version,
      summary,
      runUrl: requiredEnvironment("RUN_URL"),
    })
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
