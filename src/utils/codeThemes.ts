// Shiki themes for code blocks, built from the palettes in src/styles/theme.css:
// Abyss for dark mode, Sand for light mode. Every token is at least 7:1 (WCAG AAA)
// against its background; re-check contrast before changing a color.
export const abyssCodeTheme = {
  name: "abyss",
  type: "dark" as const,
  colors: {
    "editor.background": "#0e2126",
    "editor.foreground": "#e3f1f1",
  },
  tokenColors: [
    { settings: { foreground: "#e3f1f1" } },
    {
      scope: ["comment", "punctuation.definition.comment"],
      settings: { foreground: "#8fb3b5", fontStyle: "italic" },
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
      settings: { foreground: "#22d3ee" },
    },
    {
      scope: [
        "string",
        "string.quoted",
        "string.template",
        "punctuation.definition.string",
      ],
      settings: { foreground: "#facc15" },
    },
    {
      scope: [
        "entity.name.function",
        "support.function",
        "meta.function-call entity.name.function",
        "entity.name.command",
      ],
      settings: { foreground: "#5eead4" },
    },
    {
      scope: [
        "entity.name.type",
        "support.type",
        "support.class",
        "entity.name.class",
        "entity.other.inherited-class",
      ],
      settings: { foreground: "#c4b5fd" },
    },
    {
      scope: [
        "constant.numeric",
        "constant.language",
        "constant.character",
        "support.constant",
        "variable.language",
      ],
      settings: { foreground: "#fda4af" },
    },
    {
      scope: [
        "support.type.property-name",
        "meta.object-literal.key",
        "variable.other.property",
        "entity.name.tag",
      ],
      settings: { foreground: "#bae6fd" },
    },
    {
      scope: [
        "variable.other.normal",
        "variable.parameter",
        "punctuation.definition.variable",
      ],
      settings: { foreground: "#e3f1f1" },
    },
    {
      scope: ["punctuation", "meta.brace", "keyword.operator"],
      settings: { foreground: "#a8c7c9" },
    },
  ],
};

export const sandCodeTheme = {
  name: "sand",
  type: "light" as const,
  colors: {
    "editor.background": "#f0ebdb",
    "editor.foreground": "#1d2a2c",
  },
  tokenColors: [
    { settings: { foreground: "#1d2a2c" } },
    {
      scope: ["comment", "punctuation.definition.comment"],
      settings: { foreground: "#474c3f", fontStyle: "italic" },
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
      settings: { foreground: "#0d4a5e" },
    },
    {
      scope: [
        "string",
        "string.quoted",
        "string.template",
        "punctuation.definition.string",
      ],
      settings: { foreground: "#6b2f0c" },
    },
    {
      scope: [
        "entity.name.function",
        "support.function",
        "meta.function-call entity.name.function",
        "entity.name.command",
      ],
      settings: { foreground: "#0b5345" },
    },
    {
      scope: [
        "entity.name.type",
        "support.type",
        "support.class",
        "entity.name.class",
        "entity.other.inherited-class",
      ],
      settings: { foreground: "#4a2c86" },
    },
    {
      scope: [
        "constant.numeric",
        "constant.language",
        "constant.character",
        "support.constant",
        "variable.language",
      ],
      settings: { foreground: "#8a1538" },
    },
    {
      scope: [
        "support.type.property-name",
        "meta.object-literal.key",
        "variable.other.property",
        "entity.name.tag",
      ],
      settings: { foreground: "#1d4673" },
    },
    {
      scope: [
        "variable.other.normal",
        "variable.parameter",
        "punctuation.definition.variable",
      ],
      settings: { foreground: "#1d2a2c" },
    },
    {
      scope: ["punctuation", "meta.brace", "keyword.operator"],
      settings: { foreground: "#3a4446" },
    },
  ],
};
