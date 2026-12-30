// Moves this repo to another OmniCaliber release; see omnicaliber/README.md.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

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
 * @typedef {{ kind: string, rule?: string, old?: unknown[], new?: unknown[] }} Coverage
 * @typedef {{ command: { outcome: string }, completion: string }} Run
 * @typedef {{
 *   old: Run,
 *   new: Run,
 *   counts: { unchanged: number },
 *   findings: { state: string, old: Finding[], new: Finding[] }[],
 *   coverage: Coverage[],
 * }} RunDiff
 */

// Leaves out rule_scope, which run-diff lists for every linked file.
const COVERAGE = new Map([
  ["rule_added", "files it now checks"],
  ["rule_removed", "files it no longer checks"],
  ["artifact_added", "files now read"],
  ["artifact_removed", "files no longer read"],
  ["artifact_scope", "files read differently"],
  ["file_sets", "change in file sets"],
]);

/**
 * Whether an entry says something changed: run-diff also lists some that are the same in both runs.
 * @param {Coverage} entry
 */
function isChange({ kind, old: before = [], new: after = [] }) {
  if (kind === "artifact_scope") {
    // A rule that starts skipping a file gets a rule_removed entry too.
    const withoutSkips = [before, after].map(gaps =>
      gaps.filter(
        gap => !(typeof gap === "object" && gap !== null && "skipped" in gap)
      )
    );
    return !isDeepStrictEqual(withoutSkips[0], withoutSkips[1]);
  }
  return kind !== "file_sets" || !isDeepStrictEqual(before, after);
}

/**
 * The diff comes from a job that ran the new release, so its text isn't trusted in Markdown.
 * @param {string} text
 */
function plainName(text) {
  return /^[\w/-]{1,80}$/.test(text) ? text : "unrecognized";
}

/** @param {RunDiff} diff */
export function changesByRule(diff) {
  /** @type {Map<string, { rule: string, difference: string, count: number }>} */
  const rows = new Map();
  /** @type {(rule: string, difference: string, count: number) => void} */
  const add = (rule, difference, count) => {
    const key = `${rule} ${difference}`;
    const row = rows.get(key) ?? { rule, difference, count: 0 };
    row.count += count;
    rows.set(key, row);
  };
  for (const { state, old: before, new: after } of diff.findings) {
    if (state !== "unchanged") {
      const rule = (after[0] ?? before[0])?.rule_id ?? "";
      const count = Math.max(before.length, after.length);
      add(plainName(rule), `${plainName(state)} findings`, count);
    }
  }
  for (const entry of diff.coverage) {
    const { kind, rule } = entry;
    const difference = COVERAGE.get(kind);
    if (difference !== undefined && isChange(entry)) {
      add(rule === undefined ? "every rule" : plainName(rule), difference, 1);
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      a.rule.localeCompare(b.rule) || a.difference.localeCompare(b.difference)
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
  const { unchanged } = diff.counts;
  if (!Number.isSafeInteger(unchanged)) {
    throw new Error("the unchanged count isn't a number");
  }
  const changes = changesByRule(diff);
  if (changes.length === 0) {
    return `No change here since ${from} (${unchanged} findings).`;
  }
  return [
    `Differences from ${from}, recorded by the workflow and not reviewed:`,
    "",
    "| Rule | Difference | Count |",
    "| ---- | ---------- | ----: |",
    ...changes.map(
      ({ rule, difference, count }) =>
        `| \`${rule}\` | ${difference} | ${count} |`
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

- Release notes: [${version}](${RELEASES}/tag/v${version}), and [any in between](${RELEASES}).
- Every difference, line by line: [the run that opened this pull request](${runUrl}).

To say more in \`${LOG_FILE}\`, push to this branch. The workflow won't overwrite your commits.
`;
}

/** @param {Date} date */
export function chicagoDate(date) {
  const format = { timeZone: "America/Chicago" };
  return new Intl.DateTimeFormat("en-CA", format).format(date);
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
  const date = chicagoDate(new Date());
  const runUrl = requiredEnvironment("RUN_URL");
  const log = readFileSync(LOG_FILE, "utf8");
  /** @type {[string, string][]} */
  const files = [
    ...ACTION_FILES.map(
      /** @returns {[string, string]} */
      file => [file, movePin(readFileSync(file, "utf8"), { version, sha })]
    ),
    [LOG_FILE, addEntry(log, { version, date, summary })],
    [VERSION_FILE, `${version}\n`],
    [
      requiredEnvironment("PR_BODY"),
      pullRequestBody({ from, version, summary, runUrl }),
    ],
  ];
  for (const [file, text] of files) {
    writeFileSync(file, text);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
