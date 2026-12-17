import assert from "node:assert/strict";
import { test } from "node:test";
import {
  lintText,
  makeLinter,
  position,
  proseBlocks,
} from "./check-grammar.mjs";

const MDX = [
  "---",
  'title: "{not an expression}"',
  "---",
  "",
  'import { Image } from "astro:assets";',
  "",
  "Real prose with {1 + 1} and <Kbd>Enter</Kbd>.",
  "",
  "<Aside>Text inside JSX.</Aside>",
  "",
  "<Kbd>{key}</Kbd> then <Br /> press Enter.",
  "",
  '<Image src={a} alt="b" />',
  "",
  "{/* grammar-ignore-next */}",
  "Go to to the shop.",
  "",
  "## A heading 🧑‍💻 with {x} after",
].join("\n");

test("lints prose blocks, with MDX syntax blanked in place", () => {
  const blocks = proseBlocks(MDX, true);
  assert.deepEqual(
    blocks.map(({ source }) => source.replace(/ +/g, " ").trim()),
    [
      "Real prose with and Enter .",
      "Text inside JSX.",
      "then press Enter.",
      "## A heading 🧑‍💻 with after",
    ]
  );
  for (const { offset, source } of blocks) {
    // Blanking only turns characters into spaces, so every other character
    // must sit at the same place in the file.
    const original = MDX.slice(offset, offset + source.length);
    for (let i = 0; i < source.length; i++) {
      if (source.charAt(i) !== " ") {
        assert.equal(
          source.charAt(i),
          original.charAt(i),
          `offset ${String(offset)}`
        );
      }
    }
    assert.doesNotMatch(source, /^\s/, "no leading blanks");
  }
});

test("honours the ignore comment in plain Markdown", () => {
  const md =
    "One.\n\n<!-- grammar-ignore-next -->\nGo to to the shop.\n\nTwo.\n";
  assert.deepEqual(
    proseBlocks(md, false).map(({ source }) => source),
    ["One.", "Two."]
  );
});

test("finds 1-based line and column", () => {
  assert.deepEqual(position("ab\ncd", 0), { line: 1, column: 1 });
  assert.deepEqual(position("ab\ncd", 4), { line: 2, column: 2 });
});

test("blanked MDX causes no lints, and real errors beside it still count", async () => {
  const linter = await makeLinter();
  assert.deepEqual(await lintText(linter, MDX, true), []);
  const text = "Intro.\n\n<Kbd>Enter</Kbd> to to save {n} files.\n";
  const lints = await lintText(linter, text, true);
  assert.deepEqual(
    lints.map(lint => [lint.offset, lint.text]),
    [[text.indexOf("to to"), "to to"]]
  );
});

test("follows house style (Oxford comma, sentence-case headings), and keeps errors that abut blanked MDX", async () => {
  const linter = await makeLinter();
  assert.deepEqual(
    await lintText(linter, "We packed apples, oranges, and pears.\n", false),
    []
  );
  const missing = await lintText(
    linter,
    "We packed apples, oranges and pears.\n",
    false
  );
  assert.deepEqual(
    missing.map(lint => lint.text),
    ["oranges"]
  );
  const heading = "## Why I started it\n";
  assert.deepEqual(await lintText(linter, heading, false), []);
  const abutting = "Intro.\n\nPlease save to to{n} now.\n";
  assert.deepEqual(
    (await lintText(linter, abutting, true)).map(lint => lint.text),
    ["to to"]
  );
});

test("reads front matter with CRLF line endings", () => {
  const crlf = MDX.replace(/\n/g, "\r\n");
  assert.equal(proseBlocks(crlf, true).length, proseBlocks(MDX, true).length);
});

test("a comment with more than the directive skips nothing", () => {
  const md = "One.\n\n<!-- grammar-ignore-next --> trailing\n\nTwo.\n";
  assert.deepEqual(
    proseBlocks(md, false).map(({ source }) => source),
    ["One.", "Two."]
  );
});

test("a directive shown in a code fence skips nothing", async () => {
  const md =
    "Use:\n\n```md\n<!-- grammar-ignore-next -->\n```\n\nGo to to the shop.\n";
  const lints = await lintText(await makeLinter(), md, false);
  assert.deepEqual(
    lints.map(lint => lint.text),
    ["to to"]
  );
});

test("checks prose inside lists, quotes, and block-level JSX", () => {
  const mdx = "> Quoted.\n\n- Listed.\n\n<Aside>\n  Inside.\n</Aside>\n";
  assert.deepEqual(
    proseBlocks(mdx, true).map(({ source }) => source.trim()),
    ["Quoted.", "Listed.", "Inside."]
  );
});

test("the directive skips the very next block, whatever it is", () => {
  const fence = "<!-- grammar-ignore-next -->\n\n```js\ncode\n```\n\nKept.\n";
  assert.deepEqual(
    proseBlocks(fence, false).map(({ source }) => source),
    ["Kept."]
  );
  const list = "<!-- grammar-ignore-next -->\n\n- Skipped.\n";
  assert.deepEqual(proseBlocks(list, false), []);
});

test("a callout marker isn't linted as a sentence", async () => {
  const linter = await makeLinter();
  for (const md of [
    "> [!note]\n> Body text here.\n",
    "> [!tip]- Use the flag.\n",
  ]) {
    assert.deepEqual(await lintText(linter, md, false), [], md);
  }
});
