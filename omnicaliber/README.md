# OmniCaliber

[OmniCaliber](https://www.omnicaliber.com/) checks that files which must agree still do. We
dogfood it about a week behind its newest release and record what we find in [DOGFOOD.md](./DOGFOOD.md).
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

Releases come out about daily. We take a release once it's 7 days old, the same wait as every
other dependency (`CLAUDE.md`, Guardrails), so the pin trails the newest release by about a week. Each day, the workflow:

1. Finds the newest release that's at least 7 days old. If the pin is that new, it stops here.
2. Runs both versions on `main`, and puts the difference in its job summary.
3. Opens one pull request, or refreshes the open one. It moves
   `omnicaliber/version` and the pins in `.github/actions/omnicaliber-setup/action.yml` and
   `.github/actions/omnicaliber-report/action.yml`, and adds a [DOGFOOD.md](./DOGFOOD.md) entry
   (`scripts/update-omnicaliber.mjs`, `scripts/open-omnicaliber-pr.sh`).
4. Waits until that pull request can merge: no conflict with `main`, and every required check
   passed (`scripts/wait-for-pr.sh`). It stops early if someone merges or closes it. Otherwise the
   run fails, and GitHub emails it. If a required check failed by chance, re-run that check.

Dependabot ignores the OmniCaliber actions, because this workflow updates them.

The setup action checks each download against the release's `SHA256SUMS`, which
catches a corrupt download but not a malicious release. OmniCaliber's releases are immutable, so
assets can't be swapped once published. Jobs that run OmniCaliber get a read-only token and no
secrets, and deploys don't run in Actions. What a malicious release could still reach is the
Actions cache on `main`, which the required workflows restore their pnpm store from. The job that opens the pull
request never runs OmniCaliber.

### Before merging

1. Read the release notes, including **Upgrading from**, for each release since the pin.
2. Look into each `new`, `resolved`, `changed`, or `uncertain` finding: is it right, and do the release
   notes say why? A rule that no longer checks files may now be off by default: to keep it, turn it
   on in `omnicaliber.json5`. Try any new feature that fits this repo.
3. If there's something to say, push it to the pull request's [DOGFOOD.md](./DOGFOOD.md) entry. Once
   the branch has a commit from anyone else, the workflow fails rather than overwrite it with a newer
   release. "No change here" is worth logging too: it tells @twschiller the release didn't break
   anything. He reads the log here, in this public repo, so there's nothing to send.

To compare two versions locally:

```sh
install() { uv tool install --reinstall "git+https://github.com/omnicaliber/omnicaliber-pre-commit@v$1"; }
install "$(cat omnicaliber/version)"
omnicaliber check --baseline omnicaliber/baseline.json --save-run "$TMPDIR/old.json" .
install X.Y.Z   # the newest release at least 7 days old
omnicaliber check --baseline omnicaliber/baseline.json --save-run "$TMPDIR/new.json" .
omnicaliber run-diff "$TMPDIR/old.json" "$TMPDIR/new.json"
```

### The GitHub App

Checks don't start by themselves on a pull request opened with Actions' built-in token, so the workflow uses a
GitHub App installed on this repo only, with read and write access to contents and pull requests.
The `omnicaliber-update` environment allows only `main`, and holds its client ID (the
`UPDATE_APP_CLIENT_ID` variable) and private key (the `UPDATE_APP_PRIVATE_KEY` secret). The App
can't edit `.github/workflows/`, which is why the pins are in local actions.

## Reading a run

Each PR and push to `main` uploads an `omnicaliber-run` artifact (kept 30 days) from the
workflow run's Summary page:

- **run.json**: the full saved run, including what each rule checked and skipped. Compare two of them
  with `omnicaliber run-diff old.json new.json`, for example two runs of one PR. Against `main`'s run, expect a `sync` coverage line: `main` runs without `--base`, so co-change isn't checked there.
- **findings.sarif**: the findings the PR annotations come from.
- **timing.txt**: the CLI version, exit code, and seconds taken, for DOGFOOD's Timings.

A finding that's wrong, a rule that skipped a file it should read (`omnicaliber check --verbose`),
or a slow run is feedback for [DOGFOOD.md](./DOGFOOD.md).
