// Site rules for html-validate, loaded as a plugin by .htmlvalidate.mjs.
import { Rule } from "html-validate";

/** @type {Record<string, string>} */
const NAMED = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

/**
 * Decode the character references Astro writes into text, so a length is
 * measured as a reader sees it. An unknown named reference is left as written.
 * @param {string} text
 */
export function decodeEntities(text) {
  return text.replace(
    /&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/giu,
    /**
     * @param {string} whole
     * @param {string | undefined} dec
     * @param {string | undefined} hex
     * @param {string | undefined} name
     */
    (whole, dec, hex, name) => {
      if (dec !== undefined) return String.fromCodePoint(Number(dec));
      if (hex !== undefined)
        return String.fromCodePoint(Number.parseInt(hex, 16));
      return NAMED[String(name).toLowerCase()] ?? whole;
    }
  );
}

/**
 * html-validate's long-title measures the raw source, so `'` written as
 * `&#39;` counts as five characters. This counts the decoded title.
 * @extends {Rule<void, { maxlength: number }>}
 */
class LongTitle extends Rule {
  /** @param {Partial<{ maxlength: number }>} options */
  constructor(options) {
    super({ maxlength: 70, ...options });
  }

  /** @override */
  static schema() {
    return { maxlength: { type: "number" } };
  }

  /** @override */
  documentation() {
    return {
      description: `The page title, as a reader sees it, must be at most ${String(this.options.maxlength)} characters.`,
    };
  }

  /** @override */
  setup() {
    this.on("tag:end", event => {
      const node = event.previous;
      if (node.tagName !== "title") return;
      // UTF-16 length, as the built-in rule counts.
      const { length } = decodeEntities(node.textContent);
      if (length > this.options.maxlength) {
        this.report({
          node,
          message: `title text cannot be longer than ${String(this.options.maxlength)} characters (it is ${String(length)})`,
        });
      }
    });
  }
}

export default {
  name: "site",
  rules: { "site/long-title": LongTitle },
};
