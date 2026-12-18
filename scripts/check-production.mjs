// Checks the live site, not the build: CI proves a build is good, this proves the deploy is.
const SITE = "https://grahamlangford.com";

const ONE_YEAR = 31_536_000;

/** @type {Record<string, (value: string) => boolean>} */
export const REQUIRED_HEADERS = {
  "strict-transport-security": value =>
    Number(/max-age=(\d+)/.exec(value)?.[1] ?? 0) >= ONE_YEAR,
  "content-security-policy": value =>
    value.includes("default-src 'self'") &&
    value.includes("frame-ancestors 'none'"),
  "x-content-type-options": value => value === "nosniff",
  "referrer-policy": value => value.length > 0,
  "permissions-policy": value => value.length > 0,
};

/**
 * @typedef {{ status: number, headers: Headers, text: () => Promise<string> }} Reply
 * @typedef {(url: string) => Promise<Reply>} Get
 */

/** @type {Get} */
async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
        headers: { "user-agent": "grahamlangford.com production check" },
      });
    } catch (error) {
      // One retry, so a single dropped connection doesn't page anyone.
      if (attempt >= 2) throw error;
    }
  }
}

/**
 * @param {Reply} reply
 * @param {string} label
 * @param {string[]} failures
 */
function checkHeaders(reply, label, failures) {
  for (const [name, accepts] of Object.entries(REQUIRED_HEADERS)) {
    const value = reply.headers.get(name);
    if (value === null) failures.push(`${label}: missing ${name}`);
    else if (!accepts(value))
      failures.push(`${label}: unexpected ${name}: ${value}`);
  }
}

/**
 * @param {string} rss
 * @returns {string | undefined}
 */
export function firstPostLink(rss) {
  const item = /<item>[\s\S]*?<link>([^<]+)<\/link>/.exec(rss);
  return item?.[1]?.trim();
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
      if (reply.status !== status) {
        failures.push(`${url}: HTTP ${reply.status}, expected ${status}`);
        return undefined;
      }
      return reply;
    } catch (error) {
      failures.push(
        `${url}: ${error instanceof Error ? error.message : String(error)}`
      );
      return undefined;
    }
  };

  const home = await expect("/", 200);
  if (home) checkHeaders(home, "/", failures);

  const posts = await expect("/posts/", 200);
  if (posts) checkHeaders(posts, "/posts/", failures);

  const rss = await expect("/rss.xml", 200);
  const post = rss ? firstPostLink(await rss.text()) : undefined;
  if (post) {
    const reply = await expect(post, 200);
    if (reply) checkHeaders(reply, post, failures);
  }

  await expect("/sitemap-index.xml", 200);

  const missing = await expect(`/production-check-${Date.now()}/`, 404);
  if (missing) checkHeaders(missing, "404 page", failures);

  const www = new URL(site);
  www.hostname = `www.${www.hostname}`;
  const redirect = await expect(www.href, 301);
  const location = redirect?.headers.get("location");
  if (redirect && !location?.startsWith(site)) {
    failures.push(
      `${www.href}: redirects to ${location ?? "nowhere"}, expected ${site}`
    );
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
