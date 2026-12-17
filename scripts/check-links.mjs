// Checks only links within the site: external URLs are skipped so CI
// doesn't fail when someone else's site is down.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIST = "dist";

// Relative paths with forward slashes, e.g. "posts/foo/index.html".
const files = new Set(
  readdirSync(DIST, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry =>
      join(entry.parentPath, entry.name).slice(DIST.length + 1).replaceAll("\\", "/")
    )
);

// Read the host from the build so a domain change in astro-paper.config.ts
// can't silently turn every absolute internal link into a skipped external one.
const siteHost = new URL(
  readFileSync(join(DIST, "index.html"), "utf8").match(
    /<link rel="canonical" href="([^"]+)"/
  )[1]
).hostname;

// Cloudflare serves "/about" and "/about/" from either about.html or about/index.html.
function resolves(urlPath) {
  const bare = urlPath.slice(1).replace(/\/$/, "");
  const index = bare === "" ? "index.html" : `${bare}/index.html`;
  return [bare, `${bare}.html`, index].some(candidate => files.has(candidate));
}

const broken = [];
for (const file of files) {
  if (!file.endsWith(".html")) continue;
  const base = `https://${siteHost}/${file.replace(/index\.html$/, "")}`;
  const html = readFileSync(join(DIST, file), "utf8");
  for (const [, value] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const url = URL.parse(value, base);
    if (url?.hostname !== siteHost) continue;
    if (!resolves(decodeURIComponent(url.pathname))) {
      broken.push(`dist/${file}: ${value}`);
    }
  }
}

if (broken.length > 0) {
  console.error(`Broken internal links (${broken.length}):`);
  for (const line of broken) console.error(`  ${line}`);
  process.exit(1);
}
console.log("No broken internal links.");
