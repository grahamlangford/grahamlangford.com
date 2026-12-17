import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { describe, fileFor, pagesFromSitemap } from "./check-a11y.mjs";

/** @typedef {import("./check-a11y.mjs").Violation} Violation */

test("reads page paths from the sitemap and adds the 404", () => {
  const xml =
    "<urlset><url><loc>https://example.com/</loc></url>" +
    "<url><loc>https://example.com/posts/a-b/</loc></url></urlset>";
  assert.deepEqual(pagesFromSitemap(xml), [
    "/",
    "/posts/a-b/",
    "/this-page-does-not-exist/",
  ]);
});

test("serves files the way Cloudflare resolves paths", () => {
  const dist = mkdtempSync(join(tmpdir(), "a11y-"));
  mkdirSync(join(dist, "about"));
  writeFileSync(join(dist, "index.html"), "");
  writeFileSync(join(dist, "about", "index.html"), "");
  writeFileSync(join(dist, "og.png"), "");
  assert.equal(fileFor(dist, "/"), join(dist, "index.html"));
  assert.equal(fileFor(dist, "/about/"), join(dist, "about", "index.html"));
  assert.equal(fileFor(dist, "/about"), join(dist, "about", "index.html"));
  assert.equal(fileFor(dist, "/og.png"), join(dist, "og.png"));
  assert.equal(fileFor(dist, "/missing/"), undefined);
  assert.equal(fileFor(dist, "/../etc/passwd"), undefined);
});

test("reports one line per affected element", () => {
  const violation = {
    id: "image-alt",
    impact: "critical",
    help: "Images must have alternative text",
    nodes: [{ target: ["main", "img"] }, { target: ["footer img"] }],
  };
  assert.deepEqual(
    describe(
      "/ [dark]",
      /** @type {Violation[]} */ (/** @type {unknown} */ ([violation]))
    ),
    [
      "/ [dark]: image-alt (critical) at main img: Images must have alternative text",
      "/ [dark]: image-alt (critical) at footer img: Images must have alternative text",
    ]
  );
});
