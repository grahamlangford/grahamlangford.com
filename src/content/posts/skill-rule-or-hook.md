---
title: "Skill, rule, or hook?"
description: "In June 2026, we implemented a skill to keep AI-written code comments short, but the agents' comments still ran long. I now determine whether to use a skill or another tool based on the type of task and the cost to me when an agent skips it."
pubDatetime: 2026-12-29T13:38:00-06:00
modDatetime: 2026-12-30T15:34:00-06:00
draft: false
tags:
  - skills
  - hooks
  - guardrails
  - routines
---

In June 2026, a teammate asked for a skill that would keep AI-written code comments short. We implemented one that same month, but the agents' comments still ran long. Even with the right guidance, agents could write a comment without opening it. I now determine whether to use a skill or another tool based on the type of task and the cost to me when an agent skips it. Some tasks need a combination.

## Which tool fits which task

<!-- grammar-ignore-next -->

| Kind of task                                                 | Tool      | One of mine                                                         |
| ------------------------------------------------------------ | --------- | ------------------------------------------------------------------- |
| Steps I keep asking for, or a standard for one kind of work  | Skill     | Fixing CI failures and review comments until a PR is ready to merge |
| Guidance for every session, where a skip costs little        | Rule      | Running only the tests a change affects                             |
| An action to stop, check, or give a reminder about           | Hook      | Requiring a review before a PR opens                                |
| A mistake a tool can spot in code                            | Lint rule | A React effect that never cleans up after itself                    |
| A side job that needs its own context                        | Subagent  | Challenging a plan before any code is written                       |
| Work that starts without me, on a schedule or after an event | Routine   | Looking into a production alert                                     |

