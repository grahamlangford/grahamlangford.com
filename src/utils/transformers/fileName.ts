import type { ShikiConfig } from "astro";

type ShikiTransformer = NonNullable<ShikiConfig["transformers"]>[number];

/**
 * CustomShiki transformer that adds file name labels to code blocks.
 *
 * This transformer looks for the `file="filename"` meta attribute in code blocks
 * and creates a styled label showing the filename. It supports two different
 * styling options and can optionally hide the green dot indicator.
 *
 * @param options - Configuration options for the transformer
 * @param options.style - The styling variant to use
 *   - `"v1"`: Tab-style with rounded top corners, positioned at top-left
 *   - `"v2"`: Badge-style with border, positioned at top-left with offset
 * @param options.hideDot - Whether to hide the green dot indicator
 */
export const transformerFileName = ({
  style = "v2",
  hideDot = false,
}: { style?: "v1" | "v2"; hideDot?: boolean } = {}): ShikiTransformer => ({
  pre(node) {
    // The post page's copy button reads this offset. Keep it negative for
    // both styles, so the button sits on the border instead of over code.
    const fileNameOffset = "-0.75rem";
    const { style: inlineStyle } = node.properties;
    node.properties.style =
      (typeof inlineStyle === "string" ? inlineStyle : "") +
      `--file-name-offset: ${fileNameOffset};`;

    const file = fileFromMeta(this.options.meta?.__raw);
    if (!file) return;

    // Add additional margin and top padding to code block
    this.addClassToHast(
      node,
      style === "v1" ? "mt-0 pt-4.5 rounded-tl-none" : "mt-8 pt-4.5"
    );

    if (style === "v1") return;

    node.children.push({
      type: "element",
      tagName: "span",
      properties: {
        class: [
          "absolute py-1 text-foreground font-mono text-xs leading-4 left-2 top-(--file-name-offset) border rounded-md bg-background",
          dotClasses(hideDot),
        ],
      },
      children: [{ type: "text", value: file }],
    });
  },
  root(root) {
    const file = fileFromMeta(this.options.meta?.__raw);
    if (!file || style !== "v1") return;

    // A caption above the block, in normal flow, so a long path that wraps at
    // 320px pushes the code down instead of covering what's above. It stops
    // short of the copy button on the block's top-right border. One figure,
    // because Astro keeps only the highlighter's first node.
    const pre = root.children.find(
      (child): child is Extract<typeof child, { type: "element" }> =>
        child.type === "element" && child.tagName === "pre"
    );
    if (!pre) return;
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
              class: [
                "relative mt-8 mb-0 w-fit max-w-[calc(100%-5rem)] py-1 text-foreground font-mono text-xs leading-4 wrap-anywhere rounded-t-md border border-b-0 bg-muted/50",
                dotClasses(hideDot),
              ],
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

function dotClasses(hideDot: boolean) {
  return hideDot
    ? "px-2"
    : "pl-4 pr-2 before:inline-block before:size-1 before:bg-green-500 before:rounded-full before:absolute before:top-[45%] before:left-2";
}
