// Checks the live site, not the build: CI proves a build is good, this proves the deploy is.
import { contentSecurityPolicy, headersFile } from "./write-headers.mjs";

// The same URL as astro-paper.config.ts's site.url, which plain node can't import.
const SITE = "https://grahamlangford.com";

// Script hashes change with every build, so the CSP is compared without them.
const HASH = / 'sha256-[A-Za-z0-9+/=]+'/g;

/**
 * Every header the build writes for every page, with its exact value.
 * @returns {Map<string, string>}
 */
export function expectedHeaders() {
  const file = headersFile(contentSecurityPolicy([]));
  return new Map(
    [...file.matchAll(/^\s+([\w-]+): (.+)$/gm)].map(
      ([, name = "", value = ""]) => [name.toLowerCase(), value]
    )
  );
}

/**
 * @typedef {{ status: number, headers: Headers, text: () => Promise<string> }} Reply
 * @typedef {(url: string) => Promise<Reply>} Get
 */

/** @type {Get} */
async function get(url) {
  const once = () =>
    fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: { "user-agent": "grahamlangford.com production check" },
    });
  // One retry, so a single dropped connection doesn't send an alert.
  try {
    return await once();
  } catch (error) {
    console.warn(`${url}: retrying after ${describe(error)}`);
    return once();
  }
}

/**
 * @param {unknown} error
 * @returns {string}
 */
function describe(error) {
  if (!(error instanceof Error)) return String(error);
  // Node's fetch says only "fetch failed" and keeps the reason (DNS, TLS) in cause.
  return error.cause === undefined
    ? error.message
    : `${error.message}: ${describe(error.cause)}`;
}

/**
 * @param {string} rss
 * @returns {string | undefined}
 */
export function firstPostLink(rss) {
  const item = /<item[\s>][\s\S]*?<\/item>/.exec(rss)?.[0] ?? "";
  return /<link>([^<]+)<\/link>/.exec(item)?.[1]?.trim();
}

/**
 * @param {string} [site]
 * @param {Get} [fetchPage]
 * @returns {Promise<{ failures: string[], checked: string[] }>}
 */
export async function checkProduction(site = SITE, fetchPage = get) {
  /** @type {string[]} */
  const failures = [];
  /** @type {string[]} */
  const checked = [];
  const expected = expectedHeaders();

  /**
   * @param {string} path
   * @param {number} status
   * @returns {Promise<Reply | undefined>}
   */
  const expect = async (path, status) => {
    const url = new URL(path, site).href;
    checked.push(url);
    try {
      const reply = await fetchPage(url);
      if (reply.status === status) return reply;
      failures.push(`${url}: HTTP ${reply.status}, expected ${status}`);
    } catch (error) {
      failures.push(`${url}: ${describe(error)}`);
    }
    return undefined;
  };

  /**
   * A page that must load with every header the build writes.
   * @param {string} path
   * @param {number} [status]
   */
  const page = async (path, status = 200) => {
    const reply = await expect(path, status);
    if (!reply) return undefined;
    const label = new URL(path, site).pathname;
    for (const [name, want] of expected) {
      const value = reply.headers.get(name);
      if (value === null) failures.push(`${label}: missing ${name}`);
      else if (value.replace(HASH, "") !== want) {
        failures.push(`${label}: ${name} is "${value}", expected "${want}"`);
      }
    }
    return reply;
  };

  await page("/");
  await page("/posts/");

  const feedUrl = new URL("/rss.xml", site).href;
  const rss = await expect(feedUrl, 200);
  if (rss) {
    const feed = await rss.text().catch((/** @type {unknown} */ error) => {
      failures.push(`${feedUrl}: ${describe(error)}`);
      return undefined;
    });
    const post = feed === undefined ? undefined : firstPostLink(feed);
    if (post) await page(post);
    else if (feed !== undefined) {
      // A post is published, so an empty feed means the feed broke.
      failures.push(`${feedUrl}: no post with a <link> in its first item`);
    }
  }

  await expect("/sitemap-index.xml", 200);
  await page(`/production-check-${Date.now()}/`, 404);

  const www = new URL(site);
  www.hostname = `www.${www.hostname}`;
  const redirect = await expect(www.href, 301);
  if (redirect) {
    const location = redirect.headers.get("location");
    if (
      !location ||
      !URL.canParse(location, www) ||
      new URL(location, www).origin !== new URL(site).origin
    ) {
      failures.push(
        `${www.href}: redirects to ${location ?? "nowhere"}, expected ${site}`
      );
    }
  }

  return { failures, checked };
}

if (import.meta.main) {
  const { failures, checked } = await checkProduction();
  if (failures.length > 0) {
    console.error(`Production check failed (${failures.length}):`);
    for (const line of failures) console.error(`  ${line}`);
    process.exit(1);
  }
  console.log(`Production is healthy (${checked.length} URLs checked).`);
}
