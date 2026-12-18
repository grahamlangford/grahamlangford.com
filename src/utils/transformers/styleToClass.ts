import type { ShikiConfig } from "astro";

type ShikiTransformer = NonNullable<ShikiConfig["transformers"]>[number];
type Node = Parameters<
  NonNullable<ShikiTransformer["root"]>
>[0]["children"][number];

// Declarations Shiki writes, as the utility class that replaces each. Its color
// variables stay inline: they differ per token.
const CLASSES = new Map([
  ["overflow-x:auto", "overflow-x-auto"],
  ["user-select:none", "select-none"],
]);

/** Moves the fixed declarations in Shiki's style attributes into classes. */
export const transformerStyleToClass = (): ShikiTransformer => ({
  root(root) {
    const visit = (node: Node) => {
      if (node.type !== "element") return;
      const { style } = node.properties;
      if (typeof style === "string") {
        const kept: string[] = [];
        for (const declaration of style.split(";")) {
          const key = declaration.replaceAll(/\s/g, "");
          const name = CLASSES.get(key);
          if (name) this.addClassToHast(node, name);
          else if (key) kept.push(declaration.trim());
        }
        if (kept.length > 0) node.properties.style = kept.join(";");
        else delete node.properties.style;
      }
      node.children.forEach(visit);
    };
    root.children.forEach(visit);
  },
});
