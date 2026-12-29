import kebabcase from "lodash.kebabcase";
import slugify from "slugify";

const hasNonLatin = (text: string): boolean => /\P{ASCII}/u.test(text);

/**
 * Slugify a string using a hybrid approach:
 * - Latin strings: slugify (e.g. "E2E Testing" → "e2e-testing")
 * - Strings with non-Latin chars: lodash.kebabcase (preserves non-Latin chars)
 */
export const slugifyString = (text: string): string => {
  if (hasNonLatin(text)) {
    return kebabcase(text);
  }
  return slugify(text, { lower: true });
};

export const slugifyAll = (texts: string[]) =>
  texts.map(text => slugifyString(text));
