import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  formatViolations,
  pagesFromSitemap,
  POSTS_GLOB,
  builtPosts,
  coverageError,
} from "./check-a11y.mjs";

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

test("reports one line per affected element", () => {
  const violation = {
    id: "image-alt",
    impact: "critical",
    help: "Images must have alternative text",
    nodes: [{ target: ["main", "img"] }, { target: ["footer img"] }],
  };
  assert.deepEqual(
    formatViolations(
      "/ [dark]",
      /** @type {Violation[]} */ (/** @type {unknown} */ ([violation]))
    ),
    [
      "/ [dark]: image-alt (critical) at main img: Images must have alternative text",
      "/ [dark]: image-alt (critical) at footer img: Images must have alternative text",
    ]
  );
});

test("says (unknown) when axe gives no impact", () => {
  const violation = {
    id: "x",
    impact: null,
    help: "h",
    nodes: [{ target: ["p"] }],
  };
  assert.deepEqual(
    formatViolations(
      "/",
      /** @type {Violation[]} */ (/** @type {unknown} */ ([violation]))
    ),
    ["/: x (unknown) at p: h"]
  );
});

test("counts post pages, not the list or its numbered pages", () => {
  const paths = ["/", "/posts/", "/posts/2/", "/posts/a/", "/posts/2027/b/"];
  assert.equal(builtPosts(paths), 2);
});

test("fails before opening a browser when a post wasn't built", () => {
  const root = mkdtempSync(join(tmpdir(), "a11y-"));
  after(() => {
    rmSync(root, { recursive: true });
  });
  mkdirSync(join(root, "dist"));
  mkdirSync(join(root, "src/content/posts"), { recursive: true });
  writeFileSync(
    join(root, "dist/sitemap-0.xml"),
    "<urlset><url><loc>https://example.com/posts/live/</loc></url></urlset>"
  );
  // The loader skips _-prefixed files and reads subfolders; so must the count.
  mkdirSync(join(root, "src/content/posts/2027"));
  writeFileSync(join(root, "src/content/posts/live.md"), "");
  writeFileSync(join(root, "src/content/posts/_template.md"), "");
  writeFileSync(join(root, "src/content/posts/2027/draft.mdx"), "");
  const script = join(import.meta.dirname, "check-a11y.mjs");
  const result = spawnSync("node", [script], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, INCLUDE_UNPUBLISHED: "true" },
    timeout: 20_000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^2 posts, 1 built/m);
});

test("flags missing posts only when unpublished ones should be built", () => {
  assert.match(coverageError("true", 2, 1) ?? "", /^2 posts, 1 built/);
  assert.equal(coverageError("true", 2, 2), null);
  assert.equal(coverageError(undefined, 2, 1), null);
  assert.equal(coverageError("false", 2, 1), null);
});

test("counts posts with the content loader's glob", () => {
  const config = readFileSync("src/content.config.ts", "utf8");
  assert.ok(config.includes(`pattern: "${POSTS_GLOB}"`));
});
