// Checks only links within the site: external URLs are skipped so CI
// doesn't fail when someone else's site is down.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

const DIST = "dist";
const SITE_HOST = "grahamlangford.com";

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(path);
    return entry.name.endsWith(".html") ? [path] : [];
  });
}

// Cloudflare serves "/about" and "/about/" from either about.html or about/index.html.
function resolves(urlPath) {
  const bare = urlPath.replace(/\/$/, "");
  const candidates = [urlPath, `${bare}.html`, `${bare}/index.html`];
  return candidates.some(candidate => {
    const file = join(DIST, candidate);
    return existsSync(file) && statSync(file).isFile();
  });
}

function toSitePath(value, pageUrlPath) {
  if (/^(mailto|tel|javascript|data):/i.test(value)) return null;
  if (value.startsWith("#")) return null;
  let url;
  try {
    url = new URL(value, `https://${SITE_HOST}${pageUrlPath}`);
  } catch {
    return null;
  }
  if (url.hostname !== SITE_HOST) return null;
  return decodeURIComponent(url.pathname);
}

const broken = [];
for (const file of htmlFiles(DIST)) {
  const pageUrlPath =
    "/" + posix.relative(DIST, file.split("\\").join("/")).replace(/index\.html$/, "");
  const html = readFileSync(file, "utf8");
  for (const [, value] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const urlPath = toSitePath(value, pageUrlPath);
    if (urlPath !== null && !resolves(urlPath)) {
      broken.push(`${file}: ${value}`);
    }
  }
}

if (broken.length > 0) {
  console.error(`Broken internal links (${broken.length}):`);
  for (const line of broken) console.error(`  ${line}`);
  process.exit(1);
}
console.log("No broken internal links.");
