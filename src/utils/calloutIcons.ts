import { readFileSync } from "node:fs";

const icon = (name: string) =>
  readFileSync(
    new URL(`../assets/icons/callouts/${name}.svg`, import.meta.url),
    "utf8"
  );

const types: Record<string, string[]> = {
  note: ["note"],
  "clipboard-text": ["abstract", "summary", "tldr"],
  info: ["info"],
  "check-square": ["todo"],
  lightbulb: ["tip", "hint"],
  fire: ["important"],
  check: ["success", "check", "done"],
  question: ["question", "help", "faq"],
  warning: ["warning", "caution", "attention"],
  x: ["failure", "fail", "missing"],
  lightning: ["danger", "error"],
  bug: ["bug"],
  "list-bullets": ["example"],
  quotes: ["quote", "cite"],
};

/** rehype-callouts `callouts` option: each built-in type with a Phosphor indicator. */
export const calloutIcons = Object.fromEntries(
  Object.entries(types).flatMap(([name, callouts]) => {
    const indicator = icon(name);
    return callouts.map(type => [type, { indicator }]);
  })
);
