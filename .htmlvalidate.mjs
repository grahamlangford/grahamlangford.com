/** @type {import("html-validate").ConfigData} */
export default {
  extends: ["html-validate:recommended"],
  rules: {
    // Variables only (Shiki's token colors); anything else goes in a class or an inline disable.
    "no-inline-style": ["error", { allowedProperties: [], allowVariables: true }],
  },
};
