const WORDS_PER_MINUTE = 230;

/** Estimated minutes to read a post's Markdown or MDX body, at least 1. */
export function readingMinutes(body: string): number {
  const text = body
    .replace(/^(?:import|export)\s.*$/gm, "")
    .replace(/<!--[\s\S]*?-->|\{\/\*[\s\S]*?\*\/\}/g, " ")
    // Same-line tags only, so a stray < swallows at most the rest of its line.
    .replace(/<\/?[a-z][\w.:-]*(?=[\s/>])[^<>\n]*>/gi, " ")
    .replace(/\]\([^)]*\)/g, "]");
  const words = text
    .split(/\s+/)
    .filter(token => /[\p{L}\p{N}]/u.test(token)).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}
