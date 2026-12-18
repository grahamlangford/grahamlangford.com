import site from "./scripts/html-validate-rules.mjs";

/** @type {import("html-validate").ConfigData} */
export default {
  extends: ["html-validate:recommended"],
  plugins: [site],
  rules: {
    // The built-in rule counts `&#39;` as five characters; ours measures the decoded title.
    "long-title": "off",
    "site/long-title": ["error", { maxlength: 70 }],
    // Variables only (Shiki's token colors); anything else goes in a class or an inline disable.
    "no-inline-style": ["error", { allowedProperties: [], allowVariables: true }],
  },
};
