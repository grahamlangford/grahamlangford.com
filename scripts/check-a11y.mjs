// Runs axe on the built site in Chrome, in both themes, after the page's
// scripts have run, so it sees contrast and the UI they add. Responses get the
// CSP from dist/_headers (`astro preview` ignores it); anything blocked fails.
import { globSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { preview } from "astro";
import { chromium } from "playwright-core";
import { cspFrom } from "./write-headers.mjs";

// wcag2aaa adds axe's three AAA rules: enhanced contrast, link purpose, meta refresh.
const TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
  "wcag2aaa",
];
// Must match the posts loader's glob in src/content.config.ts.
export const POSTS_GLOB = "**/[^_]*.{md,mdx}";
const THEMES = /** @type {const} */ (["light", "dark"]);

/** @typedef {Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"][number]} Violation */
/** @typedef {{ directive: string, blocked: string, source: string }} Blocked */
/** @typedef {{ __cspBlocked: Blocked[] }} BlockedStore */

/**
 * Site paths from a sitemap, plus a missing page to render the 404.
 * @param {string} xml
 */
export function pagesFromSitemap(xml) {
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    ([, loc = ""]) => new URL(loc).pathname
  );
  return [...paths, "/this-page-does-not-exist/"];
}

/**
 * Why the run can't vouch for unpublished posts, or null if it can. Only
 * checked with INCLUDE_UNPUBLISHED, when every post should have been built.
 * @param {string | undefined} flag INCLUDE_UNPUBLISHED
 * @param {number} posts
 * @param {number} built
 */
export function coverageError(flag, posts, built) {
  if (flag !== "true" || built >= posts) return null;
  return `${String(posts)} posts, ${String(built)} built: unpublished posts weren't checked.`;
}

/**
 * Post pages in the sitemap: /posts/ and its numbered list pages aren't posts.
 * @param {string[]} paths
 */
export function builtPosts(paths) {
  return paths.filter(
    path => /^\/posts\/.+\/$/.test(path) && !/^\/posts\/\d+\/$/.test(path)
  ).length;
}

/**
 * One line per affected element, so a failure says where to look.
 * @param {string} label
 * @param {Violation[]} violations
 */
export function formatViolations(label, violations) {
  return violations.flatMap(violation =>
    violation.nodes.map(
      node =>
        `${label}: ${violation.id} (${violation.impact ?? "unknown"}) at ${node.target.join(" ")}: ${violation.help}`
    )
  );
}

/**
 * @param {string} label
 * @param {Blocked[]} blocked
 */
export function formatBlocked(label, blocked) {
  return blocked.map(
    ({ directive, blocked: what, source }) =>
      `${label}: CSP ${directive} blocked ${what}${source ? ` (${source})` : ""}`
  );
}

/**
 * Gives pages the policy and records what it blocks, for takeBlocked().
 * @param {import("playwright-core").BrowserContext} context
 * @param {string} csp
 */
async function applyCsp(context, csp) {
  // Every response, as in production: Pagefind's worker takes its policy from
  // its own script's response, not the page's.
  await context.route("**/*", async route => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "content-security-policy": csp },
    });
  });
  await context.addInitScript(() => {
    const store = /** @type {BlockedStore} */ (/** @type {unknown} */ (window));
    store.__cspBlocked = [];
    document.addEventListener("securitypolicyviolation", event => {
      store.__cspBlocked.push({
        directive: event.effectiveDirective,
        blocked: event.blockedURI,
        source: event.sourceFile
          ? `${event.sourceFile}:${String(event.lineNumber)}`
          : "",
      });
    });
  });
}

/** @param {import("playwright-core").Page} page */
async function takeBlocked(page) {
  const fromPage = await page.evaluate(() =>
    /** @type {BlockedStore} */ (
      /** @type {unknown} */ (window)
    ).__cspBlocked.splice(0)
  );
  return [...fromPage, ...(logged.get(page)?.splice(0) ?? [])];
}

// Pagefind compiles WebAssembly in a worker, out of reach of the page's
// listener; its CompileError reaches the console.
/** @type {WeakMap<import("playwright-core").Page, Blocked[]>} */
const logged = new WeakMap();

/** @param {import("playwright-core").Page} page */
function watchConsole(page) {
  /** @type {Blocked[]} */
  const found = [];
  logged.set(page, found);
  page.on("console", message => {
    const text = message.text();
    if (message.type() === "error" && /Content Security Policy/.test(text)) {
      found.push({
        directive: "(console)",
        blocked: text.split("\n").slice(0, 2).join(" "),
        source: "",
      });
    }
  });
}

