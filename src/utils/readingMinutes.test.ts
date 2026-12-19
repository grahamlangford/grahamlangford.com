import assert from "node:assert/strict";
import { test } from "node:test";

import { readingMinutes } from "./readingMinutes.ts";

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");

void test("rounds up to whole minutes at 230 words a minute", () => {
  assert.equal(readingMinutes(words(230)), 1);
  assert.equal(readingMinutes(words(231)), 2);
  assert.equal(readingMinutes(words(1150)), 5);
});

void test("is at least one minute", () => {
  assert.equal(readingMinutes(""), 1);
});

void test("keeps the words after a < in code or prose", () => {
  // if, (a, b), for, i<n;), x, y
  const code = (n: number) => `if (a < b) for (; i<n;) ${words(n)}\n x => y`;
  assert.equal(readingMinutes(code(223)), 1);
  assert.equal(readingMinutes(code(224)), 2);
});

void test("ends a tag at its own line", () => {
  // if, x, <b, y, z
  const text = (n: number) => `if x <b ${words(n)}\n y > z`;
  assert.equal(readingMinutes(text(225)), 1);
  assert.equal(readingMinutes(text(226)), 2);
});

void test("needs a tag name to end at a space, / or >", () => {
  // for, i<n;), x, y
  const code = (n: number) => `for (; i<n;) ${words(n)} x => y`;
  assert.equal(readingMinutes(code(226)), 1);
  assert.equal(readingMinutes(code(227)), 2);
});

void test("skips HTML and MDX comments, and nothing between them", () => {
  const body = (n: number) =>
    `<!-- not\nread -->${words(n)}<!-- b -->{/* nor\nthis */} word {/* d */}`;
  assert.equal(readingMinutes(body(229)), 1);
  assert.equal(readingMinutes(body(230)), 2);
});

void test("skips Markdown and MDX syntax that isn't read", () => {
  const body = [
    'import Demo from "@/components/react/Demo";',
    "## Heading",
    '- a [link](https://example.com/a "ignored title words") here',
    "日本語",
    '<Demo client:visible title="ignored words here" />',
    "---",
  ].join("\n");
  // Heading, a, link, here, 日本語
  assert.equal(readingMinutes(`${body}\n${words(225)}`), 1);
  assert.equal(readingMinutes(`${body}\n${words(226)}`), 2);
});
