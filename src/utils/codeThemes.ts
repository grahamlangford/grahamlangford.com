type CodePalette = {
  background: string;
  foreground: string;
  comment: string;
  keyword: string;
  string: string;
  function: string;
  type: string;
  constant: string;
  property: string;
  punctuation: string;
};

function makeCodeTheme(name: string, type: "dark" | "light", c: CodePalette) {
  return {
    name,
    type,
    colors: {
      "editor.background": c.background,
      "editor.foreground": c.foreground,
    },
    tokenColors: [
      { settings: { foreground: c.foreground } },
      {
        scope: ["comment", "punctuation.definition.comment"],
        settings: { foreground: c.comment, fontStyle: "italic" },
      },
      {
        scope: [
          "keyword",
          "storage",
          "storage.type",
          "storage.modifier",
          "keyword.control",
          "keyword.operator.new",
          "keyword.operator.expression",
          "keyword.operator.logical",
        ],
        settings: { foreground: c.keyword },
      },
      {
        scope: [
          "string",
          "string.quoted",
          "string.template",
          "punctuation.definition.string",
        ],
        settings: { foreground: c.string },
      },
      {
        scope: [
          "entity.name.function",
          "support.function",
          "meta.function-call entity.name.function",
          "entity.name.command",
        ],
        settings: { foreground: c.function },
      },
      {
        scope: [
          "entity.name.type",
          "support.type",
          "support.class",
          "entity.name.class",
          "entity.other.inherited-class",
        ],
        settings: { foreground: c.type },
      },
      {
        scope: [
          "constant.numeric",
          "constant.language",
          "constant.character",
          "support.constant",
          "variable.language",
        ],
        settings: { foreground: c.constant },
      },
      {
        scope: [
          "support.type.property-name",
          "meta.object-literal.key",
          "variable.other.property",
          "entity.name.tag",
        ],
        settings: { foreground: c.property },
      },
      {
        scope: [
          "variable.other.normal",
          "variable.parameter",
          "punctuation.definition.variable",
        ],
        settings: { foreground: c.foreground },
      },
      {
        scope: ["punctuation", "meta.brace", "keyword.operator"],
        settings: { foreground: c.punctuation },
      },
    ],
  };
}

// Every token is at least 7:1 (WCAG AAA) against its background, matching
// src/styles/theme.css; re-check contrast before changing a color.
export const abyssCodeTheme = makeCodeTheme("abyss", "dark", {
  background: "#0e2126",
  foreground: "#e3f1f1",
  comment: "#8fb3b5",
  keyword: "#22d3ee",
  string: "#facc15",
  function: "#5eead4",
  type: "#c4b5fd",
  constant: "#fda4af",
  property: "#bae6fd",
  punctuation: "#a8c7c9",
});

export const sandCodeTheme = makeCodeTheme("sand", "light", {
  background: "#f0ebdb",
  foreground: "#1d2a2c",
  comment: "#474c3f",
  keyword: "#0d4a5e",
  string: "#6b2f0c",
  function: "#0b5345",
  type: "#4a2c86",
  constant: "#8a1538",
  property: "#1d4673",
  punctuation: "#3a4446",
});