/**
 * axe's findings, then anything the policy blocked since the last call.
 * @param {import("playwright-core").Page} page
 * @param {string} label
 */
async function audit(page, label) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(TAGS)
    .analyze();
  return [
    ...formatViolations(label, violations),
    ...formatBlocked(label, await takeBlocked(page)),
  ];
}

/**
 * The lightbox and mobile menu are shared UI, so each is audited open once
 * per theme, on the first page that has it.
 * @param {import("playwright-core").Browser} browser
 * @param {{ origin: string, paths: string[], csp: string }} site
 * @param {"light" | "dark"} theme
 */
async function checkTheme(browser, { origin, paths, csp }, theme) {
  // Reduced motion, so the lightbox is audited fully shown, not mid-fade.
  const context = await browser.newContext({
    colorScheme: theme,
    reducedMotion: "reduce",
  });
  await applyCsp(context, csp);
  const page = await context.newPage();
  watchConsole(page);
  const problems = [];
  let lightboxChecked = false;
  let menuChecked = false;

  for (const path of paths) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${origin}${path}`, { waitUntil: "load" });
    if (path === "/search/") {
      // Pagefind's UI is built after load, when the browser is idle.
      await page.locator(".pagefind-ui__search-input").waitFor();
    }
    problems.push(...(await audit(page, `${path} [${theme}]`)));
    if (path === "/search/") {
      // A query starts Pagefind's WebAssembly, which needs 'wasm-unsafe-eval'.
      await page.locator(".pagefind-ui__search-input").fill("the");
      // Stuck on "Searching for…" means the index never loaded.
      await page
        .locator(".pagefind-ui__message")
        .filter({ hasNotText: /^Searching/ })
        .waitFor({ timeout: 10_000 })
        .catch(() => {
          problems.push(`${path} [${theme}]: search never finished`);
        });
      problems.push(...(await audit(page, `${path} [${theme}, results]`)));
    }

    // Only images the lightbox opens: visible, and not inside a link.
    const image = page
      .locator("#article img:not(a img)")
      .filter({ visible: true })
      .first();
    if (!lightboxChecked && (await image.count()) > 0) {
      await image.click();
      await page.locator('[role="dialog"].opacity-100').waitFor();
      problems.push(...(await audit(page, `${path} [${theme}, lightbox]`)));
      lightboxChecked = true;
    }

    if (!menuChecked) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator("#menu-btn").click();
      problems.push(...(await audit(page, `${path} [${theme}, mobile menu]`)));
      menuChecked = true;
    }
  }

  // The theme toggle runs script no other step does, and client-side
  // navigation runs the next page's scripts under the first page's policy.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${origin}/`, { waitUntil: "load" });
  await page.locator("#theme-btn").click();
  // Resolves once the router has run the next page's scripts.
  const loaded = page.evaluate(
    () =>
      new Promise(resolve => {
        document.addEventListener("astro:page-load", resolve, { once: true });
      })
  );
  await page.locator('#menu-items a[href="/about/"]').click();
  await loaded;
  problems.push(...(await audit(page, `/ → /about/ [${theme}, toggled]`)));

  await context.unrouteAll({ behavior: "ignoreErrors" });
  await context.close();
  return { problems, lightboxChecked };
}

async function main() {
  const paths = pagesFromSitemap(readFileSync("dist/sitemap-0.xml", "utf8"));
  const posts = globSync(POSTS_GLOB, { cwd: "src/content/posts" });
  const error = coverageError(
    process.env["INCLUDE_UNPUBLISHED"],
    posts.length,
    builtPosts(paths)
  );
  if (error) {
    console.error(error);
    process.exit(1);
  }
  const csp = cspFrom(readFileSync("dist/_headers", "utf8"));

  const server = await preview({ logLevel: "error", server: { port: 0 } });
  const origin = `http://localhost:${String(server.port)}`;
  // The Chrome already installed (GitHub's runners ship it), not a download.
  const browser = await chromium.launch({ channel: "chrome" });

  const problems = [];
  let lightboxChecked = false;
  for (const theme of THEMES) {
    const result = await checkTheme(browser, { origin, paths, csp }, theme);
    problems.push(...result.problems);
    lightboxChecked = result.lightboxChecked;
  }
  await browser.close();
  await server.stop();

  if (problems.length > 0) {
    console.error(`Problems (${String(problems.length)}):`);
    for (const line of problems) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log(
    `No accessibility problems and nothing blocked by the CSP (${String(paths.length)} pages, light and dark).`
  );
  if (!lightboxChecked) {
    console.log("Lightbox not checked: no post has an image it opens.");
  }
}

if (import.meta.main) await main();
