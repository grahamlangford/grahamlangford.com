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
// Each prose block is linted on its own; these hold no prose of their own.
const PROSE = new Set(["paragraph", "heading", "tableCell"]);
// MDX syntax inside a prose block, blanked before linting.
const SYNTAX = new Set(["mdxTextExpression", "mdxjsEsm", "mdxFlowExpression"]);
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
 * source with inline MDX syntax blanked to spaces. A block right after a
 * `{/* grammar-ignore-next *\/}` (MDX) or `<!-- grammar-ignore-next -->`
 * comment is skipped.
 * @param {string} text
 * @param {boolean} mdx
 * @returns {{ offset: number, source: string }[]}
 */
export function proseBlocks(text, mdx) {
  // Front matter is YAML, which an MDX parse would misread; blank it.
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, block =>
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

  /** @type {{ offset: number, source: string }[]} */
  const blocks = [];
  /** @param {Node} node */
  const visit = node => {
    let skipNext = false;
    for (const child of node.children ?? []) {
      if (skipNext) {
        skipNext = false;
        continue;
      }
      if (typeof child.value === "string" && IGNORE_NEXT.test(child.value)) {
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
  /** @param {number} from @param {number} to */
  const blank = (from, to) => {
    const [a, b] = [from - offset, to - offset];
    const gap = source.slice(a, b).replace(/[^\n]/g, " ");
    source = source.slice(0, a) + gap + source.slice(b);
  };
  /** @param {Node} inner */
  const strip = inner => {
    for (const child of inner.children ?? []) {
      if (SYNTAX.has(child.type)) {
        blank(startOf(child), endOf(child));
      } else if (child.type === "mdxJsxTextElement") {
        // Keep the element's text; blank its opening and closing tags.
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
  // Leading blanks from a stripped tag would read as an indented code block.
  const lead = source.length - source.trimStart().length;
  return { offset: offset + lead, source: source.slice(lead) };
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
  const linter = new LocalLinter({ binary });
  await linter.setLintConfig({
    ...(await linter.getLintConfig()),
    SpellCheck: false, // codespell checks spelling
    OxfordComma: false, // house style leaves it out
  });

  const problems = [];
  const files = contentFiles(CONTENT);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const { offset, source } of proseBlocks(text, file.endsWith(".mdx"))) {
      for (const lint of await linter.lint(source)) {
        const { start, end } = lint.span();
        const { line, column } = position(text, offset + start);
        const found = JSON.stringify(source.slice(start, end));
        problems.push(
          `${file}:${String(line)}:${String(column)} ${lint.lint_kind()} ${found}: ${lint.message()}`
        );
      }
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
