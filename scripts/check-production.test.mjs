import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DAY,
  MAX_DAYS,
  RENEW_DAYS,
  SITE as LIVE_SITE,
  checkProduction,
  expectedHeaders,
  firstPostLink,
  securityTxtExpires,
  securityTxtProblems,
} from "./check-production.mjs";
import { SECURITY_TXT, SECURITY_TXT_TYPE } from "./write-headers.mjs";

const SITE = "https://example.com";
const SECURE = Object.fromEntries(expectedHeaders());
const CSP = SECURE["content-security-policy"] ?? "";
/** @param {number} days */
const inDays = days => new Date(Date.now() + days * DAY).toISOString();
/** @param {string} expires */
const securityTxt = expires =>
  `Contact: mailto:security@example.com\nExpires: ${expires}\n`;
const SECURITY_TXT_PAGE = {
  headers: { ...SECURE, "content-type": SECURITY_TXT_TYPE },
  body: securityTxt(inDays(200)),
};
const RSS_WITH_POST = `<rss><channel><item><title>A</title><link>${SITE}/posts/a/</link></item></channel></rss>`;

/** @typedef {{ status?: number, headers?: Record<string, string>, body?: string, bodyError?: Error } | Error} FakePage */

/**
 * @param {boolean} isWww
 * @param {string} pathname
 * @returns {FakePage}
 */
function defaultPage(isWww, pathname) {
  if (isWww) return { status: 301, headers: { location: `${SITE}/` } };
  if (pathname === "/production-check-")
    return { status: 404, headers: SECURE };
  if (pathname === "/rss.xml") return { body: RSS_WITH_POST };
  if (pathname === SECURITY_TXT) return SECURITY_TXT_PAGE;
  return { headers: SECURE };
}

/**
 * A fake site; `/production-check-` stands for the check's random 404 path.
 * @param {Record<string, FakePage>} overrides
 */
function site(overrides = {}) {
  /** @param {string} url */
  return url => {
    const { hostname } = new URL(url);
    const pathname = new URL(url).pathname.replace(
      /^\/production-check-.*/,
      "/production-check-"
    );
    const isWww = hostname.startsWith("www.");
    const page =
      overrides[url] ??
      (isWww ? undefined : overrides[pathname]) ??
      defaultPage(isWww, pathname);
    if (page instanceof Error) return Promise.reject(page);
    const body = page.body ?? "";
    return Promise.resolve({
      status: page.status ?? 200,
      headers: new Headers(page.headers ?? {}),
      text: () =>
        page.bodyError ? Promise.reject(page.bodyError) : Promise.resolve(body),
    });
  };
}

test("expects every header the build writes", () => {
  assert.deepEqual(
    [...expectedHeaders().keys()],
    [
      "content-security-policy",
      "strict-transport-security",
      "x-content-type-options",
      "referrer-policy",
      "permissions-policy",
      "cross-origin-opener-policy",
    ]
  );
  assert.match(CSP, /^default-src 'self';.* frame-ancestors 'none'/);
});

test("a healthy site passes, including the newest post", async () => {
  const { failures, checked } = await checkProduction(SITE, site());
  assert.deepEqual(failures, []);
  assert.ok(checked.includes(`${SITE}/posts/a/`));
  assert.ok(checked.some(url => new URL(url).hostname === "www.example.com"));
});

test("the CSP's script hashes may differ from build to build", async () => {
  const hashed = {
    ...SECURE,
    "content-security-policy": CSP.replace(
      /script-src ([^;]*)/,
      "script-src $1 'sha256-abc+/=' 'sha256-def'"
    ),
  };
  const { failures } = await checkProduction(
    SITE,
    site({ "/": { headers: hashed } })
  );
  assert.deepEqual(failures, []);
});

test("an RSS feed with no posts is reported", async () => {
  const empty = { "/rss.xml": { body: "<rss><channel></channel></rss>" } };
  const { failures } = await checkProduction(SITE, site(empty));
  assert.deepEqual(failures, [
    `${SITE}/rss.xml: no post with a <link> in its first item`,
  ]);
});

