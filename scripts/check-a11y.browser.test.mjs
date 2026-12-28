import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { settle } from "./check-a11y.mjs";

/** @type {import("playwright-core").Browser} */
let browser;
before(async () => {
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser.close();
});

test("waits for a color fade, but not for an endless animation", async () => {
  const page = await browser.newPage();
  await page.setContent(`<style>
      p { color: rgb(0, 0, 238); transition: color 0.5s; }
      p.themed { color: rgb(227, 241, 241); }
      @keyframes spin { to { rotate: 1turn; } }
      i { display: block; animation: spin 1s infinite; }
    </style><p>Text</p><i></i>`);
  const color = () =>
    page.locator("p").evaluate(p => getComputedStyle(p).color);

  await color();
  await page.locator("p").evaluate(p => {
    p.classList.add("themed");
  });
  assert.notEqual(await color(), "rgb(227, 241, 241)");
  await settle(page);
  assert.equal(await color(), "rgb(227, 241, 241)");
  await page.close();
});
