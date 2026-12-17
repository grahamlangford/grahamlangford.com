import assert from "node:assert/strict";
import { test } from "node:test";
import { position, proseBlocks } from "./check-grammar.mjs";

const MDX = [
  "---",
  'title: "{not an expression}"',
  "---",
  "",
  'import { Image } from "astro:assets";',
  "",
  "Real prose with {1 + 1} and <Kbd>Ctrl</Kbd>.",
  "",
  "<Aside>Text inside JSX.</Aside>",
  "",
  '<Image src={a} alt="b" />',
  "",
  "{/* grammar-ignore-next */}",
  "This are skipped.",
  "",
  "## A heading 🧑‍💻 with {x} after",
].join("\n");

test("lints prose blocks, with MDX syntax blanked in place", () => {
  const blocks = proseBlocks(MDX, true);
  assert.deepEqual(
    blocks.map(({ source }) => source.replace(/ +/g, " ").trim()),
    [
      "Real prose with and Ctrl .",
      "Text inside JSX.",
      "## A heading 🧑‍💻 with after",
    ]
  );
  for (const { offset, source } of blocks) {
    const original = MDX.slice(offset, offset + source.length);
    assert.equal(source.length, original.length, "offsets still match");
    // Indented text is a code block to Harper, so it would go unchecked.
    assert.doesNotMatch(source, /^\s/, "no leading blanks");
  }
});

test("honours the ignore comment in plain Markdown", () => {
  const md =
    "One.\n\n<!-- grammar-ignore-next -->\nThis are skipped.\n\nTwo.\n";
  assert.deepEqual(
    proseBlocks(md, false).map(({ source }) => source),
    ["One.", "Two."]
  );
});

test("finds 1-based line and column", () => {
  assert.deepEqual(position("ab\ncd", 0), { line: 1, column: 1 });
  assert.deepEqual(position("ab\ncd", 4), { line: 2, column: 2 });
});
