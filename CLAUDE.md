# grahamlangford.com

Graham Langford's blog on agentic programming: guardrails, hooks, skills, and routines.
Astro 7 + the AstroPaper theme (v7.2.1), deployed as static files to Cloudflare.

Graham's pronouns are they/them. Never write he/him/his about Graham in posts, commits, or PRs.

## Commands

- `pnpm dev`: local dev server
- `pnpm build`: `astro check`, build, Pagefind index, then `dist/_headers` (security headers, security.txt's
  content type, and a CSP that allows each inline script by its hash, so scripts need no CSP edit; a new outside
  origin, like a font, embed, or analytics, does, in `scripts/write-headers.mjs`). Must pass before
  any commit.
- `pnpm lint` (runs `astro sync` first, for type-aware rules) and `pnpm format:check`; `pnpm format` fixes formatting.
- `pnpm knip`: unused files, exports, and dependencies.
- `pnpm test`: unit tests for the scripts in `scripts/` and the helpers in `src/` (`*.test.ts` beside the file they test).
  `scripts/*.browser.test.mjs` run page fixtures in Chrome, so they need Chrome installed.
- `pnpm check:a11y`: after a build, runs axe (WCAG 2.2 AA, plus the AAA contrast, link-purpose, and meta-refresh rules) on every page in the
  sitemap and the 404, in light and dark themes, with the mobile menu open (and checks that Escape closes it, refocusing its button), and a post's
  lightbox once a post has an image it opens. Each page, and the open mobile menu, is also checked at 320px wide,
  plain and with WCAG 1.4.12 text spacing, for sideways scrolling and clipped text, and with text
  spacing at the width it loaded at, for clipped text (`scripts/reflow.mjs`).
  Needs Chrome installed. Build with `INCLUDE_UNPUBLISHED=true` to check drafts and future posts too. Never
  set it as a Cloudflare build variable: Workers Builds applies those to production as well.
- `pnpm check:spelling`: codespell over the repo (common misspellings only, so jargon passes).
  Needs codespell at the version `.github/codespell/requirements.txt` pins (`uv tool install`).
  Accepted spellings go in `.codespellrc`.
- `pnpm check:omnicaliber`: OmniCaliber's cross-file checks (`omnicaliber.json5`). `omnicaliber/sync`
  flags a PR that changes a code block linked to a `CLAUDE.md` section without changing that
  section, and `omnicaliber/references-exist` flags a repo path in `CLAUDE.md` that doesn't exist.
  Needs the CLI at the version `omnicaliber/version` pins; `omnicaliber/README.md` covers installing,
  linking, and the update routine. Known rough spots are in `omnicaliber/DOGFOOD.md`; add what you hit there.
- `pnpm check:grammar`: Harper over `src/content` (posts and pages), offline. MDX syntax is
  skipped. To silence one false positive, put `{/* grammar-ignore-next */}` (MDX) or
  `<!-- grammar-ignore-next -->` (Markdown) on the line before the paragraph. Rules off
  site-wide, with reasons, are in `scripts/check-grammar.mjs`.
- `pnpm check:links`: after a build, fails when a page links or embeds (`href`, `src`, `srcset`, `poster`, social-card image) a file missing from `dist/`.
- `pnpm check:csp`: after a build, loads every page in Chrome under the CSP from `dist/_headers`
  and fails on anything it blocks, including a search, the theme toggle, and a client-side
  navigation. Needs Chrome installed.
