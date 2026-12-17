import comments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import eslintPluginAstro from "eslint-plugin-astro";
import jsxA11y from "eslint-plugin-jsx-a11y";
import noUnsanitized from "eslint-plugin-no-unsanitized";
import regexp from "eslint-plugin-regexp";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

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
  {
    linterOptions: {
      reportUnusedDisableDirectives: "error",
      reportUnusedInlineConfigs: "error",
    },
  },

  // Type-aware rules. They need the generated .astro/types.d.ts, so the lint
  // script runs `astro sync` first.
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: [".astro"],
      },
    },
  },
  eslintPluginAstro.configs.recommended,
  eslintPluginAstro.configs["jsx-a11y-strict"],
  // The astro/jsx-a11y rules above only run on .astro files.
  { files: ["**/*.{jsx,tsx}"], ...jsxA11y.flatConfigs.strict },

  comments.recommended,
  regexp.configs["flat/recommended"],
  noUnsanitized.configs.recommended,

  {
    rules: {
      "@eslint-community/eslint-comments/require-description": "error",
      // Options replace strict's rather than merge, so restate them all.
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        {
          allowAny: false,
          allowBoolean: false,
          allowNever: false,
          allowNullish: false,
          allowNumber: true,
          allowRegExp: false,
        },
      ],
      "astro/no-set-html-directive": "error",
      "no-console": "error",
      // node:test tracks top-level test()/describe() calls, so their promises need no await.
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            {
              from: "package",
              package: "node:test",
              name: ["test", "describe"],
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        // Match the name wherever it appears, not one node shape per bypass.
        {
          selector:
            ":matches(Identifier, JSXIdentifier)[name='dangerouslySetInnerHTML'], Literal[value='dangerouslySetInnerHTML']",
          message:
            "Raw HTML bypasses React's escaping. Render elements instead.",
        },
      ],
      complexity: ["error", 15],
      "max-depth": ["error", 4],
      "max-lines": ["error", 800],
      "max-nested-callbacks": ["error", 3],
      "max-params": ["error", 4],
    },
  },
  // Astro reads a component's props from a type named Props, unused or not.
  // astro-eslint-parser takes `project`, not `projectService`.
  {
    files: ["**/*.astro"],
    languageOptions: {
      parserOptions: { projectService: false, project: true },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { varsIgnorePattern: "^Props$" },
      ],
    },
  },
  // CLI scripts report their results on stdout and stderr.
  { files: ["scripts/**/*.mjs"], rules: { "no-console": "off" } },
  // No types for .astro <script> blocks, which lint as virtual files outside
  // the TS project. Last, so it overrides the type-aware rules.
  {
    files: ["**/*.astro/*.{js,ts}"],
    extends: [tseslint.configs.disableTypeChecked],
  }
);
