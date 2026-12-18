import assert from "node:assert/strict";
import { test } from "node:test";

import type { Element, Root } from "hast";
import { transformerStyleToClass } from "./styleToClass.ts";

type Context = ThisParameterType<
  NonNullable<ReturnType<typeof transformerStyleToClass>["root"]>
>;

/** Runs the transformer over a pre > span > span tree with these styles. */
function transform(preStyle: string, signStyle: string) {
  const sign: Element = {
    type: "element",
    tagName: "span",
    properties: { style: signStyle },
    children: [{ type: "text", value: "+" }],
  };
  const token: Element = {
    type: "element",
    tagName: "span",
    properties: { style: "--shiki-light:#000;--shiki-dark:#fff" },
    children: [sign],
  };
  const pre: Element = {
    type: "element",
    tagName: "pre",
    properties: { class: "astro-code", style: preStyle },
    children: [token],
  };
  const root: Root = { type: "root", children: [pre] };
  const context = {
    addClassToHast(node: Element, name: string) {
      const { class: current } = node.properties;
      node.properties["class"] =
        typeof current === "string" ? `${current} ${name}` : name;
    },
  } as unknown as Context;
  transformerStyleToClass().root?.call(context, root);
  return { pre, token, sign };
}

void test("moves overflow-x and user-select into classes, keeping variables inline", () => {
  const { pre, token, sign } = transform(
    "--shiki-light:#1d2a2c;--shiki-dark:#e3f1f1; overflow-x: auto;",
    "user-select: none"
  );
  assert.equal(pre.properties["class"], "astro-code overflow-x-auto");
  assert.equal(
    pre.properties["style"],
    "--shiki-light:#1d2a2c;--shiki-dark:#e3f1f1"
  );
  assert.equal(
    token.properties["style"],
    "--shiki-light:#000;--shiki-dark:#fff"
  );
  assert.equal(sign.properties["class"], "select-none");
  assert.equal("style" in sign.properties, false);
});

void test("leaves declarations it has no class for", () => {
  const { pre } = transform("overflow-x: scroll;font-style:italic", "");
  assert.equal(pre.properties["class"], "astro-code");
  assert.equal(pre.properties["style"], "overflow-x: scroll;font-style:italic");
});
