import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  MAX_LINE,
  contentSecurityPolicy,
  cspFrom,
  headersFile,
  inlineScriptHashes,
} from "./write-headers.mjs";

/** @param {string} body */
const hashOf = body =>
  `'sha256-${createHash("sha256").update(body).digest("base64")}'`;

test("hashes classic and module inline scripts, byte for byte", () => {
  const classic = "\n  window.a = 1;\n";
  const module = "import.meta;";
  const html = `<script>${classic}</script><script type="module">${module}</script>`;
  assert.deepEqual(inlineScriptHashes(html), [hashOf(classic), hashOf(module)]);
});

test("skips external scripts and data blocks like JSON-LD", () => {
  const html = [
    '<script src="/_astro/a.js"></script>',
    '<script type="module" src="/_astro/b.js"></script>',
    '<script type="application/ld+json">{"@type":"BlogPosting"}</script>',
  ].join("");
  assert.deepEqual(inlineScriptHashes(html), []);
});

test("reads a quoted > in an attribute as part of the tag", () => {
  const html = '<script data-x="a>b">run();</script>';
  assert.deepEqual(inlineScriptHashes(html), [hashOf("run();")]);
});

test("lists each hash once, sorted, so builds are reproducible", () => {
  const csp = contentSecurityPolicy(["'sha256-b'", "'sha256-a'", "'sha256-b'"]);
  assert.match(
    csp,
    /script-src 'self' 'wasm-unsafe-eval' 'sha256-a' 'sha256-b';/
  );
});

test("blocks framing, plugins and base-tag hijacking", () => {
  const csp = contentSecurityPolicy([]);
  for (const directive of [
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
  ]) {
    assert.ok(csp.includes(directive), directive);
  }
});

test("round-trips the policy through the written file", () => {
  const csp = contentSecurityPolicy(["'sha256-a'"]);
  assert.equal(cspFrom(headersFile(csp)), csp);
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
