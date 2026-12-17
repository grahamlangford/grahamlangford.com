// Grammar check for posts and pages with Harper (offline, rule-based).
// Spelling is codespell's job: Harper's dictionary flags every bit of jargon.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { LocalLinter } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";

const CONTENT = "src/content";
// Rules off for the whole site, each with its reason.
const DISABLED = {
  SpellCheck: "codespell checks spelling",
  OxfordComma: "house style leaves it out",
};

/** @param {string} match */
const blank = match => match.replace(/[^\n]/g, " ");

/**
 * The prose of a Markdown or MDX file: front matter, MDX import and export
 * lines and JSX tags are blanked out (a JSX element's text is kept), so
 * offsets still match the file.
 * @param {string} text
 */
export function proseOf(text) {
  return text
    .replace(/^---\n[\s\S]*?\n---\n/, blank)
    .replace(/^(?:import|export)\s.*$/gm, blank)
    .replace(/^[ \t]*<\/?[a-z][^>]*>/gim, blank);
}

/**
 * 1-based line and column of an offset.
 * @param {string} text
 * @param {number} offset
 */
export function position(text, offset) {
  const before = text.slice(0, offset).split("\n");
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
}

/** @param {string} dir */
function contentFiles(dir) {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(path => /\.mdx?$/.test(path))
    .map(path => join(dir, path))
    .sort();
}

async function main() {
  const linter = new LocalLinter({ binary: binaryInlined });
  const config = await linter.getLintConfig();
  for (const rule of Object.keys(DISABLED)) config[rule] = false;
  await linter.setLintConfig(config);

  const problems = [];
  const files = contentFiles(CONTENT);
  for (const file of files) {
    const text = proseOf(readFileSync(file, "utf8"));
    for (const lint of await linter.lint(text, { language: "markdown" })) {
      const { start, end } = lint.span();
      const { line, column } = position(text, start);
      const found = JSON.stringify(text.slice(start, end));
      problems.push(
        `${file}:${String(line)}:${String(column)} ${lint.lint_kind()} ${found}: ${lint.message()}`
      );
    }
  }

  if (problems.length > 0) {
    console.error(`Grammar problems (${String(problems.length)}):`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  console.log(`No grammar problems (${String(files.length)} files).`);
}

if (import.meta.main) await main();
