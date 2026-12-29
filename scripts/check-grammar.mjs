// Grammar check for posts and pages with Harper (offline, rule-based).
// Spelling is codespell's job: Harper's dictionary flags every bit of jargon.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { LocalLinter } from "harper.js";
import { binary } from "harper.js/binary";
import { fromMarkdown } from "mdast-util-from-markdown";
import { mdxFromMarkdown } from "mdast-util-mdx";
import { mdxjs } from "micromark-extension-mdxjs";

const CONTENT = "src/content";
// Node types linted as one unit.
const PROSE = new Set(["paragraph", "heading"]);
// MDX syntax inside a prose block, blanked before linting.
const SYNTAX = new Set(["mdxTextExpression"]);
const IGNORE_NEXT =
  /^\s*(?:\/\*|<!--)\s*grammar-ignore-next\s*(?:\*\/|-->)\s*$/;

/**
 * @typedef {{ type: string, value?: unknown, children?: Node[],
 *   position?: { start: { offset?: number }, end: { offset?: number } } }} Node
 */

/** @param {Node} node */
const startOf = node => node.position?.start.offset ?? 0;
/** @param {Node} node */
const endOf = node => node.position?.end.offset ?? 0;

/**
 * The prose blocks of a Markdown or MDX file, each as its offset and its
 * source with inline MDX syntax blanked to spaces.
 * @param {string} text
 * @param {boolean} mdx
 * @returns {{ offset: number, source: string, blanks: [number, number][] }[]}
 */
export function proseBlocks(text, mdx) {
  // Front matter is YAML, which an MDX parse would misread; blank it.
  const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, block =>
    block.replace(/[^\n]/g, " ")
  );
  const tree = /** @type {Node} */ (
    mdx
      ? fromMarkdown(body, {
          extensions: [mdxjs()],
          mdastExtensions: [mdxFromMarkdown()],
        })
      : fromMarkdown(body)
  );

  /** @type {ReturnType<typeof blockOf>[]} */
  const blocks = [];
  /** @param {Node} node */
  const visit = node => {
    let skipNext = false;
    for (const child of node.children ?? []) {
      if (skipNext) {
        skipNext = false;
        continue;
      }
      if (
        // A comment, not code: a fence may show the directive as an example.
        (child.type === "html" || child.type === "mdxFlowExpression") &&
        typeof child.value === "string" &&
        IGNORE_NEXT.test(child.value)
      ) {
        skipNext = true;
      } else if (PROSE.has(child.type)) {
        blocks.push(blockOf(body, child));
      } else {
        visit(child);
      }
    }
  };
  visit(tree);
  return blocks;
}

/**
 * @param {string} body
 * @param {Node} node
 */
function blockOf(body, node) {
  const offset = startOf(node);
  let source = body.slice(offset, endOf(node));
  /** @type {[number, number][]} */
  const blanks = [];
  /**
   * @param {number} from
   * @param {number} to
   */
  const blank = (from, to) => {
    const [a, b] = [from - offset, to - offset];
    blanks.push([a, b]);
    const gap = source.slice(a, b).replace(/[^\n]/g, " ");
    source = source.slice(0, a) + gap + source.slice(b);
  };
  /** @param {Node} inner */
  const strip = inner => {
    for (const child of inner.children ?? []) {
      if (SYNTAX.has(child.type)) {
        blank(startOf(child), endOf(child));
      } else if (child.type === "mdxJsxTextElement") {
        const kids = child.children ?? [];
        const first = kids[0];
        const last = kids.at(-1);
        if (first && last) {
          blank(startOf(child), startOf(first));
          blank(endOf(last), endOf(child));
          strip(child);
        } else {
          blank(startOf(child), endOf(child));
        }
      } else {
        strip(child);
      }
    }
  };
  strip(node);
  // A callout marker (rehype-callouts' `> [!note]`) is syntax, not a sentence.
  const marker = /^\[![\w-]+\][-+]?/.exec(source);
  if (marker) {
    blank(offset, offset + marker[0].length);
  }
  // Leading blanks from a stripped tag would read as an indented code block.
  const lead = source.length - source.trimStart().length;
  return {
    offset: offset + lead,
    source: source.slice(lead),
    blanks: blanks.map(
      ([a, b]) => /** @type {[number, number]} */ ([a - lead, b - lead])
    ),
  };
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

/** @param {string} directory */
function contentFiles(directory) {
  return readdirSync(directory, { recursive: true, encoding: "utf8" })
    .filter(path => /\.mdx?$/.test(path))
    .map(path => join(directory, path))
    .sort();
}

export async function makeLinter() {
  const linter = new LocalLinter({ binary });
  await linter.setLintConfig({
    ...(await linter.getLintConfig()),
    SpellCheck: false,
    UseTitleCase: false, // headings are sentence case
  });
  return linter;
}

/**
 * Harper's lints for one file, as file offsets. A lint touching blanked MDX
 * is dropped: the blanks themselves read as runs of extra spaces.
 * @param {LocalLinter} linter
 * @param {string} text
 * @param {boolean} mdx
 */
export async function lintText(linter, text, mdx) {
  const found = [];
  for (const { offset, source, blanks } of proseBlocks(text, mdx)) {
    for (const lint of await linter.lint(source)) {
      const { start, end } = lint.span();
      if (blanks.some(([a, b]) => start < b && a < end)) {
        continue;
      }
      found.push({
        offset: offset + start,
        text: source.slice(start, end),
        kind: lint.lint_kind(),
        message: lint.message(),
      });
    }
  }
  return found;
}

async function main() {
  const linter = await makeLinter();
  const problems = [];
  const files = contentFiles(CONTENT);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const lint of await lintText(linter, text, file.endsWith(".mdx"))) {
      const { line, column } = position(text, lint.offset);
      problems.push(
        `${file}:${String(line)}:${String(column)} ${lint.kind} ${JSON.stringify(lint.text)}: ${lint.message}`
      );
    }
  }

  if (problems.length > 0) {
    console.error(`Grammar problems (${String(problems.length)}):`);
    for (const problem of problems) {
      console.error(`  ${problem}`);
    }
    process.exit(1);
  }
  console.log(`No grammar problems (${String(files.length)} files).`);
}

if (import.meta.main) {
  await main();
}
