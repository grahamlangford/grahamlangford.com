// Site rules for html-validate, loaded as a plugin by .htmlvalidate.mjs.
import { Rule } from "html-validate";

/** @type {Record<string, string>} */
const NAMED = {
  amp: "&",
  AMP: "&",
  lt: "<",
  LT: "<",
  gt: ">",
  GT: ">",
  quot: '"',
  QUOT: '"',
  apos: "'",
  nbsp: "\u00a0",
};

/** @param {number} code */
function fromCode(code) {
  // A browser shows U+FFFD for these.
  const invalid =
    code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff);
  return invalid ? "\ufffd" : String.fromCodePoint(code);
}

/**
 * Names are case-sensitive, as in HTML, so `AMP` and `amp` are separate entries.
 * Other named references stay encoded, so they count long.
 * @param {string} text
 */
export function decodeEntities(text) {
  return text.replace(
    /&(?:#(\d+)|#[xX]([\da-fA-F]+)|([a-zA-Z]+));/gu,
    /**
     * @param {string} whole
     * @param {string | undefined} dec
     * @param {string | undefined} hex
     * @param {string | undefined} name
     */
    (whole, dec, hex, name) => {
      if (dec !== undefined) {
        return fromCode(Number(dec));
      }
      if (hex !== undefined) {
        return fromCode(Number.parseInt(hex, 16));
      }
      return NAMED[String(name)] ?? whole;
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
      if (node.tagName !== "title") {
        return;
      }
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
