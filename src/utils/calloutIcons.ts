import { readFileSync } from "node:fs";

const icon = (name: string) =>
  readFileSync(
    new URL(`../assets/icons/callouts/${name}.svg`, import.meta.url),
    "utf8"
  );

const types: Record<string, string[]> = {
  note: ["note"],
  "clipboard-note": ["abstract", "summary", "tldr"],
  "info-box": ["info"],
  "checkbox-on": ["todo"],
  lightbulb: ["tip", "hint"],
  fire: ["important"],
  check: ["success", "check", "done"],
  "circle-question": ["question", "help", "faq"],
  "warning-diamond": ["warning", "caution", "attention"],
  close: ["failure", "fail", "missing"],
  zap: ["danger", "error"],
  bug: ["bug"],
  bulletlist: ["example"],
  "quote-text-inline": ["quote", "cite"],
};

/** rehype-callouts `callouts` option: each built-in type with a pixelarticons indicator. */
export const calloutIcons = Object.fromEntries(
  Object.entries(types).flatMap(([name, callouts]) => {
    const indicator = icon(name);
    return callouts.map(type => [type, { indicator }]);
  })
);
