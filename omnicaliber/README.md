# OmniCaliber

[OmniCaliber](https://www.omnicaliber.com/) checks that files which must agree still do. We
dogfood it at its newest release and record what we find in [DOGFOOD.md](./DOGFOOD.md).
The config is [`omnicaliber.json5`](../omnicaliber.json5) at the repo root.

## Checks

| Rule                                    | What it catches                                                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `omnicaliber/sync`                      | A linked code block changed in a PR, but the `CLAUDE.md` section it's linked to didn't                |
| `omnicaliber/references-exist`          | A link from one post to another (`/posts/<slug>/`) that doesn't exist, or a repo path in backticks in `CLAUDE.md`, `README.md`, or this README that doesn't exist. `scripts/omnicaliber-project.test.mjs` checks the path pattern matches every tracked file |
| `omnicaliber/front-matter-truncated-value` | An unquoted front matter value that YAML cuts short at ` #`                                        |
| `omnicaliber/heading-increment`         | A heading that skips a level                                                                          |
| `omnicaliber/repeated-sentence`         | A sentence of 8+ words repeated word for word                                                         |
| `omnicaliber/no-em-dash`                | An em dash in prose (warning only)                                                                    |
| `omnicaliber/suppression-reason`        | A suppression comment with no reason                                                                  |
| `omnicaliber/unused-suppression`        | A suppression comment that no longer suppresses anything                                              |

The rules that call a model or the network stay off: they need API keys and cost money per run.

`omnicaliber/baseline.json` accepts the em dashes already on `main`. It's keyed to each file's contents, so
editing one of those files brings its em dashes back as warnings. Regenerate it with
`omnicaliber check --write-baseline omnicaliber/baseline.json .`

## Link code to a CLAUDE.md section

Wrap the code in a block, and the section in a label of the same name:

```js
// omnicaliber-sync-begin: /CLAUDE.md#analytics
const OUTSIDE_SCRIPTS = [ ... ];
// omnicaliber-sync-end
```

```markdown
<!-- omnicaliber-label: analytics -->

...the section...

<!-- omnicaliber-label-end -->
```

The check compares against the PR's base, so it fires only on a PR whose diff touches the block
but not the section. If the change truly doesn't affect what the section says, suppress it on
the line above the block, with the reason:
`// omnicaliber-disable-next-line omnicaliber/sync: <why>`.

## Run it locally

```sh
uv tool install --reinstall "git+https://github.com/omnicaliber/omnicaliber-pre-commit@v$(cat omnicaliber/version)"
pnpm check:omnicaliber
```

## Updating

Releases come out about daily. We take a release once it's a day old. The workflow's daily
`Compare with the newest release` job runs the pinned version and the newest release that's at
least a day old on `main`, and puts the difference in its job summary. It fails while that release
is newer than the pin, so GitHub's email is the prompt to update. Dependabot ignores the
OmniCaliber actions, because this routine updates them.

The day's wait is a deliberate exception to the repo's 7-day release age: long enough for @twschiller, its author, to
notice and pull a release published by someone else, short enough that the feedback is still about
his latest work. The setup action checks each download against the release's `SHA256SUMS`, which
catches a corrupt download but not a malicious release. OmniCaliber's releases are immutable, so
assets can't be swapped once the day has passed. Both jobs get a read-only token and no
secrets, and deploys don't run in Actions. What a malicious release could still reach is the
Actions cache on `main`, which the required workflows restore their pnpm store from.

1. Read the release notes, including **Upgrading from**.
2. Compare the pinned and newest versions on `main` (the daily job's summary shows the same diff):

   ```sh
   install() { uv tool install --reinstall "git+https://github.com/omnicaliber/omnicaliber-pre-commit@v$1"; }
   install "$(cat omnicaliber/version)"
   omnicaliber check --baseline omnicaliber/baseline.json --save-run "$TMPDIR/old.json" .
   install X.Y.Z   # the newest release at least a day old
   omnicaliber check --baseline omnicaliber/baseline.json --save-run "$TMPDIR/new.json" .
   omnicaliber run-diff "$TMPDIR/old.json" "$TMPDIR/new.json"
   ```

3. Look into each `new`, `resolved`, `changed`, or `uncertain` line: is it right, and do the release
   notes say why? Try any new feature that fits this repo.
4. Set `omnicaliber/version`, and move all four `omnicaliber/omnicaliber/...@` pins in
   `.github/workflows/omnicaliber.yml` to the tag's commit
   (`gh api repos/omnicaliber/omnicaliber/commits/vX.Y.Z --jq .sha`), with the tag in the comment.
5. Add an entry to [DOGFOOD.md](./DOGFOOD.md), even when there's nothing to report: "0.15.0: no change
   here" tells @twschiller the release didn't break anything. He reads the log here, in this public
   repo, so there's nothing to send.

## Reading a run

Each PR and push to `main` uploads an `omnicaliber-run` artifact (kept 30 days) from the
workflow run's Summary page:

- **run.json**: the full saved run, including what each rule checked and skipped. Compare two of them
  with `omnicaliber run-diff old.json new.json`, for example two runs of one PR. Against `main`'s run, expect a `sync` coverage line: `main` runs without `--base`, so co-change isn't checked there.
- **findings.sarif**: the findings the PR annotations come from.
- **timing.txt**: the CLI version, exit code, and seconds taken, for DOGFOOD's Timings.

A finding that's wrong, a rule that skipped a file it should read (`omnicaliber check --verbose`),
or a slow run is feedback for [DOGFOOD.md](./DOGFOOD.md).
