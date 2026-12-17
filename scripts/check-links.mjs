// External URLs are skipped so CI doesn't fail when someone else's site is down.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const SOCIAL_IMAGE_META = /\s(?:property|name)="(?:og|twitter):image"/;

// Apex and www serve the same site, so compare hosts without the prefix.
/** @param {string} host */
const bareHost = host => host.replace(/^www\./, "");

// Serialized text escapes "<", so matching whole tags skips HTML shown in code samples.
/**
 * @param {string} html
 * @returns {Generator<string>}
 */
export function* urlsIn(html) {
  for (const [tag] of html.matchAll(/<[a-z](?:[^>"]|"[^"]*")*>/gi)) {
    for (const [, name, value] of tag.matchAll(
      /\s(href|src|srcset|poster|content)="([^"]*)"/gi
    )) {
      // Both groups always match; this only narrows their types.
      if (name === undefined || value === undefined) continue;
      const attr = name.toLowerCase();
      if (attr === "content" && !SOCIAL_IMAGE_META.test(tag)) continue;
      if (attr === "srcset") {
        for (const candidate of value.split(",")) {
          yield candidate.trim().split(/\s+/)[0] ?? "";
        }
      } else {
        yield value;
      }
    }
  }
}

/** @param {string} dist */
export function checkLinks(dist) {
  // Keys use "/" even on Windows, so resolves() can match URL paths.
  const files = new Set(
    readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry =>
        relative(dist, join(entry.parentPath, entry.name)).replaceAll("\\", "/")
      )
  );

  // From the build, so a domain change can't turn internal links into skipped external ones.
  const canonical = readFileSync(join(dist, "index.html"), "utf8").match(
    /<link rel="canonical" href="([^"]+)"/
  );
  const canonicalHref = canonical?.[1];
  if (canonicalHref === undefined) {
    throw new Error(`${dist}/index.html has no canonical link`);
  }
  const siteHost = bareHost(new URL(canonicalHref).hostname);

  // Cloudflare serves "/about" and "/about/" from either about.html or about/index.html.
  /** @param {string} urlPath */
  function resolves(urlPath) {
    const bare = urlPath.slice(1).replace(/\/$/, "");
    const index = bare === "" ? "index.html" : `${bare}/index.html`;
    return [bare, `${bare}.html`, index].some(candidate =>
      files.has(candidate)
    );
  }

  /** @type {string[]} */
  const broken = [];
  let checked = 0;
  for (const file of files) {
    if (!file.endsWith(".html")) continue;
    const base = `https://${siteHost}/${file.replace(/index\.html$/, "")}`;
    for (const value of urlsIn(readFileSync(join(dist, file), "utf8"))) {
      const url = URL.parse(value, base);
      if (!url) {
        broken.push(`${dist}/${file}: ${value} (unparseable URL)`);
        continue;
      }
      if (bareHost(url.hostname) !== siteHost) continue;
      checked++;
      let urlPath;
      try {
        urlPath = decodeURIComponent(url.pathname);
      } catch {
        broken.push(`${dist}/${file}: ${value} (invalid URL encoding)`);
        continue;
      }
      if (!resolves(urlPath)) broken.push(`${dist}/${file}: ${value}`);
    }
  }
  return { broken, checked };
}

if (import.meta.main) {
  const { broken, checked } = checkLinks("dist");
  if (broken.length > 0) {
    console.error(`Broken internal links (${broken.length}):`);
    for (const line of broken) console.error(`  ${line}`);
    process.exit(1);
  }
  // Zero means the host match failed, and every link was skipped as external.
  if (checked === 0) {
    console.error("No internal links found; the site host check is wrong.");
    process.exit(1);
  }
  console.log(`No broken internal links (${checked} checked).`);
}
