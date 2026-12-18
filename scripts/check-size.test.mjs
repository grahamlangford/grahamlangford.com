import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import {
  assetsIn,
  checkSize,
  importsIn,
  overBudget,
  pageLabel,
  sitePath,
  tightest,
} from "./check-size.mjs";

test("finds scripts, stylesheets, module preloads, and islands", () => {
  const html = `<link rel="stylesheet" href="/a.css"><link rel="icon" href="/i.png">
<link rel="modulepreload" href="/m.js"><script type="module" src="/s.js"></script>
<astro-island component-url="/c.js" renderer-url="/r.js"></astro-island>`;
  const found = assetsIn(html);
  assert.deepEqual(found.css, ["/a.css"]);
  assert.deepEqual(found.js, ["/m.js", "/s.js", "/c.js", "/r.js"]);
});

test("counts inline scripts and styles, not data blocks", () => {
  const html = `<script>let a = 1;</script><script type="application/ld+json">{}</script>
<script type="text/template"><p></p></script>
<script src="/s.js"></script><style>p{color:red}</style>`;
  const { inline } = assetsIn(html);
  assert.deepEqual(inline.js, ["let a = 1;"]);
  assert.deepEqual(inline.css, ["p{color:red}"]);
});

test("follows static, bare, and dynamic relative imports, in any quotes", () => {
  const code =
    'import{a}from"./a.js";import"./b.js";await import(`./c.js`);import("../d.js");import("https://x/e.js")';
  assert.deepEqual(importsIn(code), ["./a.js", "./b.js", "./c.js", "../d.js"]);
});

test("resolves a page's URLs to site paths, and refuses other sites", () => {
  assert.equal(sitePath("/_astro/a.js", "/posts/x/"), "/_astro/a.js");
  assert.equal(sitePath("../a.js", "/posts/x/"), "/posts/a.js");
  assert.throws(
    () => sitePath("https://cdn.example/a.js", "/posts/x/"),
    /\/posts\/x\/ loads https:\/\/cdn\.example\/a\.js from another site/
  );
});

test("labels a page by the path it's served at", () => {
  assert.equal(pageLabel("index.html"), "/");
  assert.equal(pageLabel("about/index.html"), "/about/");
  assert.equal(pageLabel("404.html"), "/404.html");
});

test("reports each kind over its budget, and not one at it", () => {
  assert.deepEqual(overBudget("/a/", { js: 10, css: 5 }, { js: 10, css: 4 }), [
    "/a/: CSS is 5 bytes gzipped, over its 4-byte budget",
  ]);
});

test("names the page closest to its budget", () => {
  const budget = { js: 100, css: 100 };
  assert.deepEqual(
    tightest([
      { label: "/a/", js: 50, css: 90, budget },
      { label: "/b/", js: 300, css: 10, budget: { js: 400, css: 100 } },
    ]),
    ["JS 300 of 400 bytes on /b/", "CSS 90 of 100 bytes on /a/"]
  );
});

test("adds every chunk a page reaches once, with page budgets", () => {
  const dist = mkdtempSync(join(tmpdir(), "size-"));
  try {
    mkdirSync(join(dist, "_astro"));
    mkdirSync(join(dist, "search"));
    const shared = "export const x = 1;";
    const entry = 'import"./shared.js";import(`./lazy.js`);';
    const lazy = 'import"./shared.js";export const y = 2;';
    writeFileSync(join(dist, "_astro/shared.js"), shared);
    writeFileSync(join(dist, "_astro/entry.js"), entry);
    writeFileSync(join(dist, "_astro/lazy.js"), lazy);
    writeFileSync(join(dist, "_astro/a.css"), "p{}");
    const page =
      '<script type="module" src="/_astro/entry.js"></script><link rel="stylesheet" href="/_astro/a.css">';
    writeFileSync(join(dist, "index.html"), page);
    writeFileSync(join(dist, "search/index.html"), page);
    const gz = (/** @type {string} */ text) =>
      gzipSync(text, { level: 9 }).length;
    const jsTotal = gz(shared) + gz(entry) + gz(lazy);
    const { sizes, problems } = checkSize(
      dist,
      { js: jsTotal - 1, css: 100 },
      { "/search/": { js: jsTotal } }
    );
    assert.deepEqual(
      sizes
        .map(({ label, js, css }) => ({ label, js, css }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      [
        { label: "/", js: jsTotal, css: gz("p{}") },
        { label: "/search/", js: jsTotal, css: gz("p{}") },
      ]
    );
    assert.deepEqual(problems, [
      `/: JS is ${String(jsTotal)} bytes gzipped, over its ${String(jsTotal - 1)}-byte budget`,
    ]);
  } finally {
    rmSync(dist, { recursive: true });
  }
});
