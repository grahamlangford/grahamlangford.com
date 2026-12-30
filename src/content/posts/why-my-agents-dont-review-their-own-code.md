---
title: "Why my agents don't review their own code"
description: "Before one of my agents opened a PR, each subsequent round of fresh reviewer agents found real defects in the fixes from the previous round. The authoring agent made all of those mistakes, and only a fresh reviewer caught them."
pubDatetime: 2026-12-19T09:30:00-06:00
modDatetime: 2026-12-30T07:54:00-06:00
draft: false
tags:
  - reviewer-agents
  - guardrails
  - hooks
---

In September 2026, one of my agents was cutting how many tokens my reviewer agents used. Before it opened the PR, three rounds of fresh reviewer agents reviewed the change, and each subsequent round found real defects in the fixes from the previous round. One new test case passed with or without the change it was meant to check. A revert was only half done, so one step still told the agent to skip a reviewer. In a bash script, a `grep` error fell through to the one exit code that drops a reviewer. The authoring agent made all of those mistakes, and only a fresh reviewer caught them.

## My reviewers stopped sharing the author's context

In June 2026, I moved PR review out of the main session and into its own agent, with its own context window. Before that, the authoring agent also reviewed its own code, with everything it had told itself along the way still in context.

By late August, I was spawning a fresh reviewer every round. A lot had been slipping through, both when the authoring agent reviewed its own code and when the same separate reviewer went over it more than once. The design notes for my `review-before-pr` skill give the reason:

<!-- grammar-ignore-next -->

> Fresh subagent every round — a stateless re-read catches regressions your fix introduced and won't defend its own prior wording.

