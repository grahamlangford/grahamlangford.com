// Runs axe on the built site in Chrome, in both themes, after the page's
// scripts have run, so it sees contrast and the UI they add.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright-core";

// The site targets WCAG AAA contrast; wcag2aaa adds axe's enhanced contrast rule.
const TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
  "wcag2aaa",
];
const THEMES = ["light", "dark"];
/** @type {Record<string, string | undefined>} */
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
};

/** @typedef {Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"][number]} Violation */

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
 * The file Cloudflare would serve for a URL path, as it resolves "/about"
 * and "/about/" to about.html or about/index.html. Normalizing a rooted
 * path drops any "..", so nothing outside dist is reachable.
 * @param {string} dist
 * @param {string} urlPath
 */
export function fileFor(dist, urlPath) {
  const bare = normalize(decodeURIComponent(urlPath))
    .replace(/^\/+/, "")
    .replace(/\/$/, "");
  const candidates =
    bare === ""
      ? ["index.html"]
      : [bare, `${bare}.html`, join(bare, "index.html")];
  return candidates
    .map(candidate => join(dist, candidate))
    .find(file => existsSync(file) && statSync(file).isFile());
}

/**
 * One line per affected element, so a failure says where to look.
 * @param {string} label
 * @param {Violation[]} violations
 */
export function describe(label, violations) {
  return violations.flatMap(violation =>
    violation.nodes.map(
      node =>
        `${label}: ${violation.id} (${violation.impact ?? "unknown"}) at ${node.target.join(" ")}: ${violation.help}`
    )
  );
}

/**
 * @param {string} dist
 * @returns {Promise<import("node:http").Server>}
 */
function serve(dist) {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const file = fileFor(dist, pathname);
    const status = file ? 200 : 404;
    const body = file ?? join(dist, "404.html");
    response.writeHead(status, {
      "content-type": TYPES[extname(body)] ?? "application/octet-stream",
    });
    createReadStream(body).pipe(response);
  });
  return new Promise(resolve => {
    server.listen(0, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

/**
 * @param {import("playwright-core").Page} page
 * @param {string} label
 */
async function audit(page, label) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(TAGS)
    .analyze();
  return describe(label, violations);
}

/**
 * @param {import("playwright-core").Browser} browser
 * @param {string} origin
 * @param {string} path
 * @param {string} theme
 */
async function checkPage(browser, origin, path, theme) {
  const context = await browser.newContext();
  await context.addInitScript(value => {
    localStorage.setItem("theme", value);
  }, theme);
  const page = await context.newPage();
  await page.goto(`${origin}${path}`, { waitUntil: "load" });
  const problems = await audit(page, `${path} [${theme}]`);

  // UI that only exists after a click: the open lightbox on a post.
  const image = page.locator("#article img").first();
  if ((await image.count()) > 0) {
    await image.click();
    await page.locator('[role="dialog"]').waitFor();
    problems.push(...(await audit(page, `${path} [${theme}, lightbox]`)));
  }

  // The mobile menu, opened at a phone's width.
  await page.setViewportSize({ width: 390, height: 844 });
  const menu = page.locator("#menu-btn");
  if (await menu.isVisible()) {
    await menu.click();
    problems.push(...(await audit(page, `${path} [${theme}, mobile menu]`)));
  }

  await context.close();
  return problems;
}

async function main() {
  const dist = "dist";
  const paths = pagesFromSitemap(
    readFileSync(join(dist, "sitemap-0.xml"), "utf8")
  );
  const server = await serve(dist);
  const address = /** @type {import("node:net").AddressInfo} */ (
    server.address()
  );
  const origin = `http://127.0.0.1:${String(address.port)}`;
  // The Chrome already installed (GitHub's runners ship it), not a download.
  const browser = await chromium.launch({ channel: "chrome" });

  const problems = [];
  for (const path of paths) {
    for (const theme of THEMES) {
      problems.push(...(await checkPage(browser, origin, path, theme)));
    }
  }
  await browser.close();
  server.close();

  const checked = paths.length * THEMES.length;
  if (problems.length > 0) {
    console.error(`Accessibility problems (${String(problems.length)}):`);
    for (const line of problems) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log(`No accessibility problems (${String(checked)} page views).`);
}

if (import.meta.main) await main();
