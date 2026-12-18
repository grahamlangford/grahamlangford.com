/** @type {import("html-validate").ConfigData} */
export default {
  extends: ["html-validate:recommended"],
  rules: {
    // Shiki and Astro's view transitions both write style attributes.
    "no-inline-style": "off",
  },
};
