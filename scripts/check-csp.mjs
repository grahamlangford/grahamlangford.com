// Loads the built site in Chrome under the CSP from dist/_headers (which
// `astro preview` ignores) and fails on anything the policy blocks: page
// loads, a search, the theme toggle, the open menu and lightbox, and a
// client-side navigation.
import { readFileSync } from "node:fs";
import { preview } from "astro";
import { chromium } from "playwright-core";
import { pagesFromSitemap } from "./check-a11y.mjs";
import { cspFrom } from "./write-headers.mjs";

/** @typedef {{ directive: string, blocked: string, source: string }} Blocked */
/** @typedef {{ __cspBlocked: Blocked[] }} BlockedStore */

/**
 * @param {string} label
 * @param {Blocked[]} blocked
 */
export function formatBlocked(label, blocked) {
  return blocked.map(
    ({ directive, blocked: what, source }) =>
      `${label}: ${directive} blocked ${what}${source ? ` (${source})` : ""}`
  );
}

/**
 * Sends the CSP with every response and records what it blocks.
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

/**
 * Pagefind compiles WebAssembly in a worker, out of reach of the page's
 * listener; its CompileError reaches the console.
 * @param {import("playwright-core").Page} page
 * @returns {Blocked[]}
 */
function watchConsole(page) {
  /** @type {Blocked[]} */
  const found = [];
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
  return found;
}

/**
 * @param {import("playwright-core").Page} page
 * @param {Blocked[]} logged
 * @param {string} label
 */
async function takeBlocked(page, logged, label) {
  const fromPage = await page.evaluate(() =>
    /** @type {BlockedStore} */ (
      /** @type {unknown} */ (window)
    ).__cspBlocked.splice(0)
  );
  return formatBlocked(label, [...fromPage, ...logged.splice(0)]);
}

async function main() {
  const paths = pagesFromSitemap(readFileSync("dist/sitemap-0.xml", "utf8"));
  const csp = cspFrom(readFileSync("dist/_headers", "utf8"));
  const server = await preview({ logLevel: "error", server: { port: 0 } });
  const origin = `http://localhost:${String(server.port)}`;
  // The Chrome already installed (GitHub's runners ship it), not a download.
  const browser = await chromium.launch({ channel: "chrome" });
  // Reduced motion, so the lightbox opens without waiting on a fade.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  await applyCsp(context, csp);
  const page = await context.newPage();
  const logged = watchConsole(page);
  /** @type {string[]} */
  const problems = [];
  /** @param {string} label */
  const take = async label => {
    problems.push(...(await takeBlocked(page, logged, label)));
  };
  let lightboxChecked = false;
  let menuChecked = false;

  for (const path of paths) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${origin}${path}`, { waitUntil: "load" });
    if (path === "/search/") {
      // A query starts Pagefind's WebAssembly, which needs 'wasm-unsafe-eval'.
      await page.locator(".pagefind-ui__search-input").fill("the");
      // Stuck on "Searching for…" means the index never loaded.
      await page
        .locator(".pagefind-ui__message")
        .filter({ hasNotText: /^Searching/ })
        .waitFor({ timeout: 10_000 })
        .catch(() => {
          problems.push(`${path}: search never finished`);
        });
    }

    // Only images the lightbox opens: visible, and not inside a link.
    const image = page
      .locator("#article img:not(a img)")
      .filter({ visible: true })
      .first();
    if (!lightboxChecked && (await image.count()) > 0) {
      await image.click();
      await page.locator('[role="dialog"].opacity-100').waitFor();
      lightboxChecked = true;
    }
    if (!menuChecked) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator("#menu-btn").click();
      menuChecked = true;
    }
    await take(path);
  }

  // The theme toggle runs script no page load does, and client-side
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
  await take("/ → /about/ (theme toggled)");

  await context.unrouteAll({ behavior: "ignoreErrors" });
  await browser.close();
  await server.stop();

  if (problems.length > 0) {
    console.error(`Blocked by the CSP (${String(problems.length)}):`);
    for (const line of problems) {
      console.error(`  ${line}`);
    }
    process.exit(1);
  }
  console.log(
    `Nothing blocked by the CSP (${String(paths.length)} pages, a search, the theme toggle, and a client-side navigation).`
  );
  if (!lightboxChecked) {
    console.log("Lightbox not checked: no post has an image it opens.");
  }
}

if (import.meta.main) {
  await main();
}
