/** @type {import("html-validate").ConfigData} */
export default {
  extends: ["html-validate:recommended"],
  rules: {
    // CSS variables only: Shiki colors each token with them. Anything else
    // belongs in a class; disable inline, with the reason, where it can't.
    "no-inline-style": ["error", { allowedProperties: [], allowVariables: true }],
  },
};
