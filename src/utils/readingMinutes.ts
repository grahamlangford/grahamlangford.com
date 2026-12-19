const WORDS_PER_MINUTE = 230;

/** Estimated minutes to read a post's Markdown or MDX body, at least 1. */
export function readingMinutes(body: string): number {
  const text = body
    .replace(/^(?:import|export)\s.*$/gm, "")
    .replace(/<!--[\s\S]*?-->|\{\/\*[\s\S]*?\*\/\}/g, " ")
    // One-line tags only, so a stray < in code or prose can't swallow text.
    .replace(/<\/?[a-z][\w.:-]*(?=[\s/>])[^<>\n]*>/gi, " ")
    .replace(/\]\([^)]*\)/g, "]");
  const words = text
    .split(/\s+/)
    .filter(token => /[\p{L}\p{N}]/u.test(token)).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}