Birgitta Böckeler [sorts most of these by who decides to load them](https://martinfowler.com/articles/exploring-gen-ai/context-engineering-coding-agents.html), which explains much of the table. An agent usually chooses whether to open a skill, so "there always remains some uncertainty" about whether it will do so. A rule in `CLAUDE.md` or `AGENTS.md` is always loaded, but the agent can ignore it. A hook or a lint rule runs no matter what the agent decides.

## Steps I keep repeating become a skill

When I realize I've asked Claude to do the same thing multiple times, I make it a skill, especially if I want it to use certain MCP servers or load specific skills. Here are some I use a lot. The first two items replaced prompts I used to type by hand:

- `babysit` keeps an open PR ready to merge. It resolves conflicts, fixes CI failures, answers review comments, and checks again after each push; I run it more than any other skill.
- `work-issue` and `work-plan` take a GitHub issue or a written plan to an open PR, including the worktree, the tests, and the review.
- `wait-what` asks the agent to explain its last message again in plain language. I adapted it from [Matt Pocock's skills](https://github.com/mattpocock/skills), and it saves me from having to type "I don't understand" and "explain why".

## Some skills should only start when I say so

By default, an agent can open any skill it thinks is relevant. One line of front matter turns that off:

<figure>

```yaml
disable-model-invocation: true
```

<figcaption>Tested with Claude Code 2.1.358.</figcaption>
</figure>

The skill also doesn't take up any context until I run it. About 4 in 10 of the skills in my collection are manual-only. Two questions help me decide:

- Would I mind if an agent started this at the wrong moment?
- Does an agent ever need it without me asking?

Because my skill for clearing Dependabot alerts can open several PRs, I want to choose when it runs. Anthropic's docs [make the same point](https://code.claude.com/docs/en/skills) about deploys: "You don't want Claude deciding to deploy because your code looks ready." The comment skill only helps if agents can open it while they write code, so it stays available. `babysit` does too, since `work-issue` hands its PR to it.

## A rule is enough when a skip costs little

Recently, I wanted agents to tell me when a task looked like it should become a skill. I added a rule to the `AGENTS.md` in our main repo. Here it is, trimmed:

> If the task looked repeatable, say so last. When a task you'd expect to recur needed project-specific steps … and no skill covered them, end the final report with one line naming the skill that should own them. If none does, suggest a new one.

It rarely fires. In a rough search of my sessions since then, only about 1 in 40 had a suggestion. I often start a prompt by invoking an existing skill, so there probably aren't many tasks left that should become one. Agents may also be skipping the rule, and I didn't check how often.

Even so, it paid off while I was writing this post. An agent had just moved the tests for some of our skills to a new model, and it pointed out that we'd have to repeat that work with every model release and that no skill covered it. I've since built one.

Anthropic [recommends a hook](https://claude.com/resources/articles/steering-claude-code-skills-hooks-rules-subagents-and-more) for an "every time X, always do Y" instruction that should happen reliably. But a hook is more complex and takes more maintenance, and a missed suggestion costs me almost nothing, so I prefer to leave this one as a rule.

<!-- grammar-ignore-next -->

A rule has a cost of its own, though. It loads in every session, and an agent may follow it even after it goes stale. In [an October 2026 preprint](https://arxiv.org/abs/2610.30571), Claude Code and Codex CLI worked in projects built to test this. Unless they were told that existing code comes first, about 90% of their choices followed the stale instruction file. [A December preprint](https://arxiv.org/abs/2612.33355) used bug fixes in real repos, and when the stale note was in `AGENTS.md`, the stale value reached the final patch in about 14% of runs.

It's important to keep rules few and current. The October study tested a one-sentence fix. In the user's own instruction file, the authors added that existing code takes precedence over the documentation when they conflict. With that sentence, about 91% of choices matched the code. The December study tested a similar sentence and saw no improvement, though the sample size was small.

## An action I need to stop gets a hook

At the end of August, one of my agents opened a GitHub issue I didn't want, about work another agent was already doing. I wrote a rule against opening one unless I asked, but agents skipped it anyway. Now a hook asks me before an agent opens an issue. I told that story in [Rules my agents ignored until hooks enforced them](/posts/rules-my-agents-ignored-until-hooks-enforced-them/). While I said I no longer rely on `CLAUDE.md` to hold a rule, I still use one when a skip costs as little as a missed suggestion.

A hook can also hold an action until something else has happened. One of mine blocks an agent from opening a PR until a reviewer agent has been spawned to read the change.

## A mistake a linter can catch becomes a lint rule

If a lint rule can handle it, it shouldn't be an instruction at all. For example, we have a rule that flags a React effect with no cleanup function. The author either adds one or writes down why the effect is safe without it. The linter checks for it every time, which saves the tokens an instruction would use. It takes less maintenance than a hook, which is the only other way to be certain the check happens on every run. But even a hook can [quit before it checks anything](/posts/a-broken-check-could-silently-skip-my-ai-reviews/#my-hooks-had-the-same-gap-but-not-on-my-machine), and the agent carries on as if it had passed.

A hook linting an agent's edits before its turn ends ensures the mistake gets fixed before a reviewer ever sees it. [The linter is the cheapest reviewer](/posts/the-linter-is-the-cheapest-reviewer/) covers how I write those.

## A job that needs its own context gets a subagent

A subagent starts fresh, does one job, and reports back. I use them for review when nothing cheaper works, such as noticing that an authorization check is missing. A separate agent does that better because [the agent that wrote the code misses its own mistakes](/posts/why-my-agents-dont-review-their-own-code/).

Review isn't the only use. Before `work-issue` writes any code, a subagent challenges the plan. It looks for other approaches and checks whether we've already tried or rejected this one, while changing direction costs nothing. Wide searches are another good fit. Anthropic's docs [suggest a subagent](https://code.claude.com/docs/en/sub-agents) when a side task would "flood your main conversation with search results, logs, or file contents you won't reference again."

## Work that starts without me becomes a routine

A routine is an agent run that starts without prompting. Anthropic now calls these scheduled tasks, but a schedule is only one way to start them.

On a schedule, I use routines for upkeep that's easy to put off:

- Every week, one reads recent bug tickets and review comments, then opens a PR with lint rules for the mistakes a linter could have caught.
- Every few hours, one looks through new production errors, reports which ones need work, and opens a PR if there is an obvious fix.

Others respond to an event:

- When a PagerDuty alert fires, a routine checks our monitoring and recent deploys, then adds a note to the incident with the likely cause and the evidence for it. It can't restart anything or roll anything back.
- When CI keeps failing on `main`, one finds the change that broke it and opens a small PR to fix it, or explains what went wrong.

These jobs have a few things in common. They repeat; they can finish without asking me a question; and they end in something a person can check, such as a PR or a note. None of them can merge. The steps usually live in a skill, and the routine decides when they run. Many of those skills started as prompts I typed by hand.

The PagerDuty routine is one of our first steps toward AI-powered SRE. The CI one exists because of a trade-off: to move faster, we don't require a PR to be up to date with `main` before it merges. That rarely causes a problem, but when CI does fail on `main`, we don't always notice right away. The routine does, and it can have a fix ready before anyone on the team knows something broke.

## Some tasks need a combination

The comment skill I started this post with needed a hook and a reviewer agent behind it.

Long comments are hard to read, and they can be misleading. Some of the worst offenders documented what the code _used_ to do. Long comments also consume tokens each time an agent reads the file. Lauren Tan described another problem in [a talk posted in November 2026](https://ai.engineer/talks/O_zcc6Xl12g-all-code-is-slop-except-mine): at Cursor, agents wrote comments justifying a quick fix, and the fix spread through the codebase. Her team on Grok Bot banned 99% of comments and moved the guidance into lint messages.

The first version of our comment skill said what a comment is for, but not how long it should be:

> A comment exists to explain why — a decision, constraint, or invariant a future reader (agent or human) could not infer from the code itself. That is the only thing comments are for here.

Comments kept coming out too long, so in July I added a blunter line:

<!-- grammar-ignore-next -->

> Default to one line. Need more than two? You're over-explaining — cut to the reason and link the source …

<!-- grammar-ignore-next -->

The new line wasn't enough either. In August, I added two things on the same day. The first is a hook that steps in the first time an agent's edit adds a comment in a session. Instead of blocking the edit, it provides the agent with a short version of the standard and tells the agent where to find the skill. Here's the start of that message:

> This edit adds a code comment. The comment standard binds here: a comment explains why — one line by default, two is a ceiling you justify.

The second is a reviewer agent that reads only the comments a diff adds. The skill sets the standard, the hook raises it while the agent is writing, and the reviewer catches what gets through.

I sampled merged PRs from each month to see if it worked. In July and August, about 30% of the comments they added ran past two lines. From September to November, it ranged from 4% to 20%, and in December, it was about 2%. The models and the rest of my guidance changed over those months too, so the hook and the reviewer can't take all the credit, but the reviewer finds problems with comments often enough, and they are now getting fixed.

## Start with what doesn't depend on the agent

When I'm not sure which one to use, I start with the one that leaves the least to the agent. That's a lint rule. If a linter can't catch it but a hook can, I write the hook, because it runs the same way every time and uses fewer tokens than a reviewer. I save reviewer agents for what's left.

Rules, skills, and routines depend on when the guidance is needed. Guidance for every session goes in a rule, and guidance for a specific task goes in a skill. If the work should happen without me, it's a routine.

Think of something you've told your agents more than once this week. Which of these should it have been?
