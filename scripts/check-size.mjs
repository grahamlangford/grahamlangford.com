// Fails when a page's JavaScript or CSS, gzipped, passes its budget. Counts
// what a page loads as it opens: its scripts, stylesheets, islands, and the
// chunks they import, plus inline scripts and styles. Not what loads later on
// demand, like Pagefind's index and UI.
import { readdirSync, readFileSync } from "node:fs";
import { join, posix, relative } from "node:path";
import { gzipSync } from "node:zlib";

// Gzipped bytes, with room above each page today (December 2026: 7.4 kB JS
// at most, 14.1 kB CSS). Raise one on purpose, in the PR that needs it.
export const BUDGETS = { js: 12_000, css: 18_000 };
// Pagefind's UI (27 kB) loads with the search page: 35.7 kB JS in all.
export const PAGE_BUDGETS = { "/search/": { js: 45_000 } };

/**
 * Site paths an opening tag loads as script or stylesheet.
 * @param {string} tag
 * @returns {{ js: string[], css: string[] }}
 */
function urlsInTag(tag) {
  const attr = (/** @type {string} */ name) =>
    new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag)?.[1];
  const present = (/** @type {(string | undefined)[]} */ urls) =>
    urls.filter(url => url !== undefined);
  if (/^<script\b/i.test(tag)) return { js: present([attr("src")]), css: [] };
  if (/^<astro-island\b/i.test(tag)) {
    return {
      js: present([attr("component-url"), attr("renderer-url")]),
      css: [],
    };
  }
  if (!/^<link\b/i.test(tag)) return { js: [], css: [] };
  const rel = attr("rel") ?? "";
  const href = present([attr("href")]);
  return {
    js: /\bmodulepreload\b/i.test(rel) ? href : [],
    css: /\bstylesheet\b/i.test(rel) ? href : [],
  };
}

/**
 * Site paths of the scripts and stylesheets a page loads, and its inline
 * script and style text.
 * @param {string} html
 */
export function assetsIn(html) {
  /** @type {{ js: string[], css: string[], inline: { js: string[], css: string[] } }} */
  const found = { js: [], css: [], inline: { js: [], css: [] } };
  for (const [tag] of html.matchAll(/<[a-z](?:[^>"]|"[^"]*")*>/gi)) {
    const urls = urlsInTag(tag);
    found.js.push(...urls.js);
    found.css.push(...urls.css);
  }
  for (const [, attrs = "", body = ""] of html.matchAll(
    /<script((?:[^>"]|"[^"]*")*)>([\s\S]*?)<\/script[^>]*>/gi
  )) {
    // Data blocks, like JSON-LD, aren't script.
    const data = /\stype="application\/ld\+json"/i.test(attrs);
    if (!data && !/\ssrc\s*=/i.test(attrs) && body.trim()) {
      found.inline.js.push(body);
    }
  }
  for (const [, body = ""] of html.matchAll(
    /<style(?:[^>"]|"[^"]*")*>([\s\S]*?)<\/style[^>]*>/gi
  )) {
    found.inline.css.push(body);
  }
  return found;
}

/**
 * Relative chunks a module imports, statically or by import().
 * @param {string} code
 */
export function importsIn(code) {
  return [
    ...code.matchAll(
      /(?:\bfrom|\bimport)\s*(?:\(\s*)?["'`](\.{1,2}\/[^"'`]+\.js)["'`]/g
    ),
  ].map(([, path = ""]) => path);
}

/**
 * Gzipped bytes of every file reachable from the page's entries, each once.
 * @param {string} dist
 * @param {string[]} entries site paths
 * @param {boolean} followImports
 */
function bytesOf(dist, entries, followImports) {
  const seen = new Set();
  const queue = entries.filter(path => path.startsWith("/"));
  let total = 0;
  while (queue.length > 0) {
    const path = /** @type {string} */ (queue.shift());
    if (seen.has(path)) continue;
    seen.add(path);
    const code = readFileSync(join(dist, path));
    total += gzipSync(code, { level: 9 }).length;
    if (followImports) {
      for (const spec of importsIn(code.toString("utf8"))) {
        queue.push(posix.join(posix.dirname(path), spec));
      }
    }
  }
  return total;
}

/** @param {string[]} texts */
const inlineBytes = texts =>
  texts.reduce((sum, text) => sum + gzipSync(text, { level: 9 }).length, 0);

/**
 * @param {string} label
 * @param {{ js: number, css: number }} size
 * @param {{ js: number, css: number }} budgets
 */
export function overBudget(label, size, budgets) {
  return /** @type {const} */ (["js", "css"]).flatMap(kind =>
    size[kind] > budgets[kind]
      ? [
          `${label}: ${kind.toUpperCase()} is ${String(size[kind])} bytes gzipped, over its ${String(budgets[kind])}-byte budget`,
        ]
      : []
  );
}

/**
 * The URL path a built file is served at.
 * @param {string} file path relative to dist
 */
export function pageLabel(file) {
  const path = `/${file.replaceAll("\\", "/")}`;
  return path.endsWith("/index.html")
    ? path.slice(0, -"index.html".length)
    : path;
}

/**
 * @param {string} dist
 * @param {{ js: number, css: number }} budgets
 * @param {Record<string, Partial<{ js: number, css: number }>>} pageBudgets
 */
export function checkSize(dist, budgets = BUDGETS, pageBudgets = PAGE_BUDGETS) {
  const pages = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith(".html"))
    .map(entry => join(entry.parentPath, entry.name));
  const problems = [];
  /** @type {{ label: string, js: number, css: number, budget: { js: number, css: number } }[]} */
  const sizes = [];
  for (const file of pages) {
    const label = pageLabel(relative(dist, file));
    const assets = assetsIn(readFileSync(file, "utf8"));
    const size = {
      js: bytesOf(dist, assets.js, true) + inlineBytes(assets.inline.js),
      css: bytesOf(dist, assets.css, false) + inlineBytes(assets.inline.css),
    };
    const budget = { ...budgets, ...pageBudgets[label] };
    sizes.push({ label, ...size, budget });
    problems.push(...overBudget(label, size, budget));
  }
  return { sizes, problems };
}

/**
 * The page closest to its budget, for each kind.
 * @param {{ label: string, js: number, css: number, budget: { js: number, css: number } }[]} sizes
 */
export function tightest(sizes) {
  return /** @type {const} */ (["js", "css"]).map(kind => {
    const page = sizes.reduce((a, b) =>
      b[kind] / b.budget[kind] > a[kind] / a.budget[kind] ? b : a
    );
    return `${kind.toUpperCase()} ${String(page[kind])} of ${String(page.budget[kind])} bytes on ${page.label}`;
  });
}

if (import.meta.main) {
  const { sizes, problems } = checkSize("dist");
  if (problems.length > 0) {
    console.error(`Over budget (${String(problems.length)}):`);
    for (const line of problems) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log(
    `Every page within budget (${String(sizes.length)} pages). Closest, gzipped: ${tightest(sizes).join("; ")}.`
  );
}