- `pnpm check:html`: after a build, html-validate's recommended rules (`.htmlvalidate.mjs`), on every
  page in `dist/`, except Pagefind's. Disable a rule for one element with
  `<!-- [html-validate-disable-next <rule>: <why>] -->`. A `style` attribute may set CSS
  variables only (Shiki's token colors); put anything else in a class.
  `long-title` is replaced by `site/long-title` (`scripts/html-validate-rules.mjs`), which
  counts the title with character references decoded.
- `pnpm check:size`: after a build, fails when a page's JavaScript or CSS, gzipped, passes its
  budget in `scripts/check-size.mjs`: every script and stylesheet the page names, and the
  chunks and islands they import. A page that needs more gets its own entry in `PAGE_BUDGETS`,
  with a reason, at most 25% above what it uses; an entry for a page within `BUDGETS` fails.
  Raise the site-wide `BUDGETS` only for a change every page carries. With `INCLUDE_UNPUBLISHED=true`,
  drafts and future posts are checked too, and an entry for a page that isn't built fails.

CI is five required workflows, whose jobs run in parallel: Workflow audit (zizmor,
actionlint), Lint (`lint`, `format:check`, `knip`, `check:spelling`, `check:grammar`), Test
(`test`), Build (`build`, then `check:links`, `check:csp`, `check:size`, `check:html`, and `wrangler deploy --dry-run`, then a build with drafts and `check:size` and `check:html` again), and Accessibility (a
build that includes unpublished posts, then `check:a11y`). Jobs share `.github/actions/setup`. External links (lychee, config in `lychee.toml`) is
not required: it runs weekly, on demand, and on PRs that change it, since other sites go down. Don't
path-filter a required workflow: a required check that never runs blocks the PR.
OmniCaliber is not required either: it's alpha software, pinned to the newest release that's 7 days
old, about a week behind, and a release can change what it reports. Each day it also runs that release against the pinned one,
and while it's newer, opens or refreshes one update PR as a GitHub App and waits for the required
checks. It fails only when that didn't work; GitHub emails the failure.

Production, also not required, runs `node scripts/check-production.mjs` once a day against the live
site, including each page's headers against the ones `scripts/write-headers.mjs` writes. It never
runs on a PR. GitHub emails a failed scheduled run to whoever last changed its cron line. Run it by hand from
the Actions tab after a deploy. GitHub pauses scheduled workflows after 60 days with no commits, and
emails before it does.
UptimeRobot (free plan) checks the homepage, `/search`, and `/rss.xml` every 5 minutes and emails on
an outage; this workflow covers what it can't: headers, redirects, the 404 page, the newest post, and
`public/.well-known/security.txt`: the check fails 30 days before its `Expires`, so renew it to
under a year out.

## Guardrails

Fix the code, not the guardrail. If a rule is wrong for one line, disable it for that line only,
naming the rule and the reason: `// eslint-disable-next-line <rule> -- <why>`. A disable with no
reason, or one that no longer suppresses anything, fails lint.
An `eslint-disable` comment also fails lint for the type-safety rules: `no-explicit-any`, `no-unsafe-*`,
`no-floating-promises`, `no-misused-promises`, and `switch-exhaustiveness-check`.

- **ESLint**: the presets in `@grahamlangford/eslint-config`, which bring type-aware `typescript-eslint`
  (strict), `regexp` (including ReDoS), accessibility (`jsx-a11y` strict), React and hooks rules,
  `no-unsanitized` and bans on `set:html` and `dangerouslySetInnerHTML` for XSS, size limits, and naming
  rules. `<script>` blocks in `.astro` files get every rule but the type-aware ones.
  `eslint.config.js` leaves out the `tests` preset, so tests follow the same rules as other code.
- **TypeScript**: Astro's `strictest` config, except `exactOptionalPropertyTypes`, with `checkJs`, so
  plain JavaScript is type-checked too: type it with JSDoc. Prefer a processed `<script>` (or a
  module in `src/scripts`) to `is:inline`, which only the pre-paint theme script and JSON-LD need.
- **Supply chain** (`pnpm-workspace.yaml`): a release must be 7 days old to install; provenance
  can't be downgraded; transitive dependencies come from the registry only; only packages in
  `allowBuilds` run install scripts. Linters and formatters are pinned exactly.
  Dependabot's cooldown matches. A security fix that can't wait gets an exact
  `minimumReleaseAgeExclude` entry with the date it clears.
- **Workflows**: actions are pinned to commit SHAs with the tag in a comment, default
  `permissions: {}`, no persisted checkout credentials. A new job in a required workflow must be added to
  the `main` ruleset's required checks.
<!-- omnicaliber-label: agent-turns -->

- **Agent turns**: a `Stop` hook (`.claude/settings.json`, `scripts/claude-stop-check.mjs`) runs
  `astro check`, ESLint, and Prettier before a turn ends and sends any errors back to fix. A tree
  that already passed is skipped. It gives up after 3 retries in a turn, and stays out of the way
  when dependencies aren't installed.

<!-- omnicaliber-label-end -->

Node 24 (`.node-version`), pnpm version pinned in `package.json` `packageManager`.

## Writing posts

Posts live in `src/content/posts/` as `.md`, or `.mdx` when they embed components.
The file name is the URL slug: `my-post.md` → `/posts/my-post/`.

Front matter is validated by the Zod schema in `src/content.config.ts`. A bad field fails
`pnpm build`, drafts included, so run the build after every post edit.

<!-- omnicaliber-label: post-front-matter -->

```yaml
---
title: "Plain, specific title"
description: "One or two sentences. Used for SEO, RSS, and the social card."
pubDatetime: 2026-12-17T09:00:00-06:00 # ISO 8601 with offset, unquoted; dates read in America/Chicago
modDatetime: 2026-12-29T09:00:00-06:00 # omit on new posts; for changes a reader would care about. Shows "Updated" when later than the publish day
draft: true # keep true until Graham says to publish
tags:
  - hooks # lowercase, reuse existing tags before inventing new ones
---
```

<!-- omnicaliber-label-end -->

Rules:

- **Never publish on your own.** New posts start with `draft: true`. Only Graham flips it.
- **Graham's voice, not yours.** Don't invent experiences, results, or opinions for Graham.
  Leave a `TODO(graham):` note where a claim needs their input.
- **Use the Oxford comma.** `pnpm check:grammar` misses some lists whose items run to several words
  ("a full-stack developer, a software architect and a tech lead"), so check those by eye.
- **Test every code snippet** (shell, JSON, hook scripts) in a throwaway location before it
  goes in a post, and say which tool version it was tested with.
- **No secrets or employer internals.** No tokens, internal URLs, customer names, or
  private repo paths. Redact to generic examples.
- Code blocks: give a language, and a file name where it helps (` ```json file=".claude/settings.json" `).
  Shiki notation comments work: `// [!code highlight]`, `// [!code ++]`, `// [!code --]`.
<!-- omnicaliber-disable-next-line omnicaliber/references-exist: the directory arrives with the first React component -->
- React components go in `src/components/react/` and are imported in `.mdx` posts with a
  `client:visible` directive. Only use one when interaction teaches something text can't;
  each one adds JavaScript to that post. React alone is about 69 kB gzipped, so a post with one
  needs its own entry in `PAGE_BUDGETS` (`scripts/check-size.mjs`), in the PR that adds it.

## Analytics

<!-- omnicaliber-label: analytics -->

Cloudflare Web Analytics, cookie-free, is turned on in the Cloudflare dashboard with automatic
setup. Cloudflare injects its beacon at the edge and it reports to this origin's `/cdn-cgi/rum`,
so the CSP allows only the beacon script and its versioned paths (`OUTSIDE_SCRIPTS` in `scripts/write-headers.mjs`). The
beacon isn't in `dist/`, so `check:size` and `check:csp` don't see it. That's deliberate: its
10 kB gzipped (measured 2026-12-18) is approved and left out of the JS budgets, so don't raise
them for it.

<!-- omnicaliber-label-end -->

## Site config

Edit `astro-paper.config.ts` for title, socials, and features. `src/config.ts` only applies
defaults; don't edit it.

## Deploy

`main` only changes through pull requests: a ruleset blocks direct pushes and allows only
squash merges. Work on a branch, open a PR, and leave merging to Graham.
Open PRs ready for review, never as drafts, even from a background session.

Each merge to `main` deploys via Cloudflare Workers Builds (build `pnpm build`, deploy
`npx wrangler deploy`, config in `wrangler.jsonc`). PR branches get preview URLs.
