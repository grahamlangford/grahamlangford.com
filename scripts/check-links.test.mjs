import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { checkLinks, urlsIn } from "./check-links.mjs";

/** @type {string[]} */
const roots = [];
after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true });
  }
});

/**
 * @param {string} host
 * @param {Record<string, string>} pages
 */
function site(host, pages) {
  const dist = mkdtempSync(join(tmpdir(), "check-links-"));
  roots.push(dist);
  const all = {
    "index.html": `<link rel="canonical" href="https://${host}/">`,
    "about/index.html": "<p>about</p>",
    "logo.png": "",
    ...pages,
  };
  for (const [path, body] of Object.entries(all)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true });
    writeFileSync(join(dist, path), body);
  }
  return dist;
}

/** @param {{ broken: string[] }} result */
const brokenValues = result => result.broken.map(line => line.split(": ")[1]);

test("resolves pages, files, relative links and encoded paths", () => {
  const dist = site("grahamlangford.com", {
    "contact.html": "",
    "my file.png": "",
    "posts/b.html": "",
    "posts/a.html": [
      '<a href="/about">x</a><a href="/about/">y</a><a href="/">h</a>',
      '<a href="/contact">c</a><a href="/contact/">c2</a>',
      '<img src="/logo.png"><img src="/my%20file.png">',
      '<a href="b">rel</a><a href="../about/">up</a><A HREF="/about">u</A>',
    ].join(""),
  });
  // Ten links here, plus the canonical link in index.html.
  assert.deepEqual(checkLinks(dist), { broken: [], checked: 11 });
});

test("does not treat a directory without index.html as a page", () => {
  const dist = site("grahamlangford.com", {
    "posts/a.html": '<a href="/posts/">p</a><a href="/posts">q</a>',
  });
  assert.deepEqual(brokenValues(checkLinks(dist)), ["/posts/", "/posts"]);
});

test("scans only HTML files", () => {
  const dist = site("grahamlangford.com", {
    "feed.xml": '<a href="/not-checked/">x</a>',
  });
  assert.deepEqual(checkLinks(dist).broken, []);
});

test("reports missing pages, files, srcset entries and social images", () => {
  const dist = site("grahamlangford.com", {
    "posts/a.html": [
      '<a href="/posts/missing/">x</a>',
      '<img src="/nope.png">',
      '<img srcset="/a-missing.webp 1x, /logo.png 2x">',
      '<img srcset="/logo.png 1x, /b-missing.webp 2x">',
      '<meta property="og:image" content="https://grahamlangford.com/og.png">',
      '<meta name="twitter:image" content="https://grahamlangford.com/tw.png">',
      '<video poster="/poster.jpg"></video>',
    ].join(""),
  });
  assert.deepEqual(brokenValues(checkLinks(dist)), [
    "/posts/missing/",
    "/nope.png",
    "/a-missing.webp",
    "/b-missing.webp",
    "https://grahamlangford.com/og.png",
    "https://grahamlangford.com/tw.png",
    "/poster.jpg",
  ]);
});

test("ignores HTML shown as text, non-image content and external links", () => {
  const dist = site("grahamlangford.com", {
    "posts/a.html": [
      '<code>&#x3C;img src="diagram.png"></code>',
      '<meta name="description" content="/not-a-link">',
      '<a href="https://example.com/x">e</a><a href="mailto:a@b.c">m</a>',
    ].join(""),
  });
  assert.deepEqual(checkLinks(dist).broken, []);
});

test("reads attributes after a quoted '>' in the same tag", () => {
  assert.deepEqual([...urlsIn('<a title="a > b" href="/x">')], ["/x"]);
});

test("reports bad encoding and unparseable URLs instead of throwing", () => {
  const dist = site("grahamlangford.com", {
    "posts/a.html":
      '<a href="/100%">p</a><a href="https://grahamlangford.com:99999/x">q</a>',
  });
  assert.deepEqual(brokenValues(checkLinks(dist)), [
    "/100% (invalid URL encoding)",
    "https://grahamlangford.com:99999/x (unparseable URL)",
  ]);
});

for (const host of ["grahamlangford.com", "www.grahamlangford.com"]) {
  test(`treats apex and www as one site when the canonical host is ${host}`, () => {
    const dist = site(host, {
      "posts/a.html":
        '<a href="/gone/">r</a><a href="https://www.grahamlangford.com/gone2/">w</a><a href="https://grahamlangford.com/gone3/">a</a>',
    });
    assert.deepEqual(brokenValues(checkLinks(dist)), [
      "/gone/",
      "https://www.grahamlangford.com/gone2/",
      "https://grahamlangford.com/gone3/",
    ]);
  });
}

test("fails loudly when index.html has no canonical link", () => {
  const dist = site("grahamlangford.com", {
    "index.html": "<p>no canonical</p>",
  });
  assert.throws(() => checkLinks(dist), /no canonical link/);
});
