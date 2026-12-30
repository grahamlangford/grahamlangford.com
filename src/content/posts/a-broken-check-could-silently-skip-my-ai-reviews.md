---
title: "A broken check could silently skip my AI reviews"
description: 'My reviewer agents found that some errors would skip a reviewer because my setup treated "I couldn''t look" the same as "there''s nothing to review". My agent closed that gap in the scripts it was writing, but the checks they replaced had the same problem, and I had been using those for more than a week.'
pubDatetime: 2026-12-30T11:57:00-06:00
draft: false
tags:
  - reviewer-agents
  - guardrails
  - hooks
---

In September 2026, one of my agents was converting two small checks into scripts. Each check decides whether a change needs one of my reviewers. If no test files changed, my test reviewer is skipped. Before the PR opened, my reviewer agents found that some errors would skip a reviewer because my setup treated "I couldn't look" the same as "there's nothing to review". While the agent closed that gap, the checks it replaced had the same problem, and I had been using those for more than a week.

## Two different answers, one exit code

The old version of the test check was one line of bash in my `review-before-pr` skill. Here it is with the pattern trimmed:

<figure>

```bash
git diff --name-only "$BASE"...HEAD \
  | grep -qE '(^|/)(tests?|__tests__|spec)/|…'
# exit 0 → spawn it too, in the same message as the others
```

<figcaption>Tested with git 2.50.1 and the <code>bash</code> 3.2 and <code>grep</code> that ship with macOS 15. Set <code>BASE</code> to a branch or commit first.</figcaption>
</figure>

I ran it again while writing this post. The first run looks at a commit that changed two files, neither of which is a test. The second compares against a branch that doesn't exist, with git's usage hint trimmed:

```text
# two changed files, no tests
exit=1

# a branch that doesn't exist
fatal: ambiguous argument 'no-such-branch...HEAD': unknown revision or path not in the working tree.
exit=1
```

<!-- grammar-ignore-next -->

Bash reports the exit code of the last command in a pipeline. In the second run, `git` failed and printed no file names, so `grep` found no test files and exited with 1. Setting `pipefail` doesn't help here, because `grep`'s 1 comes last. The skill only told the agent what to do with a 0, so starting the reviewer after an error was left to the agent's judgment.

## I can't tell whether it skipped a review

I used the old check from late August until early September. I don't know if it ever skipped a reviewer on a real PR. Nothing in the review's report would have said so, and I no longer have the transcripts from those days.

Fortunately, the damage would have been limited. These reviewers run on my local changes, mostly before a PR opens, so that nobody wastes time reviewing AI slop. All of our code gets another AI review before it merges, and a person reviews any PR that's medium risk or higher.

## Only one exit code can skip a reviewer now

The skill has a rule for the new scripts:

> `1` is the only exit code that skips a reviewer. Every other code spawns it…

An earlier draft of the skill listed the expected codes, and any code missing from the list could drop a reviewer without a word. With the new rule, any other code starts the reviewer, even one nobody planned for, and the agent has to tell me about it. Here's what the test check returns when it can't do its job:

- It's given nothing, which is what happens when the branch doesn't exist: 64
- It's given a commit that doesn't exist: 3
- The script itself is missing: 127

The rule wasn't enough by itself, because an error can come back as a 1 too. In the next round, a reviewer found that when `grep` couldn't read a file, the script for my comment reviewer exited with a status of 1. I told part of that story in [why my agents don't review their own code](/posts/why-my-agents-dont-review-their-own-code/). That one is fixed, but a mistyped variable in one of these scripts would do the same thing today.

## My hooks had the same gap, but not on my machine

Several of my hooks used `jq` to read their input. Each one loaded a shared file with this line near the top:

<figure>

```bash
command -v jq >/dev/null 2>&1 || exit 0
```

<figcaption>Tested with the <code>bash</code> 3.2 that ships with macOS 15, with and without <code>jq</code> on the <code>PATH</code>.</figcaption>
</figure>

If `jq` wasn't installed, the hook exited with 0, and the agent carried on as if the hook had approved the call. I had `jq`, so that line never stopped my hooks, and nothing on my machine could have shown me the gap. For a teammate without it, those hooks would have done nothing, with no warning. I've since had the hooks that guard my workflow [rewritten in Python](/posts/why-my-agents-dont-review-their-own-code/#bash-keeps-the-reviewers-busy), so they don't need `jq`. The ones that check my agents' comments and prose are still in bash, and they include that line.

Earlier this month, I wrote that hooks [run every time](/posts/rules-my-agents-ignored-until-hooks-enforced-them/). They do start every time, but these could quit before checking anything.

## I'd still let the call through

We included that `jq` line for a reason: a deadlocked agent is worse than an unenforced rule. [In most cases](/posts/measured-compliance/), I would rather let the call through than have the agent get stuck.

What I've changed is the silence. Just this month, I updated the hooks in our main repo so that any hook with a missing script prints a message such as `no-merge skipped: script missing` before letting the call through. Claude Code only shows that message in its debug logs, so a test also fails CI when a hook's script doesn't exist.

On most events, Claude Code makes the same choice by default. Its docs warn that "[a policy hook with a wrong path or a crashing script then lets everything through](https://code.claude.com/docs/en/hooks#block-the-action-when-a-hook-fails)." You can set `onFailure: "block"` on a hook to change that, but I haven't set it on any of mine. GitHub has its own version: a skipped job "[will report its status as 'Success'](https://docs.github.com/en/pull-requests/reference/status-checks)", even when the check is required.

My review process works a bit differently. The worst an unnecessary review can do is waste tokens. That's why I also reverted another change from the pull request that added the scripts. It bypassed the security reviewer when a branch only changed tests. As a result, some branches could have silently passed my local reviews without undergoing a security review.

## Break one on purpose

Pick a check that your agents depend on and break it. Point it at a nonexistent branch, or rename its script. Can you tell the result from a pass?
