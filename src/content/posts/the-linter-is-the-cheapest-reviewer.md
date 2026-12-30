---
title: "The linter is the cheapest reviewer"
description: "When a review or a bug ticket catches an AI agent's mistake that a linter could have caught, I turn it into a rule. Less than a week after an automated reviewer flagged one in late September 2026, my lint-rule sweep had turned it into a rule, and the rule found two more places in our code with the same bug."
pubDatetime: 2026-12-18T13:45:00-06:00
modDatetime: 2026-12-30T07:54:00-06:00
draft: false
tags:
  - guardrails
---

In late September 2026, an automated reviewer flagged a bug in a pull request that an AI agent had helped write. The code awaited an RTK Query mutation without calling `.unwrap()`, so a failed request showed a success toast. Less than a week later, my lint-rule sweep had turned that mistake into a rule, and the rule found two more places in our code with the same bug.

## The same mistakes kept coming back

<!-- grammar-ignore-next -->

Since mid-2026, most of the commits in our main repo have had an AI co-author. In September, I flagged the same kind of phrase in code comments, like "a later slice", on three agent-written PRs in two days. Each repeat cost a reviewer's attention and another round trip on the PR. So when a review or a bug ticket catches a mistake that a linter could have caught, I turn it into a rule.

## Rules that stop bugs from shipping

The rules I value most are the ones that stop a bug from shipping. Each of these came from a mistake in a PR that an agent co-wrote, caught by a reviewer or a bug report:

- Duplicate React keys on siblings: two sibling cards shared a key, so each time a user switched members, the old card stayed on screen and the cards piled up.
- A feature flag read with no error handling: a blocking review found that if reading the flag failed, a feature silently turned itself off.
- An RTK Query mutation was awaited without `.unwrap()`: a failed request showed a success toast.

Here's the RTK rule's error message, trimmed. It's what an agent sees when it makes the mistake again:

```text
An RTK mutation trigger resolves with `{ error }` instead of rejecting,
so the surrounding `catch` (or the hook's error handler) never sees a
failed request and treats it as a success. Use `await save(...).unwrap()`.
```

