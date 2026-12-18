import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import {
  assetsIn,
  checkSize,
  importsIn,
  overBudget,
  PAGE_BUDGETS,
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

test("names the page closest to its budget, not the biggest", () => {
  assert.deepEqual(
    tightest([
      { label: "/a/", js: 200, css: 90, budget: { js: 210, css: 100 } },
      { label: "/b/", js: 300, css: 95, budget: { js: 1000, css: 1000 } },
    ]),
    ["JS 200 of 210 bytes on /a/", "CSS 90 of 100 bytes on /a/"]
  );
});

const gz = (/** @type {string} */ text) => gzipSync(text, { level: 9 }).length;

/**
 * A built site in a temp directory, removed after the callback.
 * @param {Record<string, string>} files paths relative to dist
 * @param {(dist: string) => void} callback
 */
function withDist(files, callback) {
  const root = mkdtempSync(join(tmpdir(), "size-"));
  const dist = join(root, "dist");
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dist, path)), { recursive: true });
      writeFileSync(join(dist, path), text);
    }
    callback(dist);
  } finally {
    rmSync(root, { recursive: true });
  }
}

test("adds every chunk and inline block a page reaches, each chunk once", () => {
  const chunks = {
    "_astro/entry.js": 'import"./shared.js";import(`./lazy.js`);',
    "_astro/lazy.js": 'import"./deep/leaf.js";export const y = 2;',
    "_astro/deep/leaf.js": 'import"../shared.js";export const z = 3;',
    "_astro/shared.js": "export const x = 1;",
    "_astro/island.js": 'import"./shared.js";export default 1;',
    "posts/x/renderer.js": "export default 2;",
  };
  const inline = ["let a = 1;", "let b = 2;"]; // as written in the page
  const style = "p{color:red}";
  // A nested page, with page-relative URLs, and an island beside the script.
  const page = `<script type="module" src="../../_astro/entry.js"></script>
<astro-island component-url="../../_astro/island.js" renderer-url="./renderer.js"></astro-island>
<link rel="stylesheet" href="../../_astro/a.css">
<script>let a = 1;</script><script>let b = 2;</script><style>${style}</style>`;
  withDist(
    { ...chunks, "_astro/a.css": "p{}", "posts/x/index.html": page },
    dist => {
      const { sizes, problems } = checkSize(
        dist,
        { js: 100_000, css: 100_000 },
        {}
      );
      assert.deepEqual(sizes, [
        {
          label: "/posts/x/",
          js:
            Object.values(chunks).reduce((sum, code) => sum + gz(code), 0) +
            inline.reduce((sum, code) => sum + gz(code), 0),
          css: gz("p{}") + gz(style),
          budget: { js: 100_000, css: 100_000 },
        },
      ]);
      assert.deepEqual(problems, []);
    }
  );
});

test("a page budget overrides only the kinds it names", () => {
  const css = "p{color:red}".repeat(50);
  withDist(
    {
      "_astro/a.js": "export const x = 1;",
      "_astro/a.css": css,
      "index.html":
        '<script type="module" src="/_astro/a.js"></script><link rel="stylesheet" href="/_astro/a.css">',
      "search/index.html":
        '<script type="module" src="/_astro/a.js"></script><link rel="stylesheet" href="/_astro/a.css">',
    },
    dist => {
      const js = gz("export const x = 1;");
      const { problems } = checkSize(
        dist,
        { js: js - 1, css: gz(css) - 1 },
        { "/search/": { js } }
      );
      assert.deepEqual(problems.sort(), [
        `/: CSS is ${String(gz(css))} bytes gzipped, over its ${String(gz(css) - 1)}-byte budget`,
        `/: JS is ${String(js)} bytes gzipped, over its ${String(js - 1)}-byte budget`,
        `/search/: CSS is ${String(gz(css))} bytes gzipped, over its ${String(gz(css) - 1)}-byte budget`,
      ]);
    }
  );
});

test("the search page's budget is keyed by the label it gets", () => {
  assert.ok(Object.hasOwn(PAGE_BUDGETS, pageLabel("search/index.html")));
});

test("exits 1 and names the page when one is over budget", () => {
  const big = Array.from(
    { length: 4000 },
    (_, i) => `let v${String(i)} = ${String(i * 7919)};`
  ).join("");
  withDist(
    {
      "_astro/big.js": big,
      "index.html": '<script src="/_astro/big.js"></script>',
    },
    dist => {
      const run = spawnSync(
        process.execPath,
        [fileURLToPath(new URL("check-size.mjs", import.meta.url))],
        {
          cwd: dirname(dist),
          encoding: "utf8",
        }
      );
      assert.equal(run.status, 1);
      assert.match(
        run.stderr,
        /Over budget \(1\):\n {2}\/: JS is \d+ bytes gzipped/
      );
    }
  );
});
