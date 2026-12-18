// Counts the scripts and stylesheets a page names, and what they import by a literal
// path; an import() of a run-time path (Pagefind's pagefind.js) and fetches aren't.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";
import { init, parse } from "es-module-lexer";
import { inlineScripts } from "./write-headers.mjs";

await init();

// Room above each page today (December 2026: 7.4 kB JS at most, 14.1 kB CSS).
const BUDGETS = { js: 12_000, css: 18_000 };
// Pagefind's UI (27 kB) loads with the search page: 35.7 kB JS in all.
export const PAGE_BUDGETS = { "/search/": { js: 45_000 } };

/** @typedef {{ js: number, css: number }} Sizes */
/** @typedef {Sizes & { label: string, budget: Sizes }} PageSize */

/**
 * An opening tag's attributes, lowercased names to values, in any quoting.
 * @param {string} tag
 */
export function attributesOf(tag) {
  /** @type {Map<string, string>} */
  const attrs = new Map();
  for (const [, name = "", double, single, bare] of tag.matchAll(
    /\s([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
  )) {
    attrs.set(name.toLowerCase(), double ?? single ?? bare ?? "");
  }
  return attrs;
}

/**
 * Whether a <link> loads script or style as the page opens.
 * @param {string} rel space-padded, lowercased
 * @param {string | undefined} as
 */
function linkKind(rel, as) {
  const preload = rel.includes(" preload ");
  if (rel.includes(" modulepreload ") || (preload && as === "script")) {
    return "js";
  }
  if (rel.includes(" stylesheet ") || (preload && as === "style")) {
    return "css";
  }
  return undefined;
}

/**
 * URLs of the scripts and stylesheets a page loads, and its inline script and
 * style text.
 * @param {string} html
 */
export function assetsIn(html) {
  /** @type {{ js: string[], css: string[], inline: { js: string[], css: string[] } }} */
  const found = { js: [], css: [], inline: { js: [], css: [] } };
  // Tags in comments, and text in raw-text elements, don't load anything. One
  // pass, left to right, so "<!--" in a script or "<script>" in a comment stays put.
  const markup = html.replace(
    /<!--[\s\S]*?-->|(<(script|style|noscript)\b(?:[^>"]|"[^"]*")*>)[\s\S]*?(<\/\2[^>]*>)/gi,
    (_match, open = "", _name, close = "") => `${String(open)}${String(close)}`
  );
  for (const [tag] of markup.matchAll(/<[a-z](?:[^>"]|"[^"]*")*>/gi)) {
    const attrs = attributesOf(tag);
    const rel = ` ${attrs.get("rel") ?? ""} `.toLowerCase();
    const as = attrs.get("as")?.toLowerCase();
    const href = attrs.get("href");
    if (/^<script\b/i.test(tag)) {
      const src = attrs.get("src");
      if (src) found.js.push(src);
    } else if (/^<astro-island\b/i.test(tag)) {
      // component-url, renderer-url, before-hydration-url, and any to come.
      for (const [name, url] of attrs) {
        if (name.endsWith("-url") && url) found.js.push(url);
      }
    } else if (/^<link\b/i.test(tag) && href) {
      const kind = linkKind(rel, as);
      if (kind) found[kind].push(href);
    }
  }
  found.inline.js = inlineScripts(html).map(({ body }) => body);
  for (const [, body = ""] of html.matchAll(
    /<style(?:[^>"]|"[^"]*")*>([\s\S]*?)<\/style[^>]*>/gi
  )) {
    found.inline.css.push(body);
  }
  return found;
}

/**
 * What a module imports, statically or by import(), as written. Skips an
 * import() of a value built at run time, like Pagefind's `${base}pagefind.js`.
 * @param {string} code
 */
export function importsIn(code) {
  const [imports] = parse(code);
  return imports.flatMap(entry =>
    entry.type === "dynamic" && entry.glob ? [] : (entry.specifier ?? [])
  );
}

/**
 * The site path a URL on a page points to. Throws on an absolute URL, which
 * this check can't measure.
 * @param {string} url
 * @param {string} page the page's own path
 */
export function sitePath(url, page) {
  const resolved = new URL(url, `https://site${page}`);
  if (resolved.origin !== "https://site") {
    throw new Error(`${page} loads ${url} from another site`);
  }
  return resolved.pathname;
}

/**
 * The site paths a JavaScript file imports; none for CSS, which the JS lexer
 * can't parse.
 * @param {string} path
 * @param {string} code
 */
function jsImports(path, code) {
  if (!/\.m?js$/.test(path)) return [];
  let specs;
  try {
    specs = importsIn(code);
  } catch (error) {
    throw new Error(`${path} can't be parsed as JavaScript`, { cause: error });
  }
  return specs.map(spec => {
    if (/^\.{0,2}\//.test(spec)) return sitePath(spec, path);
    throw new Error(`${path} imports ${spec}, which this check can't follow`);
  });
}

/**
 * Reads, gzips, and finds the imports of each file once, across all pages.
 * @param {string} dist
 */
function fileCache(dist) {
  /** @type {Map<string, { bytes: number, imports: string[] }>} */
  const files = new Map();
  return (/** @type {string} */ path) => {
    let file = files.get(path);
    if (!file) {
      let code;
      try {
        code = readFileSync(join(dist, path));
      } catch (error) {
        throw new Error(`${path} is missing from ${dist}`, { cause: error });
      }
      file = {
        bytes: gzipSync(code, { level: 9 }).length,
        imports: jsImports(path, code.toString("utf8")),
      };
      files.set(path, file);
    }
    return file;
  };
}

/**
 * Gzipped bytes of every file reachable from the entries, each once.
 * @param {ReturnType<typeof fileCache>} read
 * @param {string[]} entries site paths
 */
function bytesOf(read, entries) {
  const seen = new Set(entries);
  let total = 0;
  // A Set iterates over what's added during the loop, so this walks the graph.
  for (const path of seen) {
    const file = read(path);
    total += file.bytes;
    for (const next of file.imports) seen.add(next);
  }
  return total;
}

/** @param {string[]} texts */
const inlineBytes = texts =>
  texts.reduce((sum, text) => sum + gzipSync(text, { level: 9 }).length, 0);

/**
 * @param {string} label
 * @param {Sizes} size
 * @param {Sizes} budgets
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
 * @param {Sizes} budgets
 * @param {Record<string, Partial<Sizes>>} pageBudgets
 */
export function checkSize(dist, budgets = BUDGETS, pageBudgets = PAGE_BUDGETS) {
  const read = fileCache(dist);
  const problems = [];
  /** @type {PageSize[]} */
  const sizes = [];
  for (const entry of readdirSync(dist, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !entry.name.endsWith(".html")) continue;
    const file = join(entry.parentPath, entry.name);
    const label = pageLabel(relative(dist, file));
    const assets = assetsIn(readFileSync(file, "utf8"));
    const paths = (/** @type {string[]} */ urls) =>
      urls.map(url => sitePath(url, label));
    let size;
    try {
      size = {
        js: bytesOf(read, paths(assets.js)) + inlineBytes(assets.inline.js),
        css: bytesOf(read, paths(assets.css)) + inlineBytes(assets.inline.css),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${label}: ${message}`, { cause: error });
    }
    const budget = { ...budgets, ...pageBudgets[label] };
    sizes.push({ label, ...size, budget });
    problems.push(...overBudget(label, size, budget));
  }
  return { sizes, problems };
}

/**
 * The page closest to its budget, for each kind.
 * @param {PageSize[]} sizes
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
  if (sizes.length === 0) {
    console.error("No pages in dist/. Run pnpm build first.");
    process.exit(1);
  }
  if (problems.length > 0) {
    console.error(`Over budget (${String(problems.length)}):`);
    for (const line of problems) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log(
    `Every page within budget (${String(sizes.length)} pages). Closest, gzipped: ${tightest(sizes).join("; ")}.`
  );
}
