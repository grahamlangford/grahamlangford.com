# grahamlangford.com

Graham Langford's blog on agentic programming: guardrails, hooks, skills and routines.
Astro 7 + the AstroPaper theme (v7.2.1), deployed as static files to Cloudflare.

Graham's pronouns are they/them. Never write he/him/his about Graham in posts, commits or PRs.

## Commands

- `pnpm dev`: local dev server
- `pnpm build`: `astro check`, build, Pagefind index. Must pass before any commit.
- `pnpm lint` and `pnpm format:check`; `pnpm format` fixes formatting.
- `pnpm test`: unit tests for the scripts in `scripts/`.
- `pnpm check:links`: after a build, fails when a page links or embeds (`href`, `src`, `srcset`, `poster`, social-card image) a file missing from `dist/`.

CI runs `lint`, `format:check`, `test`, `build` and `check:links`, plus `wrangler deploy --dry-run`; all must pass before a PR can merge.

Node 24 (`.node-version`), pnpm version pinned in `package.json` `packageManager`.

## Writing posts

Posts live in `src/content/posts/` as `.md`, or `.mdx` when they embed components.
The file name is the URL slug: `my-post.md` → `/posts/my-post/`.

Front matter is validated by the Zod schema in `src/content.config.ts`. A bad field fails
`pnpm build`, drafts included, so run the build after every post edit.

```yaml
---
title: "Plain, specific title"
description: "One or two sentences. Used for SEO, RSS and the social card."
pubDatetime: 2026-12-17T09:00:00-06:00 # ISO 8601 with offset, unquoted; dates read in America/Chicago
draft: true # keep true until Graham says to publish
tags:
  - hooks # lowercase, reuse existing tags before inventing new ones
---
```

Rules:

- **Never publish on your own.** New posts start with `draft: true`. Only Graham flips it.
- **Graham's voice, not yours.** Don't invent experiences, results or opinions for Graham.
  Leave a `TODO(graham):` note where a claim needs their input.
- **Test every code snippet** (shell, JSON, hook scripts) in a throwaway location before it
  goes in a post, and say which tool version it was tested with.
- **No secrets or employer internals.** No tokens, internal URLs, customer names or
  private repo paths. Redact to generic examples.
- Code blocks: give a language, and a file name where it helps (` ```json file=".claude/settings.json" `).
  Shiki notation comments work: `// [!code highlight]`, `// [!code ++]`, `// [!code --]`.
- React components go in `src/components/react/` and are imported in `.mdx` posts with a
  `client:visible` directive. Only use one when interaction teaches something text can't;
  each one adds JavaScript to that post.

## Site config

Edit `astro-paper.config.ts` for title, socials and features. `src/config.ts` only applies
defaults; don't edit it.

## Deploy

`main` only changes through pull requests: a ruleset blocks direct pushes and allows only
squash merges. Work on a branch, open a PR, and leave merging to Graham.

Each merge to `main` deploys via Cloudflare Workers Builds (build `pnpm build`, deploy
`npx wrangler deploy`, config in `wrangler.jsonc`). PR branches get preview URLs.
