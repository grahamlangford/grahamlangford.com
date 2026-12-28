import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { audit, finishAnimations } from "./check-a11y.mjs";

/** @type {import("playwright-core").Browser} */
let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser.close();
});

/**
 * A page whose text has just started a 10-second fade to black.
 * @param {string} [css]
 * @param {string} [body]
 */
async function fadingPage(css = "", body = "") {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.setContent(`<!doctype html><html lang="en"><head><title>T</title>
    <style>
      body { background: #fff; }
      p { color: #eee; transition: color 10s; }
      p.themed { color: #000; }
      ${css}
    </style></head>
    <body><main><h1>Title</h1><p>Text</p>${body}</main></body></html>`);
  await page.locator("p").evaluate(p => {
    // Reading the color gives the transition a value to start from.
    getComputedStyle(p).getPropertyValue("color");
    p.classList.add("themed");
  });
  return page;
}

test("audits the final color of a fade", async () => {
  assert.deepEqual(await audit(await fadingPage(), "/t/"), []);
});

test("finishes fades, but not endless, paused, or scroll-driven animations", async () => {
  const page = await fadingPage(
    `main { height: 300vh; }
    @keyframes show { from { opacity: 0; } to { opacity: 1; } }
    .entering { opacity: 0; animation: show 100s forwards; }
    .endless { animation: show 100s infinite; }
    .paused { animation: show 1s paused; }
    .scrolled { animation: show linear; animation-timeline: scroll(root); }`,
    `<i class="entering">d</i><i class="endless">a</i><i class="paused">b</i><i class="scrolled">c</i>`
  );
  // Chrome attaches a scroll timeline a frame or more after layout.
  await page.waitForFunction(() => {
    const scrolled = document.querySelector(".scrolled");
    return scrolled && getComputedStyle(scrolled).opacity === "0";
  });
  await finishAnimations(page);

  const color = await page
    .locator("p")
    .evaluate(p => getComputedStyle(p).color);
  assert.equal(color, "rgb(0, 0, 0)");
  /** @param {string} name */
  const opacity = name =>
    page.locator(`.${name}`).evaluate(i => Number(getComputedStyle(i).opacity));
  assert.equal(await opacity("entering"), 1);
  for (const name of ["endless", "paused", "scrolled"]) {
    const value = await opacity(name);
    assert.ok(value < 0.5, `${name}: ${String(value)}`);
  }
});
