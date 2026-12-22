# OmniCaliber dogfood log

Feedback for Todd from running OmniCaliber on this blog: a small Astro site whose `CLAUDE.md`
restates a lot of facts from its code. Newest entry first. Each entry names the CLI version, and
sorts what we saw into what it found, bugs, feature requests, ergonomics, and timings.

## 0.14.0 (2026-12-22): first setup

Set up with CLI 0.14.0 on macOS (aarch64) and the GitHub setup and reporting actions at
`v0.14.0`. It reads 127 of the repo's files.

### What it found

All of this was on `main`, with every other linter and check passing.

| Problem                                                           | Count | Result     |
| ----------------------------------------------------------------- | ----: | ---------- |
| Path in `CLAUDE.md` to a directory that doesn't exist yet         |     1 | Suppressed |
| Em dash in prose (one post, one code comment, one quote)          |     3 | Baseline   |

The missing path is `src/components/react/`, where `CLAUDE.md` says React components go. No post
has one yet, so the directory doesn't exist. That's a correct finding about an instruction rather
than a broken reference, so it's suppressed with a reason.

Three `omnicaliber/sync` links tie code to the `CLAUDE.md` sections that describe it: the post
schema, the CSP's outside scripts, and the Stop hook's retry limit. In a scratch clone, changing
the retry limit or a schema field without touching `CLAUDE.md` flagged each block at the right line.

### Bugs

None yet.

### Feature requests

1. **Co-change is all or nothing for a block.** Adding `.min(1)` to the post schema's `title`
   flags the block, though the front matter example in `CLAUDE.md` doesn't change. The only way out
   is a suppression comment in the code, which then stays behind after the PR. A way to accept one
   co-change for one PR (a trailer in the commit message, or a PR label) would keep the code clean.
2. **Markdown can't hold a declaration.** `MAX_BLOCKS = 3` in the Stop hook and "gives up after 3
   retries" in `CLAUDE.md` could be compared by value, not just co-change, if a Markdown label could
   name a value: for example `<!-- omnicaliber-value: MAX_BLOCKS -->3<!-- /omnicaliber-value -->`.
3. **Astro files.** A directory check skips `.astro` files without saying so in its default output,
   so two em dashes in `.astro` comments (`src/components/ResponsiveTable.astro`,
   `src/pages/search.astro`) go unreported while one in a `.ts` comment is caught. Naming the file
   gives "unknown file extension `.astro`" and suggests a `formats` entry, but mapping it to text
   would check the whole component as prose. An Astro provider that reads the frontmatter script
   as TypeScript and the template as HTML would cover the rest of this site.

### Ergonomics

1. `omnicaliber-disable-next-line` in Markdown applies to the next line only when there's no blank
   line after the comment. With a blank line, the suppression reports as unused, and the
   finding stays. Prettier and most Markdown style put a blank line after an HTML block, so this is
   an easy mistake.
2. `run-diff` text output puts a `rule_scope` line for every linked file after the findings, each
   ending "saved runs cannot verify this rule's dependency scope". For comparing two versions on the
   same commit, those lines are noise. A flag to show only finding changes would help.
3. Scoping a `reference_types` pattern took four tries. Each version missed real paths: root
   dotfiles (`.codespellrc`), `LICENSE`, `.js` files, Astro's `[...slug]` routes, and top-level
   directories written as `scripts/`. Widening it naively matches rule IDs such as
   `omnicaliber/sync` as paths, and the example `my-post.md` in `CLAUDE.md` as a missing file. With
   no way to test a pattern in the tool, this repo now has a unit test that runs the pattern over
   `git ls-files`. Listing what a reference type matched in a document would replace that test.
4. Checking 0.13.0 against a 0.14.0 baseline worked, and `run-diff` across the two versions
   reported 3 unchanged findings. That's what makes trying each release cheap.

### Timings

The whole-repository check takes about 0.35 s locally.
