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
  entryProblems,
  checkSize,
  attributesOf,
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

test("finds imports in code, not in strings, comments, or other calls", () => {
  const code = [
    'import{a}from"./a.js";',
    'import"./b.mjs";',
    "await import(`./c.js`);",
    "import('../d.js');",
    'import("/e.js");',
    'import("react");',
    "import(`${base}f.js`);",
    "import(name);",
    'Array.from("h");',
    "export const s = \"import './i.js' from 'k'\";",
    '/* from "j" */',
  ].join("\n");
  assert.deepEqual(importsIn(code), [
    "./a.js",
    "./b.mjs",
    "./c.js",
    "../d.js",
    "/e.js",
    "react",
  ]);
});

test("reads attributes in any quoting", () => {
  assert.deepEqual(
    [...attributesOf(`<script  SRC = '/a.js' defer type=module data-x="a'b">`)],
    [
      ["src", "/a.js"],
      ["defer", ""],
      ["type", "module"],
      ["data-x", "a'b"],
    ]
  );
});

test("counts preloads and every island URL, by whole rel tokens", () => {
  const found = assetsIn(`<link rel="preload" as="SCRIPT" href="/p.js">
<link rel="preload" as="style" href="/p.css"><link rel="preload" as="font" href="/f.woff2">
<link rel="alternate STYLESHEET" href="/alt.css"><link rel="stylesheet">
<link rel="nostylesheet" href="/no.css"><link rel="x-preload" as="script" href="/no.js">
<astro-island component-url="/c.js" renderer-url="/r.js" before-hydration-url="/b.js" props-url=""></astro-island>`);
  assert.deepEqual(found.js, ["/p.js", "/c.js", "/r.js", "/b.js"]);
  assert.deepEqual(found.css, ["/p.css", "/alt.css"]);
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
    "_astro/shared.js": 'import"/_astro/root.js";export const x = 1;',
    "_astro/root.js": "export const w = 0;",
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
        { "/search/": { js, reason: "test" } }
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
      assert.match(
        run.stderr,
        /its own limit in PAGE_BUDGETS .*, with a reason, at most 25% above what it uses\. Raise BUDGETS, the limit for every page, only for a change every page carries/
      );
    }
  );
});

/**
 * Runs the CLI on a dist of small pages at the given paths.
 * @param {string[]} pages
 * @param {Record<string, string>} env
 */
function runOnPages(pages, env = {}) {
  let result = { status: /** @type {number | null} */ (null), stderr: "" };
  withDist(Object.fromEntries(pages.map(page => [page, "<p>hi</p>"])), dist => {
    const { status, stderr } = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("check-size.mjs", import.meta.url))],
      {
        cwd: dirname(dist),
        encoding: "utf8",
        env: { ...process.env, INCLUDE_UNPUBLISHED: "", ...env },
      }
    );
    result = { status, stderr };
  });
  return result;
}

test("exits 1 on a page budget its page no longer needs", () => {
  // The real /search/ entry, against a search page that loads nothing.
  const run = runOnPages(["index.html", "search/index.html"]);
  assert.equal(run.status, 1);
  assert.match(
    run.stderr,
    /PAGE_BUDGETS entries to fix \(1\):\n {2}PAGE_BUDGETS\["\/search\/"\]\.js isn't needed: the page uses 0/
  );
});

test("flags an entry for an unbuilt page only with INCLUDE_UNPUBLISHED", () => {
  assert.equal(runOnPages(["index.html"]).status, 0);
  const run = runOnPages(["index.html"], { INCLUDE_UNPUBLISHED: "true" });
  assert.equal(run.status, 1);
  assert.match(
    run.stderr,
    /PAGE_BUDGETS\["\/search\/"\] names a page that isn't built/
  );
});

test("checkSize reports entry problems apart from overages", () => {
  withDist({ "a/index.html": "<p>hi</p>" }, dist => {
    const entries = {
      "/a/": { js: 10, reason: "r" },
      "/gone/": { js: 10, reason: "r" },
    };
    const unneeded =
      'PAGE_BUDGETS["/a/"].js isn\'t needed: the page uses 0, within the site-wide 1; delete it';
    const result = checkSize(dist, { js: 1, css: 1 }, entries);
    assert.deepEqual(result.problems, []);
    assert.deepEqual(result.entryProblems, [unneeded]);
    assert.deepEqual(
      checkSize(dist, { js: 1, css: 1 }, entries, { allPages: true })
        .entryProblems,
      [unneeded, 'PAGE_BUDGETS["/gone/"] names a page that isn\'t built']
    );
  });
});

test("fails on an import it can't follow, instead of skipping it", () => {
  for (const spec of ["react", "https://cdn.example/a.js"]) {
    withDist(
      {
        "_astro/a.js": `import"${spec}";`,
        "index.html": '<script src="/_astro/a.js"></script>',
      },
      dist => {
        assert.throws(
          () => checkSize(dist),
          new RegExp(`/_astro/a\\.js imports ${RegExp.escape(spec)}, which`)
        );
      }
    );
  }
});

