import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { reflowProblems } from "./reflow.mjs";

/** @type {import("playwright-core").Browser} */
let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser.close();
});

const WIDE = "<p style='width:600px'>A paragraph wider than the viewport.</p>";
const TALL =
  "Text that wraps onto several lines at any width at all, and more.";

/**
 * @param {string} body
 * @param {string} [css]
 */
async function problems(body, css = "") {
  const page = await browser.newPage({
    viewport: { width: 1024, height: 768 },
  });
  await page.setContent(
    `<html style="overflow-y:scroll"><style>${css}</style><body>${body}</body></html>`
  );
  const found = await reflowProblems(page, "/t/");
  assert.deepEqual(page.viewportSize(), { width: 1024, height: 768 });
  await page.close();
  return found;
}

test("a page that fits has no problems", async () => {
  assert.deepEqual(await problems("<p>Short.</p>"), []);
});

test("reports sideways scrolling at 320px only", async () => {
  const wider = "<p style='width:1200px'>Wider than the loaded viewport.</p>";
  assert.deepEqual(await problems(wider), [
    "/t/ at 320px: scrolls sideways by 888px (WCAG 1.4.10)",
    "/t/ at 320px, text spacing: scrolls sideways by 888px (WCAG 1.4.10)",
  ]);
});

test("reports sideways scrolling at 320px", async () => {
  assert.deepEqual(await problems(WIDE), [
    "/t/ at 320px: scrolls sideways by 288px (WCAG 1.4.10)",
    "/t/ at 320px, text spacing: scrolls sideways by 288px (WCAG 1.4.10)",
  ]);
});

test("reports body clipping what would scroll sideways", async () => {
  const found = await problems(WIDE, "body{overflow-x:hidden}");
  assert.ok(
    found.includes("/t/ at 320px: clips text in body"),
    found.join("\n")
  );
});

test("reports paint containment clipping text", async () => {
  const found = await problems(`<main>${WIDE}</main>`, "main{contain:paint}");
  assert.ok(
    found.includes("/t/ at 320px: clips text in main"),
    found.join("\n")
  );
});

test("reports every paint-containing value clipping tall text", async () => {
  for (const contain of ["paint", "content", "strict"]) {
    const found = await problems(
      `<main>${TALL}</main>`,
      `main{contain:${contain};width:200px;height:20px}`
    );
    assert.ok(found.includes("/t/ at 320px: clips text in main"), contain);
  }
});

test("doesn't count layout containment as clipping", async () => {
  const found = await problems(
    `<main>${TALL}</main>`,
    "main{contain:layout;width:200px;height:20px}"
  );
  assert.deepEqual(found, []);
});

test("reports text spacing clipping mobile-only text at 320px", async () => {
  const found = await problems(
    "<main>Fits on one line, then wraps.</main><p>x</p>",
    "main{width:300px;height:1.6em;overflow:hidden;font:16px monospace}@media (min-width:640px){main{display:none}}"
  );
  assert.deepEqual(found, ["/t/ at 320px, text spacing: clips text in main"]);
});

test("doesn't report an axis that scrolls", async () => {
  const box = `<div style="width:200px;height:20px;overflow-x:hidden">${TALL}</div>`;
  assert.deepEqual(await problems(box), []);
});

test("doesn't report clip on one axis when the other overflows", async () => {
  const box = `<div style="width:200px;height:20px;overflow-x:clip">${TALL}</div>`;
  assert.deepEqual(await problems(box), []);
});

test("reports a clipped box once, not its clipped children", async () => {
  const box = `<div class="outer" style="width:200px;height:20px;overflow:hidden"><div style="height:40px;overflow:hidden">${TALL}</div></div>`;
  const found = await problems(box);
  assert.ok(found.length > 0);
  assert.ok(
    found.every(line => line.endsWith("clips text in div.outer")),
    found.join("\n")
  );
});

test("skips deliberate truncation and screen-reader-only text", async () => {
  const boxes = [
    `<div style="width:100px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${TALL}</div>`,
    `<div style="width:100px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1">${TALL}</div>`,
    `<span style="position:absolute;width:1px;height:1px;overflow:hidden">${TALL}</span>`,
  ];
  assert.deepEqual(await problems(boxes.join("")), []);
});

test("reports text spacing clipping desktop-only text at the loaded width", async () => {
  const box = `<div class="desk" style="width:26rem;height:1.6em;overflow:hidden;font:16px monospace">A label that fits on one line, then wraps.</div>`;
  const found = await problems(
    box,
    "@media (max-width:639px){.desk{display:none}}"
  );
  assert.deepEqual(found, [
    "/t/ as loaded, text spacing: clips text in div.desk",
  ]);
});

test("an ellipsis still reports text clipped downward", async () => {
  /** @param {string} css */
  const box = css =>
    `<div class="b" style="width:100px;height:1.2em;white-space:nowrap;overflow:hidden;${css}">${TALL}</div>`;
  const css = "@media (max-width:639px){.b{height:1em}}";
  const plain = await problems(box(""), css);
  const ellipsis = await problems(box("text-overflow:ellipsis"), css);
  assert.ok(plain.length > 0);
  assert.ok(
    ellipsis.some(line => line.includes("text spacing")),
    ellipsis.join("\n")
  );
});

test("a line clamp still reports text clipped sideways", async () => {
  const clamp =
    "display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3";
  const box = `<div class="c" style="width:100px;overflow:hidden;${clamp}"><code style="white-space:nowrap">${TALL}</code></div>`;
  const found = await problems(box);
  assert.ok(
    found.includes("/t/ at 320px: clips text in div.c"),
    found.join("\n")
  );
});

test("reports content-visibility: auto clipping tall text", async () => {
  const found = await problems(
    `<main>${TALL}</main>`,
    "main{content-visibility:auto;width:200px;height:20px}"
  );
  assert.ok(
    found.includes("/t/ at 320px: clips text in main"),
    found.join("\n")
  );
});

test("doesn't report a contained box on the axis that scrolls", async () => {
  const found = await problems(
    `<pre>${TALL}</pre>`,
    "pre{contain:paint;overflow-x:auto;width:200px}"
  );
  assert.deepEqual(found, []);
});