test("a first item with no link is reported, not skipped for the second", async () => {
  const two = {
    "/rss.xml": {
      body: `<rss><channel><item><title>New</title></item><item><link>${SITE}/posts/old/</link></item></channel></rss>`,
    },
  };
  const { failures, checked } = await checkProduction(SITE, site(two));
  assert.deepEqual(failures, [
    `${SITE}/rss.xml: no post with a <link> in its first item`,
  ]);
  assert.ok(!checked.includes(`${SITE}/posts/old/`));
});

test("a feed item with no readable link is reported", async () => {
  const broken = {
    "/rss.xml": {
      body: "<rss><channel><item><title>A</title></item></channel></rss>",
    },
  };
  const { failures } = await checkProduction(SITE, site(broken));
  assert.deepEqual(failures, [
    `${SITE}/rss.xml: no post with a <link> in its first item`,
  ]);
});

test("a feed item with attributes and no link is reported too", async () => {
  const broken = {
    "/rss.xml": {
      body: '<rss><channel><item rdf:about="x"><title>A</title></item></channel></rss>',
    },
  };
  const { failures } = await checkProduction(SITE, site(broken));
  assert.deepEqual(failures, [
    `${SITE}/rss.xml: no post with a <link> in its first item`,
  ]);
});

test("a feed whose body fails to download is reported", async () => {
  const cut = { "/rss.xml": { bodyError: new Error("socket hang up") } };
  const { failures } = await checkProduction(SITE, site(cut));
  assert.deepEqual(failures, [`${SITE}/rss.xml: socket hang up`]);
});

test("a network error names its cause, not just fetch failed", async () => {
  const dns = new TypeError("fetch failed", {
    cause: new Error("getaddrinfo ENOTFOUND"),
  });
  const { failures } = await checkProduction(SITE, site({ "/posts/": dns }));
  assert.deepEqual(failures, [
    `${SITE}/posts/: fetch failed: getaddrinfo ENOTFOUND`,
  ]);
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
    "/: missing content-security-policy",
    "/: missing strict-transport-security",
    "/: missing referrer-policy",
    "/: missing permissions-policy",
    "/: missing cross-origin-opener-policy",
  ]);
});

test("any change to a header's value is reported", async () => {
  const weak = {
    ...SECURE,
    "strict-transport-security": "max-age=300",
    "referrer-policy": "unsafe-url",
    "content-security-policy": CSP.replace("object-src 'none'; ", ""),
  };
  const { failures } = await checkProduction(
    SITE,
    site({ "/posts/": { headers: weak } })
  );
  assert.deepEqual(failures, [
    `/posts/: content-security-policy is "${weak["content-security-policy"]}", expected "${CSP}"`,
    `/posts/: strict-transport-security is "max-age=300", expected "${SECURE["strict-transport-security"] ?? ""}"`,
    `/posts/: referrer-policy is "unsafe-url", expected "${SECURE["referrer-policy"] ?? ""}"`,
  ]);
});

test("the newest post and the 404 page are held to the same headers", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({
      "/posts/a/": { headers: {} },
      "/production-check-": { status: 404, headers: {} },
    })
  );
  assert.ok(failures.includes("/posts/a/: missing content-security-policy"));
  assert.ok(
    failures.some(f =>
      /^\/production-check-\d+\/: missing content-security-policy$/.test(f)
    )
  );
});

test("a 404 page that answers 200 is reported", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({ "/production-check-": { status: 200, headers: SECURE } })
  );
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

test("a sitemap that is down is reported", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({ "/sitemap-index.xml": { status: 500 } })
  );
  assert.deepEqual(failures, [
    `${SITE}/sitemap-index.xml: HTTP 500, expected 200`,
  ]);
});

test("www must redirect to the apex itself, not a look-alike host", async () => {
  const lookAlike = {
    "https://www.example.com/": {
      status: 301,
      headers: { location: "https://example.com.evil.test/" },
    },
  };
  const userinfo = {
    "https://www.example.com/": {
      status: 301,
      headers: { location: "https://example.com@evil.test/" },
    },
  };
  /** @param {string} location */
  const to = location => ({
    "https://www.example.com/": { status: 301, headers: { location } },
  });
  for (const pages of [
    lookAlike,
    userinfo,
    to("http://example.com/"),
    to("https://example.com:8443/"),
    to("/"),
    to("https://["),
  ]) {
    const { failures } = await checkProduction(SITE, site(pages));
    assert.equal(failures.length, 1);
  }
});

