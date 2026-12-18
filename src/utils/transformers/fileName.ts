import type { ShikiConfig } from "astro";

type ShikiTransformer = NonNullable<ShikiConfig["transformers"]>[number];

/**
 * Captions a code block that has a `file="…"` meta attribute with that file
 * name, as a tab on the block's top-left corner.
 */
export const transformerFileName = (): ShikiTransformer => ({
  root(root) {
    const file = fileFromMeta(this.options.meta?.__raw);
    const pre = root.children.find(
      (child): child is Extract<typeof child, { type: "element" }> =>
        child.type === "element" && child.tagName === "pre"
    );
    if (!file || !pre) return;

    this.addClassToHast(pre, "mt-0 rounded-tl-none");
    // In normal flow, so a long path that wraps at 320px pushes the code down
    // instead of covering what's above. One figure, because Astro keeps only
    // the highlighter's first node.
    root.children = [
      {
        type: "element",
        tagName: "figure",
        properties: { class: "my-0" },
        children: [
          {
            type: "element",
            tagName: "figcaption",
            properties: {
              // 5rem leaves the copy button (postPage.ts) clear.
              class:
                "mt-8 mb-0 w-fit max-w-[calc(100%-5rem)] px-2 py-1 text-foreground font-mono text-xs leading-4 wrap-anywhere rounded-t-md border border-b-0 bg-muted/50",
            },
            children: [{ type: "text", value: file }],
          },
          pre,
        ],
      },
    ];
  },
});

/** The `file="…"` value from a code block's meta string. */
function fileFromMeta(meta: string | undefined) {
  for (const item of meta?.split(" ") ?? []) {
    const [key, value] = item.split("=");
    if (key === "file" && value) return value.replace(/["'`]/g, "");
  }
  return undefined;
}
