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
  "This are skipped.",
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