test("firstPostLink reads the first item's link and ignores the channel link", () => {
  const rss = `<rss><channel><link>${SITE}/</link><item><link> ${SITE}/posts/b/ </link></item><item><link>${SITE}/posts/c/</link></item></channel></rss>`;
  assert.equal(firstPostLink(rss), `${SITE}/posts/b/`);
  assert.equal(
    firstPostLink(
      `<rss><channel><item xml:lang="en"><link>${SITE}/posts/d/</link></item></channel></rss>`
    ),
    `${SITE}/posts/d/`
  );
  assert.equal(
    firstPostLink(`<rss><channel><link>${SITE}/</link></channel></rss>`),
    undefined
  );
});

test("security.txt expiring within 30 days is reported", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({
      [SECURITY_TXT]: {
        ...SECURITY_TXT_PAGE,
        body: securityTxt(inDays(RENEW_DAYS - 1)),
      },
    })
  );
  assert.equal(failures.length, 1);
  assert.match(
    failures[0] ?? "",
    /^\/\.well-known\/security\.txt: expires .+; set Expires to a date less than a year away$/
  );
});

test("security.txt without the utf-8 charset is reported", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({
      [SECURITY_TXT]: {
        ...SECURITY_TXT_PAGE,
        headers: { ...SECURE, "content-type": "text/plain" },
      },
    })
  );
  assert.deepEqual(failures, [
    '/.well-known/security.txt: content-type is "text/plain", expected "text/plain; charset=utf-8"',
  ]);
});

test("a missing security.txt is reported", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({ [SECURITY_TXT]: { status: 404, headers: SECURE } })
  );
  assert.deepEqual(failures, [
    `${SITE}/.well-known/security.txt: HTTP 404, expected 200`,
  ]);
});

test("securityTxtProblems names each missing or bad field", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  assert.deepEqual(securityTxtProblems("", now), [
    "no Contact line",
    "no Expires line",
  ]);
  assert.deepEqual(
    securityTxtProblems("Contact: mailto:a@b.test\nExpires: soon\n", now),
    [`Expires "soon" isn't an RFC 3339 date-time`]
  );
  assert.deepEqual(
    securityTxtProblems("Contact: mailto:a@b.test\nExpires: 2027-06-01\n", now),
    [`Expires "2027-06-01" isn't an RFC 3339 date-time`]
  );
  assert.deepEqual(
    securityTxtProblems("Contact: mailto:a@b.test\nExpires: Jun 1 2027\n", now),
    [`Expires "Jun 1 2027" isn't an RFC 3339 date-time`]
  );
  assert.deepEqual(
    securityTxtProblems(
      "Contact: mailto:a@b.test\nExpires: 2026-12-01T00:00:00Z\n",
      now
    ),
    [
      "expires 2026-12-01T00:00:00Z; set Expires to a date less than a year away",
    ]
  );
  assert.deepEqual(
    securityTxtProblems(
      "Contact: mailto:a@b.test\nExpires: 2028-06-01T00:00:00Z\n",
      now
    ),
    ["Expires 2028-06-01T00:00:00Z is more than a year away"]
  );
});

test("the published security.txt is valid until a month before it expires", () => {
  const text = readFileSync("public/.well-known/security.txt", "utf8");
  const expires = Date.parse(securityTxtExpires(text) ?? "");
  assert.ok(!Number.isNaN(expires));
  const renewBy = new Date(expires - (RENEW_DAYS + 1) * DAY);
  assert.deepEqual(securityTxtProblems(text, renewBy), []);
  // Time left only shrinks, so checking this against the real clock can't go stale.
  assert.ok(
    expires - Date.now() <= MAX_DAYS * DAY,
    "Expires is over a year away"
  );
  assert.match(text, /^Contact: mailto:security@grahamlangford\.com$/m);
  assert.ok(text.includes(`\nCanonical: ${LIVE_SITE}${SECURITY_TXT}\n`));
});

test("a security.txt body that fails to download is reported", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({
      [SECURITY_TXT]: { ...SECURITY_TXT_PAGE, bodyError: new Error("boom") },
    })
  );
  assert.deepEqual(failures, [`${SECURITY_TXT}: boom`]);
});

