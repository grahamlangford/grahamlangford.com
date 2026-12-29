// Script hashes come from the build, so editing an inline script can't leave the CSP blocking it.
// Not Astro's security.csp: a static build gets a <meta> CSP, which can't set frame-ancestors.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Cloudflare ignores a _headers line longer than this.
export const MAX_LINE = 2000;

// JSON-LD and other data blocks aren't script. A JS type missing here goes
// unhashed, so the CSP blocks it and check:a11y reports it.
const SCRIPT_TYPES = new Set([
  "",
  "text/javascript",
  "application/javascript",
  "text/ecmascript",
  "module",
]);

/**
 * One page's inline scripts that run, with their types: not src scripts, and
 * not data blocks like JSON-LD.
 * @param {string} html
 */
export function inlineScripts(html) {
  const scripts = [];
  for (const [, attrs = "", body = ""] of html.matchAll(
    /<script((?:[^>"]|"[^"]*")*)>([\s\S]*?)<\/script[^>]*>/gi
  )) {
    if (/\ssrc\s*=/i.test(attrs)) {
      continue;
    }
    const [, double, single, bare] =
      /\stype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(attrs) ?? [];
    const type = (double ?? single ?? bare ?? "").trim().toLowerCase();
    if (SCRIPT_TYPES.has(type)) {
      scripts.push({ type, body });
    }
  }
  return scripts;
}

/**
 * Hashes of one page's inline scripts, in CSP source form.
 * @param {string} html
 * @param {string} [label] where the page is, for the error
 */
export function inlineScriptHashes(html, label = "a page") {
  return inlineScripts(html).map(({ type, body }) => {
    if (type === "module") {
      // Astro's client router follows one with a data: URL script, which
      // script-src blocks (astro/dist/transitions/router.js, runScripts).
      throw new Error(
        `${label} has an inline module script. Load it from a file: drop is:inline, or keep it a classic script.`
      );
    }
    // The browser hashes the text after the parser turns CR LF into LF.
    const text = body.replace(/\r\n?/g, "\n");
    return `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
  });
}

// Cloudflare Web Analytics' beacon, injected at the edge, not in dist/. The trailing-slash
// source also matches the versioned path (beacon.min.js/v…) that automatic setup injects.
// omnicaliber-sync-begin: /CLAUDE.md#analytics
const OUTSIDE_SCRIPTS = [
  "https://static.cloudflareinsights.com/beacon.min.js",
  "https://static.cloudflareinsights.com/beacon.min.js/",
];
// omnicaliber-sync-end

/**
 * The site's CSP; 'wasm-unsafe-eval' is for Pagefind. Styles stay 'unsafe-inline': hashing Shiki's style
 * attributes and Astro's style block per transition:name would outgrow Cloudflare's line limit.
 * @param {Iterable<string>} scriptHashes
 */
export function contentSecurityPolicy(scriptHashes) {
  const scripts = [...new Set(scriptHashes)].sort().join(" ");
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${OUTSIDE_SCRIPTS.join(" ")} ${scripts}`.trimEnd(),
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

export const SECURITY_TXT = "/.well-known/security.txt";
export const SECURITY_TXT_TYPE = "text/plain; charset=utf-8";

/**
 * The headers every page gets, as [name, value] pairs.
 * @param {string} csp
 * @returns {[string, string][]}
 */
export function pageHeaders(csp) {
  return [
    ["Content-Security-Policy", csp],
    ["Strict-Transport-Security", "max-age=31536000; includeSubDomains"],
    ["X-Content-Type-Options", "nosniff"],
    ["Referrer-Policy", "strict-origin-when-cross-origin"],
    [
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    ],
    ["Cross-Origin-Opener-Policy", "same-origin"],
  ];
}

/** @param {string} csp */
export function headersFile(csp) {
  const lines = [
    "/*",
    ...pageHeaders(csp).map(([name, value]) => `  ${name}: ${value}`),
    "",
    // RFC 9116 requires the charset, and Cloudflare sends .txt files as bare text/plain.
    SECURITY_TXT,
    `  Content-Type: ${SECURITY_TXT_TYPE}`,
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
  if (csp === undefined) {
    throw new Error("_headers has no CSP");
  }
  return csp;
}

/** @param {string} dist */
export function writeHeaders(dist) {
  const hashes = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith(".html"))
    .flatMap(entry => {
      const path = join(entry.parentPath, entry.name);
      return inlineScriptHashes(readFileSync(path, "utf8"), path);
    });
  writeFileSync(
    join(dist, "_headers"),
    headersFile(contentSecurityPolicy(hashes))
  );
}

if (import.meta.main) {
  writeHeaders("dist");
}
