// Checks the live site, not the build: CI proves a build is good, this proves the deploy is.
import {
  SECURITY_TXT,
  SECURITY_TXT_TYPE,
  contentSecurityPolicy,
  pageHeaders,
} from "./write-headers.mjs";

// The same URL as astro-paper.config.ts's site.url, which plain node can't import.
export const SITE = "https://grahamlangford.com";

// Script hashes change with every build, so the CSP is compared without them.
const HASH = / 'sha256-[A-Za-z0-9+/=]+'/g;

/**
 * Every header the build writes for every page, with its exact value.
 * @returns {Map<string, string>}
 */
export function expectedHeaders() {
  return new Map(
    pageHeaders(contentSecurityPolicy([])).map(([name, value]) => [
      name.toLowerCase(),
      value,
    ])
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

// Days of warning before security.txt expires; GitHub emails the failed run.
export const RENEW_DAYS = 30;
export const DAY = 24 * 60 * 60 * 1000;
// RFC 9116 §2.5.5: less than a year, so a forgotten file goes stale.
export const MAX_DAYS = 365;
// RFC 3339, which RFC 9116 requires; Date.parse also takes a bare date.
const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})t(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:z|[+-]\d{2}:\d{2})$/i;

/**
 * An RFC 3339 date-time's instant, or NaN. Date.parse rolls 2027-02-30 over to March.
 * @param {string} value
 */
function parseDateTime(value) {
  const parts = DATE_TIME.exec(value)?.slice(1).map(Number);
  if (parts === undefined) return Number.NaN;
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] =
    parts;
  const written = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second)
  );
  const real =
    written.getUTCFullYear() === year &&
    written.getUTCMonth() === month - 1 &&
    written.getUTCDate() === day &&
    written.getUTCHours() === hour &&
    written.getUTCMinutes() === minute;
  return real ? Date.parse(value.toUpperCase()) : Number.NaN;
}

/**
 * A security.txt's Expires value, as written. Field names are case-insensitive.
 * @param {string} text
 */
export function securityTxtExpires(text) {
  return /^expires:(.*)$/im.exec(text)?.[1]?.trim();
}

/**
 * What's wrong with a security.txt (RFC 9116), as of `now`.
 * @param {string} text
 * @param {Date} now
 * @returns {string[]}
 */
export function securityTxtProblems(text, now) {
  /** @type {string[]} */
  const problems = [];
  if (!/^contact:[ \t]*(?:mailto:|https:|tel:)\S+$/im.test(text)) {
    problems.push("no Contact line");
  }
  const expires = securityTxtExpires(text);
  if (expires === undefined) {
    problems.push("no Expires line");
    return problems;
  }
  const left = parseDateTime(expires) - now.getTime();
  if (Number.isNaN(left)) {
    problems.push(`Expires "${expires}" isn't an RFC 3339 date-time`);
  } else if (left < RENEW_DAYS * DAY) {
    problems.push(
      `expires ${expires}; set Expires to a date less than a year away`
    );
  } else if (left > MAX_DAYS * DAY) {
    problems.push(`Expires ${expires} is more than a year away`);
  }
  return problems;
}

/**
 * A served security.txt's failures: its content type and its fields.
 * @param {Reply} reply
 * @returns {Promise<string[]>}
 */
async function securityTxtFailures(reply) {
  const failures = [];
  const type = reply.headers.get("content-type");
  if (type?.toLowerCase() !== SECURITY_TXT_TYPE) {
    failures.push(
      `content-type is "${type ?? ""}", expected "${SECURITY_TXT_TYPE}"`
    );
  }
  try {
    failures.push(...securityTxtProblems(await reply.text(), new Date()));
  } catch (error) {
    failures.push(describe(error));
  }
  return failures.map(failure => `${SECURITY_TXT}: ${failure}`);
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

  const securityTxt = await page(SECURITY_TXT);
  if (securityTxt) failures.push(...(await securityTxtFailures(securityTxt)));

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
