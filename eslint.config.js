import base from "@grahamlangford/eslint-config";
import astro from "@grahamlangford/eslint-config/astro";
import node from "@grahamlangford/eslint-config/node";
import opinionated from "@grahamlangford/eslint-config/opinionated";
import react from "@grahamlangford/eslint-config/react";
import scripts, { scriptFiles } from "@grahamlangford/eslint-config/scripts";
import security from "@grahamlangford/eslint-config/security";
import typescript from "@grahamlangford/eslint-config/typescript";
import typescriptJs from "@grahamlangford/eslint-config/typescript-js";
import { defineConfig } from "eslint/config";

// Order matters: a later preset's options replace an earlier one's.
// No tests preset: it turns off type-safety, raw-HTML, and size rules that the tests here pass.
export default defineConfig(
  // .claude/worktrees holds other agent sessions' checkouts.
  {
    ignores: [
      "dist/**",
      ".astro/**",
      "public/pagefind/**",
      ".claude/worktrees/**",
    ],
  },
  base,
  // Type-aware rules. They need the generated .astro/types.d.ts, so the lint
  // script runs `astro sync` first.
  typescript,
  {
    languageOptions: {
      parserOptions: { tsconfigRootDir: import.meta.dirname },
    },
  },
  react,
  astro,
  security,
  opinionated,
  { files: scriptFiles, extends: [node] },
  typescriptJs,
  // scripts/** only: this preset would also allow console in tool config files.
  { files: ["scripts/**"], extends: [scripts] },
  // Stricter options than the presets set for these rules.
  {
    rules: {
      "max-lines": ["error", 800],
      "@typescript-eslint/no-explicit-any": ["error", { fixToUnknown: true }],
      // Spelled out: a bare "error" would keep the preset's options.
      "@eslint-community/eslint-comments/require-description": [
        "error",
        { ignore: [] },
      ],
    },
  },
  // The react preset's raw-HTML ban skips .astro files, so repeat it here.
  {
    files: ["**/*.astro"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            ":matches(Identifier, JSXIdentifier)[name='dangerouslySetInnerHTML'], Literal[value='dangerouslySetInnerHTML']",
          message:
            "Raw HTML bypasses React's escaping. Render elements instead.",
        },
      ],
    },
  }
);
