import {
  defineConfig,
  envField,
  fontProviders,
  svgoOptimizer,
} from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import { rehypeHeadingIds, unified } from "@astrojs/markdown-remark";
import rehypeCallouts from "rehype-callouts";
import {
  transformerNotationDiff,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
} from "@shikijs/transformers";
import { transformerFileName } from "./src/utils/transformers/fileName";
import { transformerStyleToClass } from "./src/utils/transformers/styleToClass";
import { abyssCodeTheme, sandCodeTheme } from "./src/utils/codeThemes";
import { rehypeTableWrapper } from "./src/utils/rehypeTableWrapper";
import { calloutIcons } from "./src/utils/calloutIcons";
import {
  inlineTocDeprecation,
  rehypeInlineToc,
} from "./src/utils/rehypeInlineToc";
import config from "./astro-paper.config";

import react from "@astrojs/react";

export default defineConfig({
  site: config.site.url,
  integrations: [
    mdx(),
    sitemap({
      filter: page =>
        config.features?.showArchives !== false || !/\/archives\/?$/.test(page),
    }),
    inlineTocDeprecation(),
    react(),
  ],
  i18n: {
    locales: ["en"],
    defaultLocale: "en",
    routing: {
      prefixDefaultLocale: false,
    },
  },
  markdown: {
    processor: unified({
      rehypePlugins: [
        rehypeHeadingIds,
        rehypeInlineToc,
        [rehypeCallouts, { callouts: calloutIcons }],
        rehypeTableWrapper,
      ],
    }),
    shikiConfig: {
      themes: { light: sandCodeTheme, dark: abyssCodeTheme },
      defaultColor: false,
      wrap: false,
      transformers: [
        transformerFileName(),
        transformerNotationHighlight(),
        transformerNotationWordHighlight(),
        transformerNotationDiff({ matchAlgorithm: "v3" }),
        transformerStyleToClass(),
      ],
    },
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      // No inline module scripts: see inlineScriptHashes in scripts/write-headers.mjs.
      assetsInlineLimit: filePath =>
        filePath.endsWith(".js") ? false : undefined,
    },
  },
  fonts: [
    {
      name: "Mona Sans",
      cssVariable: "--font-mona-sans",
      provider: fontProviders.fontsource(),
      fallbacks: ["sans-serif"],
      weights: [400, 500, 600, 700],
      styles: ["normal", "italic"],
      formats: ["woff2", "woff"],
    },
    {
      name: "Monaspace Neon",
      cssVariable: "--font-monaspace-neon",
      provider: fontProviders.fontsource(),
      fallbacks: ["monospace"],
      weights: [400, 700],
      // Fontsource has no italic files for this font since 6.0; asking for one fails the build.
      styles: ["normal"],
      formats: ["woff2", "woff"],
    },
  ],
  env: {
    schema: {
      PUBLIC_GOOGLE_SITE_VERIFICATION: envField.string({
        access: "public",
        context: "client",
        optional: true,
      }),
      // Never in production: builds drafts and future posts so the accessibility check covers them.
      INCLUDE_UNPUBLISHED: envField.boolean({
        access: "public",
        context: "server",
        default: false,
      }),
    },
  },
  experimental: {
    svgOptimizer: svgoOptimizer(),
  },
});
