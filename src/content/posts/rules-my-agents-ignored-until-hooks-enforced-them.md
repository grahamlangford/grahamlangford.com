---
title: "Rules my agents ignored until hooks enforced them"
description: "When one of my agents made a mistake, I wrote a rule to prevent it. Each rule was guidance an agent could skip, and agents kept skipping it until a hook enforced it."
pubDatetime: 2026-12-21T13:30:00-06:00
modDatetime: 2026-12-30T15:34:00-06:00
draft: false
tags:
  - hooks
  - guardrails
---

At the end of August 2026, one of my agents was babysitting a PR when a flaky test failed. It offered to open an issue for the flake twice, got no answer, then took a later "resume babysitting" from me as a yes and opened one. Another agent was already working on that flake, and I had already decided it didn't warrant a dedicated issue. So I saved a rule as a memory, and it later moved into my global `CLAUDE.md`:

> Do not create a GitHub issue unless I told you to, in words, for that issue.
>
> - An offer I did not answer is not approval. Neither is an offer I answered about something else, nor an unrelated "continue" / "resume".

That was my usual fix at the time. When an agent made a mistake, I wrote a rule to prevent it. It took me a few months to implement a better solution.

## Parallel agents need their own space

When I mostly wrote code myself, with or without AI help, one checkout was enough. That changed once I started having multiple agents working on different things simultaneously. My agents shared one checkout and one branch, and they clobbered each other's work. It was worst when one of them was adding dependencies. So I added a rule, now in my global `CLAUDE.md`:

> Before making any file edits in a git repository, call `EnterWorktree` to isolate the work on a new branch.

## Reviews happen before the PR

Once in a while, an agent skipped the [reviewer agents](/posts/why-my-agents-dont-review-their-own-code/) on its way to a PR, even though the skill it was following named them as a step. My `CLAUDE.md` now says the same thing:

> Where a skill or protocol names a subagent as a required step … spawn it.
>
> Reviewing a diff inline instead of through the agent the skill names is a shallower gate, not an equivalent one.

## A rule in CLAUDE.md is a request

None of these rules were enough. As with issue creation, agents still skipped the worktree and edited files on `main`, and they bypassed the reviewer agents.

Several of these rules started as corrections in chat, then became saved memories, and later moved into `CLAUDE.md`. A rule in `CLAUDE.md` works better than a memory, but even that is unreliable. Nothing enforces the guidance in `CLAUDE.md`.

Anthropic's [memory docs](https://code.claude.com/docs/en/memory) say the same: "Claude treats CLAUDE.md files and auto memory as context. They aren't enforced configuration." The [best practices](https://code.claude.com/docs/en/best-practices) say where a rule that can't have exceptions belongs:

> For a rule you don't want left to Claude's judgment, use a hook, a deny rule, or a managed setting. CLAUDE.md is for guidelines, and Claude is allowed to decide a guideline doesn't apply.

Damon McMillan's [May 2026 preprint](https://arxiv.org/abs/2605.10039) tested whether the way these files are structured affects how often agents follow a simple instruction in them: start every function with a set comment. Across 1,650 Claude Code sessions, the file's size (25 to 500 lines), where the instruction sat in it, how the files were organized, and contradictions in nearby files made no detectable difference. Anthropic disagrees about size: its best practices say an ignored line can mean "the file has grown long enough that the line gets lost." The largest effect in the preprint, which McMillan hadn't set out to test, was how much code the agent had already written: on average, each additional function came with about 5.6% lower odds of following the instruction. McMillan suggests hooks that repeat the rule mid-session and hooks that intercept tool calls for tasks where agents followed it the least.

## The rules became hooks

So I turned to hooks. The review step went first. In late August, it became two hooks: one records that a reviewer agent was spawned on the branch, and the other blocks opening a PR without that record. In late November, with the success of the original hooks, I added two more. One asks me before an agent opens an issue. The other asks me before an agent edits a file on `main`.

Worktrees brought a problem of their own, and another hook handles it. Each of my worktrees borrows the main checkout's `node_modules` through a symlink, so an install inside one follows the link and empties the main checkout's packages. Because nothing errors until the next build there, the hook blocks that install before it runs.

Hooks run whether or not the agent follows the rule, but they aren't perfect. The hook that guards `main` only watches the agent's file-editing tools, so an agent that skips the worktree can still change a file on `main` with a shell command. Even when a hook does start, it can [quit before it checks anything](/posts/a-broken-check-could-silently-skip-my-ai-reviews/#my-hooks-had-the-same-gap-but-not-on-my-machine), and the agent carries on as if the hook had approved the call.

## Hooks have bugs too

Just this month, the review hooks blocked one of my PRs. My agent's session had started in one repo, and the PR was for a branch in another. The agent ran the reviewer agents on that branch, but the first hook recorded the review under the session's own repo's `main` branch. When the agent tried to open the PR, the second hook found no review for the branch and blocked it. I had to open the PR by hand.

## I reach for a hook instead

Each rule in this post was guidance an agent could skip, and agents kept skipping it until a hook enforced it. Hooks have gaps and bugs of their own, but they run every time. I no longer rely on `CLAUDE.md` to hold a rule. When I first published this, I left out an exception: I still use a rule when [a skip costs me little](/posts/skill-rule-or-hook/#a-rule-is-enough-when-a-skip-costs-little). When I need an agent to stop doing something, I reach for a hook instead.
