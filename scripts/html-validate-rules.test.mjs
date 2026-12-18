import assert from "node:assert/strict";
import { test } from "node:test";
import { HtmlValidate } from "html-validate";
import config from "../.htmlvalidate.mjs";
import site, { decodeEntities } from "./html-validate-rules.mjs";

/** @param {{ maxlength: number } | undefined} options */
function validator(options) {
  return new HtmlValidate({
    plugins: [site],
    rules: {
      "site/long-title": options === undefined ? "error" : ["error", options],
    },
  });
}

/**
 * @param {string} title
 * @param {{ body?: string; options?: { maxlength: number } }} [rest]
 */
async function valid(title, { body = "", options } = {}) {
  const html = `<!doctype html><html lang="en"><head><title>${title}</title></head><body>${body}</body></html>`;
  return (await validator(options).validateString(html)).valid;
}

const SEVENTY =
  "Measured compliance for my agents&#39; PR descriptions | Still in the Loop";

test("decodes numeric and named references", () => {
  assert.equal(
    decodeEntities("a&#39;b&#x27;c&amp;d&quot;e&lt;f&gt;g&apos;h&nbsp;i&AMP;"),
    "a'b'c&d\"e<f>g'h\u00a0i&"
  );
  assert.equal(decodeEntities("&bogus; stays"), "&bogus; stays");
  assert.equal(decodeEntities("&AmP;"), "&AmP;");
  assert.equal(decodeEntities("&amp;#39;"), "&#39;");
  assert.equal(decodeEntities("&LT;&GT;&QUOT;&#X27;"), "<>\"'");
  assert.equal(decodeEntities("&#x10FFFF;"), String.fromCodePoint(0x10ffff));
  assert.equal(
    decodeEntities("&#xD7FF;&#xDFFF;&#xE000;"),
    "\ud7ff\ufffd\ue000"
  );
  assert.equal(
    decodeEntities("&#1114112;&#x110000;&#0;&#xD800;"),
    "\ufffd".repeat(4)
  );
});

test("counts an encoded apostrophe as one character", async () => {
  assert.equal(decodeEntities(SEVENTY).length, 70);
  assert.equal(await valid(SEVENTY), true);
});

test("still fails a title over 70 characters", async () => {
  assert.equal(await valid("x".repeat(71)), false);
  assert.equal(await valid("&#39;".repeat(71)), false);
});

test("measures only the title, not other elements", async () => {
  assert.equal(
    await valid("Short", { body: `<p>${"x".repeat(200)}</p>` }),
    true
  );
});

test("honors a maxlength option", async () => {
  assert.equal(
    await valid("x".repeat(40), { options: { maxlength: 30 } }),
    false
  );
  assert.equal(
    await valid("x".repeat(30), { options: { maxlength: 30 } }),
    true
  );
});

test("the site config uses this rule instead of the built-in one", async () => {
  const html = `<!doctype html><html lang="en"><head><title>${SEVENTY}</title></head><body></body></html>`;
  const report = await new HtmlValidate(config).validateString(html);
  const rules = report.results.flatMap(r => r.messages.map(m => m.ruleId));
  assert.ok(!rules.includes("long-title"), rules.join(", "));
  assert.ok(!rules.includes("site/long-title"), rules.join(", "));
  const long = await new HtmlValidate(config).validateString(
    html.replace(SEVENTY, "x".repeat(71))
  );
  assert.ok(
    long.results
      .flatMap(r => r.messages.map(m => m.ruleId))
      .includes("site/long-title")
  );
});
