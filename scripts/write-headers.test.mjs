import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  MAX_LINE,
  contentSecurityPolicy,
  cspFrom,
  headersFile,
  inlineScriptHashes,
  writeHeaders,
} from "./write-headers.mjs";

/** @param {string} body */
const hashOf = body =>
  `'sha256-${createHash("sha256").update(body).digest("base64")}'`;

test("hashes each kind of inline script, byte for byte", () => {
  const bodies = ["\n  window.a = 1;\n", "b();", "c();", "d();"];
  const html = [
    `<script>${bodies[0] ?? ""}</script>`,
    `<script type="text/javascript">${bodies[1] ?? ""}</script>`,
    `<script type="application/javascript">${bodies[2] ?? ""}</script>`,
    `<script type="text/ecmascript">${bodies[3] ?? ""}</script>`,
    "<style>a{color:red}</style>",
  ].join("");
  assert.deepEqual(inlineScriptHashes(html), bodies.map(hashOf));
});

test("skips external scripts and data blocks like JSON-LD", () => {
  const html = [
    '<script src="/_astro/a.js"></script>',
    '<script type="module" src="/_astro/b.js"></script>',
    '<script type="application/ld+json">{"@type":"BlogPosting"}</script>',
  ].join("");
  assert.deepEqual(inlineScriptHashes(html), []);
});

test("rejects an inline module script, which the client router can't run", () => {
  assert.throws(
    () =>
      inlineScriptHashes('<script type="module">go();</script>', "dist/x.html"),
    /dist\/x\.html has an inline module script/
  );
  assert.throws(
    () => inlineScriptHashes('<script type="Module">go();</script>'),
    /inline module script/
  );
});

test("hashes the text the browser sees, with CR LF read as LF", () => {
  assert.deepEqual(inlineScriptHashes("<script>a();\r\nb();\r</script>"), [
    hashOf("a();\nb();\n"),
  ]);
});

test("reads type however it's quoted or spaced", () => {
  for (const tag of [
    "<script type='module'>",
    "<script type=module>",
    "<script type = 'module'>",
    '<script type= "module">',
    '<script type=" module ">',
  ]) {
    assert.throws(
      () => inlineScriptHashes(`${tag}x()</script>`),
      /module/,
      tag
    );
  }
});

test("doesn't read data-type or data-src as type or src", () => {
  const html =
    '<script data-type="module">x()</script><script data-src="/a.js">y()</script>';
  assert.deepEqual(inlineScriptHashes(html), [hashOf("x()"), hashOf("y()")]);
});

test("skips a script whose src is spaced around the equals sign", () => {
  assert.deepEqual(inlineScriptHashes('<script src = "/a.js"></script>'), []);
});

test("ends a script at any end tag the browser accepts", () => {
  assert.deepEqual(
    inlineScriptHashes("<script>a()</script ><script>b()</SCRIPT\n>"),
    [hashOf("a()"), hashOf("b()")]
  );
});

test("reads a quoted > in an attribute as part of the tag", () => {
  const html = '<script data-x="a>b">run();</script>';
  assert.deepEqual(inlineScriptHashes(html), [hashOf("run();")]);
});

test("lists each hash once, sorted, so builds are reproducible", () => {
  const csp = contentSecurityPolicy(["'sha256-b'", "'sha256-a'", "'sha256-b'"]);
  assert.match(
    csp,
    /script-src 'self' 'wasm-unsafe-eval' https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js\/ 'sha256-a' 'sha256-b';/
  );
});

test("round-trips the policy through the written file", () => {
  const csp = contentSecurityPolicy(["'sha256-a'"]);
  assert.equal(cspFrom(headersFile(csp)), csp);
});

test("writes every header, with the policy's fixed directives", () => {
  assert.equal(
    headersFile(contentSecurityPolicy([])),
    [
      "/*",
      "  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com/beacon.min.js https://static.cloudflareinsights.com/beacon.min.js/; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
      "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
      "  X-Content-Type-Options: nosniff",
      "  Referrer-Policy: strict-origin-when-cross-origin",
      "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      "  Cross-Origin-Opener-Policy: same-origin",
      "",
      "/.well-known/security.txt",
      "  Content-Type: text/plain; charset=utf-8",
      "",
    ].join("\n")
  );
});

test("fails rather than applying no policy when the file has none", () => {
  assert.throws(() => cspFrom("/*\n  X-Foo: 1\n"), /no CSP/);
});

test("collects hashes from every HTML page in the build, and only HTML", () => {
  const dist = mkdtempSync(join(tmpdir(), "write-headers-"));
  try {
    mkdirSync(join(dist, "sub"));
    writeFileSync(join(dist, "a.html"), "<script>a()</script>");
    writeFileSync(join(dist, "sub", "b.html"), "<script>b()</script>");
    writeFileSync(join(dist, "c.txt"), "<script>c()</script>");
    writeHeaders(dist);
    const csp = cspFrom(readFileSync(join(dist, "_headers"), "utf8"));
    assert.ok(csp.includes(hashOf("a()")), "script in a top-level page");
    assert.ok(csp.includes(hashOf("b()")), "script in a nested page");
    assert.ok(!csp.includes(hashOf("c()")), "a non-HTML file");
  } finally {
    rmSync(dist, { recursive: true });
  }
});

test("names the page when the build has an inline module script", () => {
  const dist = mkdtempSync(join(tmpdir(), "write-headers-"));
  try {
    mkdirSync(join(dist, "sub"));
    writeFileSync(
      join(dist, "sub", "m.html"),
      '<script type="module">m()</script>'
    );
    assert.throws(() => {
      writeHeaders(dist);
    }, /sub[\\/]m\.html has an inline module script/);
  } finally {
    rmSync(dist, { recursive: true });
  }
});

test("accepts a line at Cloudflare's limit", () => {
  const prefix = "  Content-Security-Policy: ";
  assert.doesNotThrow(() => headersFile("x".repeat(MAX_LINE - prefix.length)));
  assert.throws(() => headersFile("x".repeat(MAX_LINE - prefix.length + 1)));
});

test("refuses a line Cloudflare would ignore", () => {
  const hashes = Array.from(
    { length: 60 },
    (_, i) => `'sha256-${"x".repeat(43)}${String(i)}'`
  );
  const csp = contentSecurityPolicy(hashes);
  assert.ok(csp.length > MAX_LINE);
  assert.throws(() => headersFile(csp), /Cloudflare ignores lines over 2000/);
});
