import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  MAX_LINE,
  contentSecurityPolicy,
  cspFrom,
  headersFile,
  inlineHashes,
} from "./write-headers.mjs";

/** @param {string} body */
const hashOf = body =>
  `'sha256-${createHash("sha256").update(body).digest("base64")}'`;

/** @param {{ scripts?: string[], styles?: string[] }} hashes */
const policy = ({ scripts = [], styles = [] }) =>
  contentSecurityPolicy({ scripts, styles });

test("hashes inline scripts and style blocks, byte for byte", () => {
  const script = "\n  window.a = 1;\n";
  const style = "a{color:red}";
  const html = `<script>${script}</script><style>${style}</style>`;
  assert.deepEqual(inlineHashes(html), {
    scripts: [hashOf(script)],
    styles: [hashOf(style)],
  });
});

test("skips external scripts and data blocks like JSON-LD", () => {
  const html = [
    '<script src="/_astro/a.js"></script>',
    '<script type="module" src="/_astro/b.js"></script>',
    '<script type="application/ld+json">{"@type":"BlogPosting"}</script>',
  ].join("");
  assert.deepEqual(inlineHashes(html), { scripts: [], styles: [] });
});

test("rejects an inline module script, which the client router can't run", () => {
  assert.throws(
    () => inlineHashes('<script type="module">go();</script>', "dist/x.html"),
    /dist\/x\.html has an inline module script/
  );
});

test("reads a quoted > in an attribute as part of the tag", () => {
  const html = '<script data-x="a>b">run();</script>';
  assert.deepEqual(inlineHashes(html).scripts, [hashOf("run();")]);
});

test("lists each hash once, sorted, so builds are reproducible", () => {
  const csp = policy({ scripts: ["'sha256-b'", "'sha256-a'", "'sha256-b'"] });
  assert.match(
    csp,
    /script-src 'self' 'wasm-unsafe-eval' 'sha256-a' 'sha256-b';/
  );
});

test("allows inline style attributes but not unhashed style blocks", () => {
  const csp = policy({ styles: ["'sha256-s'"] });
  assert.match(csp, /style-src 'self' 'sha256-s';/);
  assert.match(csp, /style-src-attr 'unsafe-inline';/);
});

test("round-trips the policy through the written file", () => {
  const csp = policy({ scripts: ["'sha256-a'"] });
  assert.equal(cspFrom(headersFile(csp)), csp);
});

test("refuses a line Cloudflare would ignore", () => {
  const hashes = Array.from(
    { length: 60 },
    (_, i) => `'sha256-${"x".repeat(43)}${String(i)}'`
  );
  const csp = policy({ scripts: hashes });
  assert.ok(csp.length > MAX_LINE);
  assert.throws(() => headersFile(csp), /Cloudflare ignores lines over 2000/);
});