test("exits 1 with a hint when dist has no pages", () => {
  withDist({ "_astro/a.js": "" }, dist => {
    const run = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("check-size.mjs", import.meta.url))],
      { cwd: dirname(dist), encoding: "utf8" }
    );
    assert.equal(run.status, 1);
    assert.match(run.stderr, /No pages in dist\//);
  });
});

test("ignores tags in comments and in script, style, and noscript text", () => {
  const found = assetsIn(`<!-- <script src="/c.js"></script> -->
<noscript><link rel="stylesheet" href="/n.css"></noscript>
<SCRIPT>const h = '<script src="/ghost.js"></' + 'script>';</SCRIPT>
<style>/* <link rel="stylesheet" href="/s.css"> */</style>
<script src="/real.js" data-x="a>b"></script>
<!-- <script> --><link rel="stylesheet" href="/a.css">
<script>var s = "<!--";</script ><link rel="stylesheet" href="/b.css"><!-- x -->`);
  assert.deepEqual(found.js, ["/real.js"]);
  assert.deepEqual(found.css, ["/a.css", "/b.css"]);
});

test("names the page and the file when a chunk is missing", () => {
  withDist(
    {
      "_astro/a.js": 'import"./gone.js";',
      "about/index.html": '<script src="/_astro/a.js"></script>',
    },
    dist => {
      assert.throws(
        () => checkSize(dist),
        /^Error: \/about\/: \/_astro\/gone\.js is missing from /
      );
    }
  );
});

test("measures a stylesheet without parsing it as JavaScript", () => {
  const css = ".font-\\[\\'Mona\\_Sans\\'\\]{font-family:'Mona Sans'}";
  withDist(
    {
      "_astro/a.css": css,
      "index.html": '<link rel="stylesheet" href="/_astro/a.css">',
    },
    dist => {
      assert.equal(checkSize(dist).sizes[0]?.css, gz(css));
    }
  );
});

test("names a chunk it can't parse", () => {
  withDist(
    {
      "_astro/a.js": "import {",
      "index.html": '<script src="/_astro/a.js"></script>',
    },
    dist => {
      assert.throws(
        () => checkSize(dist),
        /^Error: \/: \/_astro\/a\.js can't be parsed as JavaScript/
      );
    }
  );
});

/**
 * @param {string} label
 * @param {number} js
 */
const measured = (label, js) => ({
  label,
  js,
  css: 1000,
  budget: { js, css: 1000 },
});

test("a page budget needs a reason", () => {
  assert.deepEqual(
    entryProblems(
      [measured("/a/", 100)],
      { "/a/": { js: 100, reason: " " } },
      { js: 50, css: 500 },
      false
    ),
    ['PAGE_BUDGETS["/a/"] needs a reason']
  );
});

test("a page budget may sit at most 25% above what the page uses", () => {
  assert.deepEqual(
    entryProblems(
      [
        measured("/a/", 100),
        measured("/b/", 100),
        measured("/c/", 101),
        measured("/d/", 101),
      ],
      {
        "/a/": { js: 125, reason: "r" },
        "/b/": { js: 126, css: 1251, reason: "r" },
        "/c/": { js: 126, reason: "r" },
        "/d/": { js: 127, reason: "r" },
      },
      { js: 50, css: 500 },
      false
    ),
    [
      'PAGE_BUDGETS["/b/"].js is 126 bytes, but the page uses 100: lower it to 125 or less',
      'PAGE_BUDGETS["/b/"].css is 1251 bytes, but the page uses 1000: lower it to 1250 or less',
      // 101 × 1.25 is 126.25: round down, not up.
      'PAGE_BUDGETS["/d/"].js is 127 bytes, but the page uses 101: lower it to 126 or less',
    ]
  );
});

test("an entry for a missing page fails only when every page was built", () => {
  const entries = { "/gone/": { js: 1, reason: "r" } };
  const budgets = { js: 50, css: 500 };
  assert.deepEqual(entryProblems([], entries, budgets, false), []);
  assert.deepEqual(entryProblems([], entries, budgets, true), [
    'PAGE_BUDGETS["/gone/"] names a page that isn\'t built',
  ]);
});

test("an entry for a page within the site-wide budget should go", () => {
  assert.deepEqual(
    entryProblems(
      [measured("/a/", 50), measured("/b/", 51)],
      { "/a/": { js: 60, reason: "r" }, "/b/": { js: 60, reason: "r" } },
      { js: 50, css: 500 },
      false
    ),
    [
      'PAGE_BUDGETS["/a/"].js isn\'t needed: the page uses 50, within the site-wide 50; delete it',
    ]
  );
});

test("every PAGE_BUDGETS entry has a reason", () => {
  for (const entry of Object.values(PAGE_BUDGETS)) {
    assert.ok(entry.reason.trim());
  }
});
