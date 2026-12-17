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
 * @param options.style - The styling variant to use (default `"v2"`)
 *   - `"v1"`: Tab-style with rounded top corners, positioned at top-left
 *   - `"v2"`: Badge-style with border, positioned at top-left with offset
 * @param options.hideDot - Whether to hide the green dot indicator (default `false`)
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

    const raw = this.options.meta?.__raw?.split(" ");

    if (!raw) return;

    const metaMap = new Map<string, string>();

    for (const item of raw) {
      const [key, value] = item.split("=");
      if (!key || !value) continue;
      metaMap.set(key, value.replace(/["'`]/g, ""));
    }

    const file = metaMap.get("file");

    if (!file) return;

    // Add additional margin and top padding to code block
    this.addClassToHast(
      node,
      `mt-8 pt-4.5 ${style === "v1" ? "rounded-tl-none" : ""}`
    );

    // Add file name to code block
    node.children.push({
      type: "element",
      tagName: "span",
      properties: {
        class: [
          "absolute py-1 text-foreground font-mono text-xs leading-4",
          hideDot
            ? "px-2"
            : "pl-4 pr-2 before:inline-block before:size-1 before:bg-green-500 before:rounded-full before:absolute before:top-[45%] before:left-2",
          style === "v1"
            ? "left-0 -top-6 rounded-t-md border border-b-0 bg-muted/50"
            : "left-2 top-(--file-name-offset) border rounded-md bg-background",
        ],
      },
      children: [
        {
          type: "text",
          value: file,
        },
      ],
    });
  },
});
