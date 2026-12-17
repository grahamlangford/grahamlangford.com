import assert from "node:assert/strict";
import { test } from "node:test";
import { position, proseOf } from "./check-grammar.mjs";

test("blanks front matter, MDX imports and JSX tags but keeps offsets", () => {
  const mdx = [
    "---",
    'title: "x"',
    "---",
    "",
    'import { Image } from "astro:assets";',
    "export const meta = 1;",
    "",
    "Real prose here.",
    "",
    "<Aside",
    '  type="note">',
    "Text inside JSX.",
    "</Aside>",
    '<Image src={a} alt="b" />',
  ].join("\n");
  const prose = proseOf(mdx);
  assert.equal(prose.length, mdx.length);
  assert.deepEqual(
    prose.split("\n").map(line => line.trim()),
    [
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "Real prose here.",
      "",
      "",
      "",
      "Text inside JSX.",
      "",
      "",
    ]
  );
});

test("leaves inline HTML-looking text mid-line alone", () => {
  assert.equal(proseOf("Use a <kbd> key."), "Use a <kbd> key.");
});

test("finds 1-based line and column", () => {
  assert.deepEqual(position("ab\ncd", 0), { line: 1, column: 1 });
  assert.deepEqual(position("ab\ncd", 4), { line: 2, column: 2 });
});