The agent now knows what to fix, and we haven't had to worry about it since. OpenAI's Ryan Lopopolo [wrote about using error messages this way](https://openai.com/index/harness-engineering/) in February 2026: "Because the lints are custom, we write the error messages to inject remediation instructions into agent context."

Type assertions got the same treatment. In July 2026, review caught `x as unknown as T` twice in one week, so we banned the double cast.

In November, we went further: every `as T` in production code now needs an `eslint-disable` comment with a reason. Assertions are cheap to write and invisible once merged, and agent-written code adds them freely. The idea came from dmmulroy's [anti-slop](https://github.com/dmmulroy/anti-slop) Oxlint rules.

The written reason also gives an adversarial review agent something to check. It can push back when an agent disabled a rule instead of fixing the problem.

Even the "a later slice" comments from September got a rule, written by a teammate. Phrases like that stop making sense the day the PR merges, but they don't stop a bug from shipping, so rules for them aren't where I'd start.

## Plugins and rules I've found valuable

Before I write a rule, I look for an open-source plugin first. These are the plugins and rules I've found valuable, each with what it's for:

<!-- grammar-ignore-next -->

- [Semgrep](https://semgrep.dev/): conventions that used to live only in my agents' skills and memory, now checked in CI.
- typescript-eslint's `no-deprecated` and `no-unnecessary-condition`: prevent calls to deprecated APIs and conditional checks the types say can't happen.
- [eslint-plugin-react-you-might-not-need-an-effect](https://github.com/nickjvandyke/eslint-plugin-react-you-might-not-need-an-effect): effects that should be derived state or event handlers.
- The React Compiler's lint rules: code the compiler can't optimize. Even if you don't use the compiler, they help agents write better React code.
- [eslint-plugin-no-unsanitized](https://github.com/mozilla/eslint-plugin-no-unsanitized): unsanitized values written to `innerHTML` and similar sinks.
- [eslint-plugin-regexp](https://github.com/ota-meshi/eslint-plugin-regexp): regular expressions that are wrong or slow.
- [knip](https://knip.dev/) and [Fallow](https://github.com/fallow-rs/fallow): unused exports, files, and dependencies. Fallow catches what knip misses, like unused class members and CSS-module classes, but it doesn't read types, so it can't replace knip.
- [Ruff](https://docs.astral.sh/ruff/): Python, with its rule categories turned on one at a time.
- The [Vitest](https://github.com/vitest-dev/eslint-plugin-vitest) and [Testing Library](https://github.com/testing-library/eslint-plugin-testing-library) plugins: test conventions and queries that find elements the way a user would.

I make every rule an error or leave it out. Nobody reads warnings in CI, and if a rule isn't an error, it basically doesn't exist for an agent. Warnings only help when a person is writing code in an IDE.

Existing violations go in a baseline that can only shrink, a ratchet, so a new rule can still ship at error.

## Agents made my own rules cheap to write

We wrote custom lint rules before I used agents, but not often. Each one took a lot of effort, and it wasn't always straightforward.

<!-- grammar-ignore-next -->

Agents changed that. The barrier to writing a rule has dropped dramatically, so we add rules much more often now, and an agent co-writes almost every one. Birgitta Böckeler [described the same shift](https://martinfowler.com/articles/sensors-for-coding-agents.html) in May 2026, after working on her own project: "it's much cheaper to create custom scripts and rules with AI."

Here's how I do it:

- Simple bans go in [eslint-plugin-byo](https://github.com/fregante/eslint-plugin-byo), which turns a `no-restricted-syntax` selector into a named rule you can turn on and off on its own.
- Anything a selector can't express goes in a local ESLint plugin. It registers every file in its `rules/` folder and defaults it to error, with a [`RuleTester`](https://typescript-eslint.io/packages/rule-tester/) test file next to each rule.
- Patterns that span languages go in Semgrep.

On nearly every new rule, the agent also runs a mutation check. It removes each condition from the matcher, one at a time, and confirms that at least one test fails.

eslint-plugin-byo is by [fregante](https://github.com/fregante), and I love it. Here's one of our byo rules:

<figure>

```js
"byo/no-uncalled-prop-getter-spread": {
  message:
    "Call the prop getter: `{...getTableBodyProps()}`. TypeScript accepts spreading a function, so `{...getTableBodyProps}` spreads nothing and the element silently loses the library's props.",
  selector: css`
    JSXSpreadAttribute > Identifier.argument[name=/^get[A-Za-z0-9]*Props$/],
    JSXSpreadAttribute > MemberExpression.argument[property.name=/^get[A-Za-z0-9]*Props$/]
  `,
},
```

<figcaption>Tested with ESLint 9.39 and eslint-plugin-byo 1.0.1. One entry from a rules map: the config wraps each entry in <code>["error", …]</code>, and <code>css</code> is a small tag that joins the selector's lines.</figcaption>
</figure>

## A routine that writes rules for me

I don't wait for a reviewer to catch a mistake again. My lint-rule sweep also runs as a routine, an agent run that starts without prompting. On a schedule, it reads recent bug tickets and the review comments that led to a change. It groups them by the shape of the mistake and opens a PR with rules for the ones that a linter could have caught.

It ships a rule only when three conditions hold: the matcher is small or bounded, existing violations can be grandfathered in the same PR, and the rule rarely misfires. Anything else comes to me as a proposal.

<!-- grammar-ignore-next -->

Recently, it wrote a pre-commit check instead of an ESLint rule. An agent had written `set -o pipefail` in a CI job that runs in a container. Steps there default to `sh`, which in that image is `dash`, and `dash` rejects `pipefail` and stops the step.

An automated reviewer caught it. Here's the routine's PR description, trimmed:

```text
- Adds a `check-workflow-shells` pre-commit hook. It fails when a `run:`
  step whose shell resolves to `sh` or `dash` names `pipefail`.
  No existing check caught this.
- Shell resolution: step `shell`, then job default, then workflow
  default, then `sh` for a `container:` job and `bash` otherwise.
- Matcher: any line naming `pipefail` that is not a whole-line comment.
  A trailing comment that mentions pipefail is a known false positive.
  The fix is one line: `shell: bash`.
- No existing violations. Nothing is grandfathered.
- Tested: every matcher and shell-resolution branch was mutated, and
  every mutant fails a test. Positive control: the hook flags the
  original workflow at each commit before the fix, and passes at the fix.
```

So the PR shows the rule would have caught the original bug.

## CI checks Fallow's baseline against the base branch

<!-- grammar-ignore-next -->

Fallow keeps its own baseline of existing unused code. A baseline that only shrinks is still a file in the repo, and an agent told to make CI pass can regenerate it. I have read several blog posts about agents gaming checks like that, so I made CI compare that baseline to the base branch instead of to itself. A PR that adds a violation fails, even if it also re-saves the baseline.

I haven't caught an agent doing it, but I wanted the check in place before one did.

## Reviewers look at other things now

Since these rules landed, reviewers rarely flag the mistakes they catch. I've added a hook that lints and type-checks an agent's edits before its turn ends. Now those mistakes get fixed before a reviewer ever sees them.

That frees reviewers to focus on what a rule can't catch. Rules do have limits: in [an article on sensors for coding agents](https://martinfowler.com/articles/sensors-for-coding-agents.html), Böckeler wonders whether static analysis "can also lead to a false sense of security and an illusion of quality."

I agree, which is why lint rules aren't my only check. I use them wherever I can because static analysis is deterministic and cheap, but every PR still gets AI reviews, and I review [anything above low risk](/posts/every-finding-was-real-and-few-mattered/).

The set of rules will never be finished. But every time we add a rule, I see code quality go up, even with the same models.

Next time review catches something a linter could have caught, ask your agent to write the rule. Have it prove the rule works with tests.
