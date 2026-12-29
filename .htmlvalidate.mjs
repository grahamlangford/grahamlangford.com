import site from "./scripts/html-validate-rules.mjs";

/** @type {import("html-validate").ConfigData} */
const config = {
  extends: ["html-validate:recommended"],
  plugins: [site],
  rules: {
    // Replaced by site/long-title (scripts/html-validate-rules.mjs), which counts decoded entities.
    "long-title": "off",
    "site/long-title": ["error", { maxlength: 70 }],
    // Variables only (Shiki's token colors); anything else goes in a class or an inline disable.
    "no-inline-style": ["error", { allowedProperties: [], allowVariables: true }],
  },
};

export default config;
