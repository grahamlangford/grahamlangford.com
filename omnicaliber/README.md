# OmniCaliber

[OmniCaliber](https://www.omnicaliber.com/) checks that files which must agree still do. We
dogfood it at its newest release and record what we find in [DOGFOOD.md](./DOGFOOD.md).
The config is [`omnicaliber.json5`](../omnicaliber.json5) at the repo root.

## Checks

| Rule                                    | What it catches                                                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `omnicaliber/sync`                      | A linked code block changed in a PR, but the `CLAUDE.md` section it's linked to didn't                |
| `omnicaliber/references-exist`          | A repo path in backticks in `CLAUDE.md`, `README.md`, or this README that doesn't exist (`omnicaliber/project.json`) |
| `omnicaliber/front-matter-truncated-value` | An unquoted front matter value that YAML cuts short at ` #`                                        |
| `omnicaliber/heading-increment`         | A heading that skips a level                                                                          |
| `omnicaliber/repeated-sentence`         | A sentence of 8+ words repeated word for word                                                         |
| `omnicaliber/no-em-dash`                | An em dash in prose (warning only)                                                                    |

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

Releases come out about daily. The workflow's daily `Compare with the newest release` job runs the
pinned version and the newest one on `main` and puts the difference in its job summary. It fails
while they differ, so GitHub's email is the prompt to update. Dependabot ignores the OmniCaliber
actions, because this routine updates them.

1. Read the release notes, including **Upgrading from**.
2. Install both versions to a scratch directory, and compare them on `main`:

   ```sh
   omnicaliber check --baseline omnicaliber/baseline.json --save-run old.json .   # pinned
   omnicaliber check --baseline omnicaliber/baseline.json --save-run new.json .   # newest
   omnicaliber run-diff old.json new.json
   ```

3. Look into each `new`, `resolved`, `changed`, or `uncertain` line: is it right, and do the release
   notes say why? Try any new feature that fits this repo.
4. Set `omnicaliber/version`, and move both `omnicaliber/omnicaliber` actions in
   `.github/workflows/omnicaliber.yml` to that tag's commit (`gh api repos/omnicaliber/omnicaliber/git/ref/tags/vX.Y.Z`,
   then the tag object's commit), with the tag in the comment.
5. Add an entry to [DOGFOOD.md](./DOGFOOD.md), even when there's nothing to report: "0.15.0: no change
   here" tells Todd the release didn't break anything.