Anthropic [recommends a subagent](https://claude.com/resources/articles/subagents-in-claude-code) for an unbiased review because it "doesn't inherit the assumptions, context, or blind spots from the primary conversation."

One study is less clear-cut. In [a preprint revised in October 2026](https://arxiv.org/abs/2603.12123), an AI reviewer in a fresh session that saw only the finished work was better at finding planted errors than a second review in the session that wrote it. Its lead over a single review in that session was too small to be significant. It scored higher than a fresh subagent that also got the original request, but that lead wasn't significant either. I found that result interesting, because leaving out the request hasn't worked better in my experience so far. The general reviewer still gets the change's intent and acceptance criteria.

Each of my reviewers sets its own model and effort level. If it inherited the session's settings, a session set to low effort would get a shallower review without anyone deciding that.

## One reviewer can't check everything

<!-- grammar-ignore-next -->

The general reviewer has a list of things it must not raise, which keeps it on the diff and off architecture it would have chosen differently. "Generic security posture" is on that list, and the reviewer can't base a finding on a line the diff didn't change. The code that shows an authorization check is missing is usually one of those lines.

<!-- grammar-ignore-next -->

Leaving security off that reviewer was a deliberate choice. I adapted the list from Claude Code's official `/code-review` to narrow the reviewer's scope. The loop runs at most three rounds, so a finding the general reviewer can't back up from the changed lines would use up a round and then be dropped. A security finding is often that kind, because its proof sits in code the diff didn't change. In August 2026, I added a security reviewer that can use that code as evidence, so those findings get resolved rather than dropped. The PR that added it says that a security step added to the general reviewer "would produce the finding and then discard it by its own rules."

So each concern got its own agent:

| Reviewer     | What it checks                                   | When it runs                                                    | Model and effort |
| ------------ | ------------------------------------------------ | --------------------------------------------------------------- | ---------------- |
| General      | Correctness, against the repo's review checklist | Every round                                                     | Opus, high       |
| Security     | Security, against the repo's threat model        | Round 1 always; later rounds when a fix touched more than tests | Opus, medium     |
| Comments     | Code comments the diff adds                      | When the diff adds code comments                                | Sonnet, medium   |
| Test quality | Whether the new tests fail without the fix       | When the diff touches tests                                     | Sonnet, high     |

The security reviewer always runs on round 1. A security bug is usually a missing check, and nothing in a diff marks its absence. The security reviewer is also the only one allowed to use code the diff didn't touch as evidence, to show that a path can actually be reached. It still reports only on lines the diff changed.

## Bash keeps the reviewers busy

The loop stops after three rounds. Unless a finding needs me, usually either a security bug or a major design decision, it fixes what's left and opens the PR.

One of the drawbacks I've seen with adversarial reviewers is that they can get bogged down [chasing every imaginable edge case](/posts/every-finding-was-real-and-few-mattered/), no matter how unlikely. I've learned to be on the lookout for this, and it's one of the reasons I limit the loop to three rounds.

Most of my runs open the PR after the second or third round, and a run hits the cap often enough that I don't find it surprising. Besides edge cases, another issue I've found is that reviewers frequently find problems in agent-written bash that the authoring agent missed, like the `grep` error in the run I opened with. Those runs hit the cap most often.

So I moved a lot of scripts to Python, and I now have guidance on when to pick each. A short script that only runs `git` or `gh` commands stays in bash, like the one that removes a worktree once its PR merges.

## A hook blocks the PR until a reviewer has run

Once in a while, the authoring agent skipped the reviewers on its way to a PR. I wanted to be sure it couldn't happen, so [two hooks](/posts/rules-my-agents-ignored-until-hooks-enforced-them/) enforce the step. The first records that a reviewer was spawned on the branch:

<figure>

```python
# The spawn is the real signal; the skill match is a fallback for a harness that
# does not fire PostToolUse for Agent. Neither shows the findings were fixed.
if "pre-pr-reviewer" in HAYSTACK or "review-before-pr" in HAYSTACK:
```

<figcaption>This excerpt won't run on its own: <code>HAYSTACK</code> is the text of the tool call's input, read earlier in the script.</figcaption>
</figure>

The second blocks any command that opens a PR from a branch without that record. As the comment says, the record shows a reviewer was spawned, not that its findings were fixed. That part rests on the review loop. My global `CLAUDE.md` also tells agents not to skip the reviewer: "Reviewing a diff inline instead of through the agent the skill names is a shallower gate, not an equivalent one."

## The first version hit my plan limits

<!-- grammar-ignore-next -->

Over three days in late August 2026, I grew the set of reviewers from two to four. Daily reviewer spawns rose four- to sevenfold from where they'd been, and I hit my Claude plan limits on those same days. Two weeks' worth of my local transcripts showed two more problems: every reviewer had been spawned in its own message, although the skill said to send them together. About half ran above the default effort.

I made the fixes over the next week:

<!-- grammar-ignore-next -->

- One message: I moved the rule to the top of its step, so every reviewer a round needs goes out together.
- Narrower later rounds: a full three-round run had been twelve spawns, eight of them re-reads, so rounds 2 and 3 re-ran only the reviewers whose concerns the fix touched.
- Lower effort: every reviewer now runs at the default effort (`high`) or below.

<!-- grammar-ignore-next -->

The security reviewer gave up effort but kept Opus. We determined that Opus was required because a cheaper model can read the same code and not notice that a check is missing, but it was safe to lower the effort because the reviewer only reports on lines the diff changed. The cost is that a shallower read may stop before it reaches the code that proves a path exists.

The test-quality reviewer makes the opposite trade: Sonnet at high effort. Its job is a measurement, not an inference: undo the fix, run the tests, and read the exit code. A cheaper model can do that, but setting up the separate copy of the code to run them in is where it goes wrong, so it keeps the higher effort.

I kept adjusting model and effort until I found what I consider the sweet spot between quality and token use. That spot will vary by project, so treat the settings in the table above as a starting point.

## The reviewers still miss bugs

<!-- grammar-ignore-next -->

On one PR, the reviewers missed two bugs in code that recorded route changes. It used one key for both the last route seen and the last route recorded. A route the code skipped never updated the key. Say a user visited page A, then page B, which the code didn't record, then A again. The second visit to A was dropped as a repeat. The key was also set before an async lookup finished, so if the lookup came back empty, that route was never recorded on a retry.

That miss is now an eval case — a fixed scenario that recreates the buggy code and runs the review loop against it three times. It passes only if the loop flags one of those two bugs. No amount of adversarial reviewers will ever catch everything, just like a human reviewer can miss things.

## Where my time goes now

Except for the riskiest PRs, I no longer review every line with the same intensity as before I added the adversarial reviewers. I'm confident enough in the quality of their reviews that I now only check the areas I'm most concerned about. I leave the rest to the reviewers, freeing me to focus on the guardrails and other infrastructure that guide my agents.
