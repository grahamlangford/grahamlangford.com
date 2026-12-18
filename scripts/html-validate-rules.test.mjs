import assert from "node:assert/strict";
import { test } from "node:test";
import { HtmlValidate } from "html-validate";
import site, { decodeEntities } from "./html-validate-rules.mjs";

const validator = new HtmlValidate({
  plugins: [site],
  rules: { "site/long-title": "error" },
});

/** @param {string} title */
async function valid(title) {
  const html = `<!doctype html><html lang="en"><head><title>${title}</title></head><body></body></html>`;
  return (await validator.validateString(html)).valid;
}

test("decodes numeric and named references", () => {
  assert.equal(
    decodeEntities("a&#39;b&#x27;c&amp;d&quot;e&lt;f&gt;g"),
    "a'b'c&d\"e<f>g"
  );
  assert.equal(decodeEntities("&bogus; stays"), "&bogus; stays");
});

test("counts an encoded apostrophe as one character", async () => {
  const seventy =
    "Measured compliance for my agents&#39; PR descriptions | Still in the Loop";
  assert.equal(decodeEntities(seventy).length, 70);
  assert.equal(await valid(seventy), true);
});

test("still fails a title over 70 characters", async () => {
  assert.equal(await valid("x".repeat(71)), false);
  assert.equal(await valid("&#39;".repeat(71)), false);
});
