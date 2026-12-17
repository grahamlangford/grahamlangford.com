// Loads every built page in Chrome under the Content-Security-Policy from
// dist/_headers, uses the UI that runs script (theme toggle, menu, search,
// client-side navigation), and fails on anything the policy blocks.
// `astro preview` ignores _headers, so the policy is added to each page here.
import { readFileSync } from "node:fs";
import { preview } from "astro";
import { chromium } from "playwright-core";
import { pagesFromSitemap } from "./check-a11y.mjs";
import { cspFrom } from "./write-headers.mjs";

/** @typedef {{ directive: string, blocked: string, source: string }} Violation */
/** @typedef {{ __cspViolations?: Violation[] }} ViolationStore */

/**
 * @param {string} label
 * @param {Violation[]} violations
 */
function formatViolations(label, violations) {
  return violations.map(
    ({ directive, blocked, source }) =>
      `${label}: ${directive} blocked ${blocked}${source ? ` (${source})` : ""}`
  );
}

/** @param {import("playwright-core").Page} page */
async function takeViolations(page) {
  return page.evaluate(() => {
    const store = /** @type {ViolationStore} */ (window);
    const found = store.__cspViolations ?? [];
    store.__cspViolations = [];
    return found;
  });
}

async function main() {
  const csp = cspFrom(readFileSync("dist/_headers", "utf8"));
  const paths = pagesFromSitemap(readFileSync("dist/sitemap-0.xml", "utf8"));

  const server = await preview({ logLevel: "error", server: { port: 0 } });
  const origin = `http://localhost:${String(server.port)}`;
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext();

  await context.route("**/*", async route => {
    const response = await route.fetch();
    const isPage = route.request().resourceType() === "document";
    await route.fulfill({
      response,
      headers: isPage
        ? { ...response.headers(), "content-security-policy": csp }
        : response.headers(),
    });
  });
  await context.addInitScript(() => {
    const store = /** @type {ViolationStore} */ (window);
    store.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", event => {
      store.__cspViolations?.push({
        directive: event.effectiveDirective,
        blocked: event.blockedURI,
        source: event.sourceFile
          ? `${event.sourceFile}:${String(event.lineNumber)}`
          : "",
      });
    });
  });

  const page = await context.newPage();
  const problems = [];
  for (const path of paths) {
    await page.goto(`${origin}${path}`, { waitUntil: "load" });
    if (path === "/search/") {
      const input = page.locator(".pagefind-ui__search-input");
      await input.fill("the");
      await page.locator(".pagefind-ui__message").waitFor();
    }
    problems.push(...formatViolations(path, await takeViolations(page)));
  }

  // UI that runs script, once: the theme toggle, the mobile menu and a
  // client-side navigation, which runs the next page's scripts under this
  // page's policy.
  await page.goto(`${origin}/`, { waitUntil: "load" });
  await page.locator("#theme-btn").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#menu-btn").click();
  await page.locator('#menu-items a[href="/about/"]').click();
  await page.waitForURL(`${origin}/about/`);
  await page.waitForLoadState("load");
  problems.push(...formatViolations("/ → /about/", await takeViolations(page)));

  await browser.close();
  await server.stop();

  if (problems.length > 0) {
    console.error(
      `Blocked by the Content-Security-Policy (${String(problems.length)}):`
    );
    for (const line of problems) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log(
    `Nothing blocked by the Content-Security-Policy (${String(paths.length)} pages).`
  );
}

if (import.meta.main) await main();
