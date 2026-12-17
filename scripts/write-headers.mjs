// Writes dist/_headers, which Cloudflare applies to every response. The
// Content-Security-Policy allows each inline script the build emitted by its
// hash, so editing one can't leave the policy blocking it.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Cloudflare ignores a _headers line longer than this.
export const MAX_LINE = 2000;

// Types a browser runs as script; anything else, like JSON-LD, is data and
// isn't subject to script-src.
const SCRIPT_TYPES = new Set(["", "text/javascript", "module"]);

/**
 * Hashes of the inline scripts in one page, in CSP source form.
 * @param {string} html
 */
export function inlineScriptHashes(html) {
  const hashes = [];
  for (const [, attrs = "", body = ""] of html.matchAll(
    /<script((?:[^>"]|"[^"]*")*)>([\s\S]*?)<\/script>/gi
  )) {
    if (/\ssrc=/i.test(attrs)) continue;
    const type = /\stype="([^"]*)"/i.exec(attrs)?.[1]?.toLowerCase() ?? "";
    if (!SCRIPT_TYPES.has(type)) continue;
    const digest = createHash("sha256").update(body).digest("base64");
    hashes.push(`'sha256-${digest}'`);
  }
  return hashes;
}

/**
 * Pagefind runs its search index as WebAssembly. Styles stay
 * 'unsafe-inline': Shiki colors code with style attributes, which hashes
 * can't allow, and a style can't run code.
 * @param {Iterable<string>} scriptHashes
 */
export function contentSecurityPolicy(scriptHashes) {
  const scripts = [...new Set(scriptHashes)].sort();
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${scripts.join(" ")}`.trimEnd(),
    "style-src 'self' 'unsafe-inline'",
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
    "  Strict-Transport-Security: max-age=31536000",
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
  const hashes = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith(".html"))
    .flatMap(entry =>
      inlineScriptHashes(
        readFileSync(join(entry.parentPath, entry.name), "utf8")
      )
    );
  writeFileSync(
    join(dist, "_headers"),
    headersFile(contentSecurityPolicy(hashes))
  );
}

if (import.meta.main) writeHeaders("dist");
