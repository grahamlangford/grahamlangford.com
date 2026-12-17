/**
 * Rehype plugin that wraps each table in a focusable, horizontally scrollable
 * `div.table-wrapper`, so wide tables scroll inside the post on small screens
 * instead of widening the page. `tabindex="0"` lets keyboard users scroll it.
 *
 * Tables inside `<ResponsiveTable>` (MDX) are skipped: it has its own wrapper.
 */
import type { Element, Root, RootContent } from "hast";

export const rehypeTableWrapper = () => (tree: Root) => {
  const wrap = (node: Root | RootContent) => {
    if (!("children" in node)) return;
    // An MDX JSX element: hast's types don't include it.
    if ((node as { name?: string }).name === "ResponsiveTable") return;

    node.children = node.children.map((child): typeof child => {
      if (child.type === "element" && child.tagName === "table") {
        return {
          type: "element",
          tagName: "div",
          properties: { className: ["table-wrapper"], tabIndex: 0 },
          children: [child],
        } satisfies Element;
      }
      wrap(child);
      return child;
    });
  };

  wrap(tree);
};
