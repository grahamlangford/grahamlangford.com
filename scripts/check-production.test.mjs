import assert from "node:assert/strict";
import { test } from "node:test";
import { checkProduction, firstPostLink } from "./check-production.mjs";

const SITE = "https://example.com";
const SECURE = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=()",
};
const RSS_WITH_POST = `<rss><channel><item><title>A</title><link>${SITE}/posts/a/</link></item></channel></rss>`;

/**
 * @param {Record<string, { status?: number, headers?: Record<string, string>, body?: string } | Error>} overrides
 */
function site(overrides = {}) {
  /** @param {string} url */
  return url => {
    const { pathname, hostname } = new URL(url);
    /** @type {{ status?: number, headers?: Record<string, string>, body?: string } | Error | undefined} */
    let page =
      overrides[url] ??
      (hostname.startsWith("www.") ? undefined : overrides[pathname]);
    if (page instanceof Error) return Promise.reject(page);
    if (!page) {
      if (hostname.startsWith("www."))
        page = { status: 301, headers: { location: `${SITE}/` } };
      else if (pathname.startsWith("/production-check-"))
        page = { status: 404, headers: SECURE };
      else if (pathname === "/rss.xml") page = { body: RSS_WITH_POST };
      else page = { headers: SECURE };
    }
    const body = page.body ?? "";
    return Promise.resolve({
      status: page.status ?? 200,
      headers: new Headers(page.headers ?? {}),
      text: () => Promise.resolve(body),
    });
  };
}

test("a healthy site passes, including the newest post", async () => {
  const { failures, checked } = await checkProduction(SITE, site());
  assert.deepEqual(failures, []);
  assert.ok(checked.includes(`${SITE}/posts/a/`));
  assert.ok(checked.some(url => url.startsWith("https://www.example.com")));
});

test("an RSS feed with no posts skips the post check", async () => {
  const empty = { "/rss.xml": { body: "<rss><channel></channel></rss>" } };
  const { failures, checked } = await checkProduction(SITE, site(empty));
  assert.deepEqual(failures, []);
  assert.ok(!checked.some(url => url.includes("/posts/a/")));
});

test("a page that is down is reported", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({ "/": { status: 500 } })
  );
  assert.deepEqual(failures, [`${SITE}/: HTTP 500, expected 200`]);
});

test("a fetch that throws is reported, not thrown", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({ "/posts/": new Error("timeout") })
  );
  assert.deepEqual(failures, [`${SITE}/posts/: timeout`]);
});

test("each missing security header is named", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({ "/": { headers: { "x-content-type-options": "nosniff" } } })
  );
  assert.deepEqual(failures, [
    "/: missing strict-transport-security",
    "/: missing content-security-policy",
    "/: missing referrer-policy",
    "/: missing permissions-policy",
  ]);
});

test("a weakened header is reported with its value", async () => {
  const weak = {
    ...SECURE,
    "strict-transport-security": "max-age=300",
    "content-security-policy": "default-src *",
    "x-content-type-options": "sniff",
  };
  const { failures } = await checkProduction(
    SITE,
    site({ "/posts/": { headers: weak } })
  );
  assert.deepEqual(failures, [
    "/posts/: unexpected strict-transport-security: max-age=300",
    "/posts/: unexpected content-security-policy: default-src *",
    "/posts/: unexpected x-content-type-options: sniff",
  ]);
});

test("the newest post is held to the same headers", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({ "/posts/a/": { headers: {} } })
  );
  assert.ok(
    failures.includes(`${SITE}/posts/a/: missing content-security-policy`)
  );
});

test("a 404 page that answers 200 is reported", async () => {
  /** @type {import("./check-production.mjs").Get} */
  const fetchPage = url =>
    new URL(url).pathname.startsWith("/production-check-")
      ? Promise.resolve({
          status: 200,
          headers: new Headers(SECURE),
          text: () => Promise.resolve(""),
        })
      : site()(url);
  const { failures } = await checkProduction(SITE, fetchPage);
  assert.equal(failures.length, 1);
  assert.match(failures[0] ?? "", /HTTP 200, expected 404$/);
});

test("www must redirect to the apex", async () => {
  const wrong = {
    "https://www.example.com/": {
      status: 301,
      headers: { location: "https://evil.test/" },
    },
  };
  const { failures } = await checkProduction(SITE, site(wrong));
  assert.deepEqual(failures, [
    "https://www.example.com/: redirects to https://evil.test/, expected https://example.com",
  ]);
});

test("firstPostLink reads the first item's link and ignores the channel link", () => {
  const rss = `<rss><channel><link>${SITE}/</link><item><link> ${SITE}/posts/b/ </link></item><item><link>${SITE}/posts/c/</link></item></channel></rss>`;
  assert.equal(firstPostLink(rss), `${SITE}/posts/b/`);
  assert.equal(
    firstPostLink(`<rss><channel><link>${SITE}/</link></channel></rss>`),
    undefined
  );
});

test("a CSP that allows framing is reported", async () => {
  const framed = { ...SECURE, "content-security-policy": "default-src 'self'" };
  const { failures } = await checkProduction(
    SITE,
    site({ "/": { headers: framed } })
  );
  assert.deepEqual(failures, [
    "/: unexpected content-security-policy: default-src 'self'",
  ]);
});