test("security.txt's content type is compared without regard to case", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({
      [SECURITY_TXT]: {
        ...SECURITY_TXT_PAGE,
        headers: { ...SECURE, "content-type": "Text/Plain; Charset=UTF-8" },
      },
    })
  );
  assert.deepEqual(failures, []);
});

test("securityTxtProblems accepts an https Contact and flags 370 days out", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  const contact = "Contact: https://example.com/security\n";
  assert.deepEqual(
    securityTxtProblems(`${contact}Expires: 2027-06-01T00:00:00Z\n`, now),
    []
  );
  assert.deepEqual(
    securityTxtProblems(`${contact}Expires: 2027-12-23T00:00:00Z\n`, now),
    ["Expires 2027-12-23T00:00:00Z is more than a year away"]
  );
});

test("securityTxtProblems takes an offset and rejects an impossible date", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  const contact = "Contact: mailto:a@b.test\n";
  assert.deepEqual(
    securityTxtProblems(`${contact}Expires: 2027-06-01T00:00:00+02:00\n`, now),
    []
  );
  assert.deepEqual(
    securityTxtProblems(`${contact}Expires: 2027-13-45T00:00:00Z\n`, now),
    [`Expires "2027-13-45T00:00:00Z" isn't an RFC 3339 date-time`]
  );
});

test("security.txt with no content type is reported", async () => {
  const { failures } = await checkProduction(
    SITE,
    site({ [SECURITY_TXT]: { ...SECURITY_TXT_PAGE, headers: SECURE } })
  );
  assert.deepEqual(failures, [
    `${SECURITY_TXT}: content-type is "", expected "${SECURITY_TXT_TYPE}"`,
  ]);
});

test("securityTxtProblems pins the 30-day window and rejects impossible days", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  /** @param {string} rest */
  const problems = rest =>
    securityTxtProblems(`Contact: mailto:a@b.test\n${rest}\n`, now);
  assert.deepEqual(problems("Expires: 2027-01-16T00:00:00Z"), [
    "expires 2027-01-16T00:00:00Z; set Expires to a date less than a year away",
  ]);
  assert.deepEqual(problems("Expires: 2027-01-18T12:00:00Z"), []);
  for (const bad of ["2027-02-30T00:00:00Z", "2027-06-01T24:00:00Z"]) {
    assert.deepEqual(problems(`Expires: ${bad}`), [
      `Expires "${bad}" isn't an RFC 3339 date-time`,
    ]);
  }
});

test("securityTxtProblems reads field names and T and Z in any case", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  assert.deepEqual(
    securityTxtProblems(
      "contact:tel:+1-555-0100\nexpires: 2027-06-01t00:00:00z\n",
      now
    ),
    []
  );
});

test("securityTxtProblems pins each boundary and rejects junk", () => {
  const now = new Date("2026-12-18T00:00:00Z");
  const valid = "Expires: 2027-06-01T00:00:00Z";
  /** @param {string} text */
  const problems = text => securityTxtProblems(`${text}\n`, now);
  /** @param {string} expires */
  const at = expires =>
    problems(`Contact: mailto:a@b.test\nExpires: ${expires}`);
  for (const contact of [
    "Contact: foo",
    "Contact: mailto:",
    "Contact: mailto:a@b.test junk",
  ]) {
    assert.deepEqual(problems(`${contact}\n${valid}`), ["no Contact line"]);
  }
  // RFC 9116's eol allows trailing whitespace and CRLF.
  assert.deepEqual(problems(`Contact: mailto:a@b.test \t\r\n${valid}\r`), []);
  for (const bad of ["2027-06-01T00:75:00Z", "2027-13-01T00:00:00Z"]) {
    assert.deepEqual(at(bad), [`Expires "${bad}" isn't an RFC 3339 date-time`]);
  }
  // Exactly 30 days and exactly 365 days out are the last days that pass.
  assert.deepEqual(at("2027-01-17T00:00:00Z"), []);
  assert.deepEqual(at("2027-01-16T23:59:59Z"), [
    "expires 2027-01-16T23:59:59Z; set Expires to a date less than a year away",
  ]);
  assert.deepEqual(at("2027-12-18T00:00:00Z"), []);
  assert.deepEqual(at("2027-12-19T00:00:00Z"), [
    "Expires 2027-12-19T00:00:00Z is more than a year away",
  ]);
});
