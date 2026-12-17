import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatViolations,
  pagesFromSitemap,
  unbuiltPosts,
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

test("finds posts that have no built page", () => {
  const paths = ["/", "/posts/a/", "/posts/b-c/"];
  assert.deepEqual(unbuiltPosts(["a.md", "b-c.mdx"], paths), []);
  assert.deepEqual(unbuiltPosts(["a.md", "draft.mdx"], paths), ["draft"]);
});
