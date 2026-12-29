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
  scripts,
  typescriptJs,
  // The tests preset is left out: it turns off type-safety, raw-HTML, and size
  // rules that the tests here pass.

  // The scripts preset also allows console in tool config files.
  { ignores: ["scripts/**"], rules: { "no-console": "error" } },
  // The react preset's ban, which doesn't cover .astro files.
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
