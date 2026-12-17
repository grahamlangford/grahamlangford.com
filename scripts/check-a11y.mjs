// Runs axe on the built site in Chrome, in both themes, after the page's
// scripts have run, so it sees contrast and the UI they add. Pages get the
// Content-Security-Policy from dist/_headers, as in production (`astro
// preview` ignores _headers), and anything it blocks fails the run too.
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
  await context.route("**/*", async route => {
    if (route.request().resourceType() !== "document") {
      await route.continue();
      return;
    }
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
  return page.evaluate(() =>
    /** @type {BlockedStore} */ (
      /** @type {unknown} */ (window)
    ).__cspBlocked.splice(0)
  );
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
      // A query loads Pagefind's WebAssembly, which needs the policy's say-so.
      await page.locator(".pagefind-ui__search-input").fill("the");
      await page.locator(".pagefind-ui__message").waitFor();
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
  await page.locator('#menu-items a[href="/about/"]').click();
  await page.waitForURL(`${origin}/about/`);
  problems.push(...(await audit(page, `/ → /about/ [${theme}, toggled]`)));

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
