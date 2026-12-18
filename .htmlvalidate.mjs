/** @type {import("html-validate").ConfigData} */
export default {
  extends: ["html-validate:recommended"],
  rules: {
    // Shiki colors code with style attributes, and Astro's view transitions name
    // elements with them; the CSP allows style attributes for the same reason.
    "no-inline-style": "off",
  },
};
