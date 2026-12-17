// Writes dist/_headers, which Cloudflare applies to every response. The
// Content-Security-Policy allows each inline script and style block the build
// emitted by its hash, so editing one can't leave the policy blocking it.
// Not Astro's security.csp: for a static build it's a <meta> tag, which
// can't set frame-ancestors.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Cloudflare ignores a _headers line longer than this.
export const MAX_LINE = 2000;

// Types a browser runs as script; anything else, like JSON-LD, is data and
// isn't subject to script-src.
const SCRIPT_TYPES = new Set(["", "text/javascript", "module"]);

/** @param {string} body */
const hash = body =>
  `'sha256-${createHash("sha256").update(body).digest("base64")}'`;

/**
 * Hashes of one page's inline scripts and style blocks, in CSP source form.
 * @param {string} html
 * @param {string} [label] where the page is, for the error
 */
export function inlineHashes(html, label = "a page") {
  /** @type {{ scripts: string[], styles: string[] }} */
  const found = { scripts: [], styles: [] };
  for (const [, tag = "", attrs = "", body = ""] of html.matchAll(
    /<(script|style)((?:[^>"]|"[^"]*")*)>([\s\S]*?)<\/\1>/gi
  )) {
    if (tag.toLowerCase() === "style") {
      found.styles.push(hash(body));
      continue;
    }
    if (/\ssrc=/i.test(attrs)) continue;
    const type = /\stype="([^"]*)"/i.exec(attrs)?.[1]?.toLowerCase() ?? "";
    if (!SCRIPT_TYPES.has(type)) continue;
    if (type === "module") {
      // Astro's client router follows one with a data: URL script, which
      // script-src blocks (astro/dist/transitions/router.js, runScripts).
      throw new Error(
        `${label} has an inline module script. Load it from a file: drop is:inline, or keep it a classic script.`
      );
    }
    found.scripts.push(hash(body));
  }
  return found;
}

/** @param {Iterable<string>} hashes */
const sources = hashes => [...new Set(hashes)].sort().join(" ");

/**
 * Pagefind runs its search index as WebAssembly. Style attributes stay
 * 'unsafe-inline': Shiki colors code with them, and hashes can't allow them.
 * @param {{ scripts: Iterable<string>, styles: Iterable<string> }} hashes
 */
export function contentSecurityPolicy({ scripts, styles }) {
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${sources(scripts)}`.trimEnd(),
    `style-src 'self' ${sources(styles)}`.trimEnd(),
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

/** @param {string} csp */
export function headersFile(csp) {
  const lines = [
    "/*",
    `  Content-Security-Policy: ${csp}`,
    "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "  Cross-Origin-Opener-Policy: same-origin",
  ];
  const long = lines.find(line => line.length > MAX_LINE);
  if (long !== undefined) {
    throw new Error(
      `_headers line is ${String(long.length)} characters; Cloudflare ignores lines over ${String(MAX_LINE)}: ${long.slice(0, 80)}…`
    );
  }
  return `${lines.join("\n")}\n`;
}

/**
 * The policy in a written _headers file, for checks that apply it.
 * @param {string} file
 */
export function cspFrom(file) {
  const csp = /^\s+Content-Security-Policy: (.+)$/m.exec(file)?.[1];
  if (csp === undefined) throw new Error("_headers has no CSP");
  return csp;
}

/** @param {string} dist */
export function writeHeaders(dist) {
  /** @type {{ scripts: string[], styles: string[] }} */
  const all = { scripts: [], styles: [] };
  for (const entry of readdirSync(dist, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile() || !entry.name.endsWith(".html")) continue;
    const path = join(entry.parentPath, entry.name);
    const { scripts, styles } = inlineHashes(readFileSync(path, "utf8"), path);
    all.scripts.push(...scripts);
    all.styles.push(...styles);
  }
  writeFileSync(
    join(dist, "_headers"),
    headersFile(contentSecurityPolicy(all))
  );
}

if (import.meta.main) writeHeaders("dist");
