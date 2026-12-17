import comments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import eslintPluginAstro from "eslint-plugin-astro";
import jsxA11y from "eslint-plugin-jsx-a11y";
import noUnsanitized from "eslint-plugin-no-unsanitized";
import regexp from "eslint-plugin-regexp";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["dist/**", ".astro/**", "public/pagefind/**"] },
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
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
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
  {
    files: ["**/*.astro"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { varsIgnorePattern: "^Props$" },
      ],
    },
  },
  // CLI scripts report their results on stdout and stderr.
  { files: ["scripts/**/*.mjs"], rules: { "no-console": "off" } },
  // Plain JS has no types to check. Last, so it also turns off the
  // type-aware rules configured above.
  {
    files: ["**/*.{js,mjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  // Same for an .astro file's <script> blocks: the processor lints each as a
  // virtual file the TypeScript project can't see, and the parse error that
  // causes is swallowed, so the whole block would go unlinted.
  {
    files: ["**/*.astro/*.{js,ts}"],
    extends: [tseslint.configs.disableTypeChecked],
  }
);
