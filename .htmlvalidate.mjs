/** @type {import("html-validate").ConfigData} */
export default {
  extends: ["html-validate:recommended"],
  rules: {
    // Shiki and the post title's view-transition-name both write style attributes.
    "no-inline-style": "off",
  },
};
