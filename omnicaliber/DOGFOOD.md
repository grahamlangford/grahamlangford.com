# OmniCaliber dogfood log

Feedback for @twschiller, OmniCaliber's author, from running OmniCaliber on this blog: a small Astro site whose `CLAUDE.md`
restates a lot of facts from its code. He reads it here, in this public repo. It's also the list
of rough spots to check before working around one. Newest entry first. Each entry names the CLI version, and
sorts what we saw into what it found, bugs, feature requests, ergonomics, and timings. An entry marked
"automatic update" has only the differences the workflow recorded, until someone adds to it.

Each feature request and ergonomics point gets a short bold title, then one-line bullets: what
happens **today**, a concrete **example** from this repo, the **problem** it causes where that isn't
obvious, and the **ask**.

## 0.19.0 (2027-01-01): automatic update

No change here since 0.16.0 (13 findings).

## 0.16.0 (2026-12-30): automatic update

0.16.0 turns `omnicaliber/no-em-dash` off by default, which explains every difference below. We
turned it back on in `omnicaliber.json5`, and it reports the same 9 findings as 0.14.0.

Differences from 0.14.0, recorded by the workflow before that change:

| Rule | Difference | Count |
| ---- | ---------- | ----: |
| `omnicaliber/no-em-dash` | files it no longer checks | 119 |
| `omnicaliber/no-em-dash` | uncertain findings | 9 |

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

Trying each release is cheap: 0.13.0 accepted a baseline written by 0.14.0, and `run-diff` across
the two versions showed the same 3 findings, unchanged.

### Bugs

None yet.

### Feature requests

**1. Being able to say "this change doesn't affect the docs"**

- **Today:** a linked block of code that changes without its `CLAUDE.md` section is flagged by
  `omnicaliber/sync`.
- **Example:** adding `.min(1)` to the post schema's `title` is flagged, though the front matter
  example in `CLAUDE.md` doesn't need to change.
- **Problem:** the only way to clear it is a suppression comment in the code, which stays there
  after the PR merges.
- **Ask:** a one-time pass for a single PR, such as a PR label or a commit message trailer.

**2. Checking a number in `CLAUDE.md` against the code**

- **Today:** Markdown can hold only blocks and labels, not declarations, so a section is linked as
  a whole.
- **Example:** the Stop hook has `MAX_BLOCKS = 3`, and `CLAUDE.md` says "gives up after 3 retries".
  Change the code to 4, and the tool can only say the section might need updating, not that "3" is
  now wrong.
- **Ask:** a way to mark a value in Markdown so it's compared with the code's value directly.

**3. Astro files**

- **Today:** a check of the whole repo skips `.astro` files, and the default output doesn't say so.
- **Example:** an em dash in a comment in `src/pages/search.astro` isn't reported, while the same
  thing in a `.ts` file is.
- **Problem:** naming the file gives "unknown file extension `.astro`" and suggests a `formats`
  entry, but mapping it to text would check the whole component as prose.
- **Ask:** support for `.astro` files, reading the script part as TypeScript and the page part as
  HTML.

**4. Site routes that resolve to MDX files and index pages**

- **Today:** a `site_routes` entry resolves `/posts/<slug>/` only to `<slug>.md` or
  `<slug>/index.md`.
- **Example:** with `/posts/` mapped to `src/content/posts`, a link to `/posts/b/` is flagged when
  the post is `b.mdx`, and a link to the `/posts/` index page is flagged too. A link to a `.md`
  post passes.
- **Problem:** posts here become `.mdx` when they embed a component, so the first link to one
  will fail the check, though the page exists.
- **Ask:** let a route list the extensions it tries (`.md`, `.mdx`), and mark a prefix as a page
  of its own.

### Ergonomics

**1. A blank line breaks suppression comments in Markdown**

- **Today:** `omnicaliber-disable-next-line` works only when the line it applies to comes straight
  after it.
- **Example:** with a blank line in between, the finding stays and the comment is reported as
  unused. We hit this in `CLAUDE.md`.
- **Problem:** Prettier and most Markdown style put a blank line after an HTML comment, so it's
  easy to get wrong.
- **Ask:** let the suppression skip blank lines, or say in the unused-suppression message why it
  didn't apply.

**2. Noisy output when comparing two runs**

- **Today:** after the real differences, `run-diff` prints a `rule_scope` line for every linked
  file, each ending "saved runs cannot verify this rule's dependency scope".
- **Example:** comparing 0.13.0 with 0.14.0 on the same commit printed 3 unchanged findings and 3
  of these lines.
- **Problem:** when you only want to know what changed between versions, those lines bury the
  answer.
- **Ask:** a flag that shows finding changes only.

**3. Path patterns are hard to get right**

- **Today:** the `reference_types` pattern that says which text in backticks is a repo path took
  four tries.
- **Example:** each try missed real paths, such as `LICENSE`, `.codespellrc`, `scripts/`, and
  Astro's `[...slug]` pages.
- **Problem:** widening it too far flags things that aren't paths, such as the rule ID
  `omnicaliber/sync` or the example file name `my-post.md`. With no way to see what a pattern
  matched, this repo now has its own unit test that runs the pattern over `git ls-files`.
- **Ask:** a way to list what a reference type matched in a document, which would replace that
  test.

### Timings

The whole-repository check takes about 0.35 s locally.
