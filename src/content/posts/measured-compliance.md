---
title: "Measured compliance for my agents' PR descriptions"
description: "I added a skill to our main repo hoping it would stop my AI agents from writing overly long PR descriptions, but it didn't change much. A second skill that makes them measure each description before posting cut the main section by almost two-thirds, though other sections have grown since."
pubDatetime: 2026-12-18T08:23:00-06:00
modDatetime: 2026-12-29T15:30:00-06:00
draft: false
tags:
  - skills
  - hooks
  - guardrails
---

In July 2026, I added a skill to our main repo with guidance for AI agents on drafting PR descriptions and linked it from the repo's Copilot instructions.

I had hoped it would prevent agents from drafting overly long PR descriptions, but it didn't change much. The main section of agent-written descriptions had a median of 1,614 characters in June and 1,650 in July.

In August, I added a second skill that has the agent measure its description before it posts, and a hook that blocks posting until that skill has loaded. By September, the median was 608. Unfortunately, other sections have grown since, so this is still an issue I'm struggling with.

## Teammates complained, so I wrote it down

I'd always noticed that agent-written PR descriptions ran long, but I didn't make it a priority until teammates started complaining.

In June 2026, during an engineering meeting focused on AI enablement, one of the topics raised concerned code comments: [AI-generated comments were way too long](/posts/skill-rule-or-hook/#some-tasks-need-a-combination). PR descriptions had the same problem.

On July 2, I wrote a `pr-writing` skill for our main repo. It named the patterns that made descriptions long. Here are four of them, trimmed:

<!-- grammar-ignore-next -->

> - Throat-clearing openers — "This PR implements…", "In this change, we…" …
> - File-by-file / line-by-line change logs — "In `foo.ts` I changed X; in `bar.ts` I added Y." …
> - Process narration — "First I…, then I…, finally I…" …
> - Marketing adjectives — comprehensive, robust, seamless, powerful …

Four days later, I added length budgets because the guidance was, as I put it in that PR, "principled, not enforced".

## My agents ignored the part about length

I don't remember an agent claiming it had followed the standard. As far as I can tell, they ignored it. The record shows they picked up our headings but not the length.

In June, only 23% of agent-written PRs used our template's "What does this PR do?" heading. Most used the agent's own "Test plan" heading, and a third used "Summary". In July, with the skill in place, 56% used our heading, but the median size of the section under it didn't move.

One caveat: we were still ramping up agent-assisted work. The first two weeks of December alone had about twice as many agent-written PRs as all of June, so the comparison isn't perfect. Early on, not every agent-written PR included the footer I used to count them, which makes June's count low.

## My own rule let a long description pass

The budget I added on July 6 capped "What does this PR do?" at one to three bullets. On July 29, I measured the open PRs.

One description met the cap with a single bullet that held 3,694 characters of essay. Another used five bullets, fit in 1,797 characters, and read better.

Lines made entirely of bold text got around the template the same way. `**Retention path**` on its own line is a heading that the template doesn't allow, and nothing caught it.

So for three weeks, a description could follow my rule and still be a wall of text. I switched to budgeting characters instead of bullets and added bold-only lines to the list of things to cut.

## Numbers, or it didn't run

What worked was a second skill, `prose-check-before-post`, which I shared with the team on August 5. Instead of restating the standard, it makes the agent measure the text it's about to post and paste the numbers into its report.

Trimmed, the measuring step looks like this:

<figure>

```bash
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
gh api "repos/${REPO}/pulls/<n>" --jq .body > /tmp/body.md
wc -m /tmp/body.md                          # whole artifact
grep -nE '^## ' /tmp/body.md                # real headings
grep -nE '^\*\*[^*]+\*\*$' /tmp/body.md     # bold pseudo-headings
awk '/^## What does this PR do\?/{f=1;next} /^## /{f=0} f' /tmp/body.md | wc -m
```

<figcaption>Tested with gh 2.96 and the <code>grep</code>, <code>awk</code>, and <code>wc</code> that ship with macOS 15.</figcaption>
</figure>

The rule above it in the skill says: "A gate that outputs no numbers did not run." Anthropic's [best practices](https://code.claude.com/docs/en/best-practices) give the same advice for any check: "ask Claude for _evidence_: the command it ran and its output, or the screenshot."

A skill only works if it loads. On August 20, I added a hook that blocks the commands that post prose, such as `gh pr create` and `git commit -m`, until that skill has loaded in the session. Its message, trimmed:

```text
Blocked: this command publishes prose and the prose gate has not run this session.
[…]
Then measure the text you are about to post (character counts, headings, bold
pseudo-headings), tighten it, and re-run this command.
```

The hook [fails open on purpose](/posts/a-broken-check-could-silently-skip-my-ai-reviews/#id-still-let-the-call-through). If it can't read its input, it lets the call through. I would rather let the call through than have the agent get stuck.

On September 1, I halved the budget for "What does this PR do?" to 600 characters.

From the start, the skill also protected the evidence: "Never delete evidence to hit a number." Agents should restructure the text instead, placing the conclusion first and folding the long evidence into a `<details>` block.

In late August, a teammate ran the gate over a release QA checklist and found that cutting to the budget would have deleted test steps. The rule held, and the budget gave way where it had to: a section with nothing below it could run longer, and text inside `<details>` stopped counting.

## The section shrank by almost two-thirds

On 2026-12-17, I measured every merged, non-bot PR opened in the repo from April to December 2026. I counted a PR as agent-written when its description carries Claude Code's "Generated with Claude Code" footer.

| Month (2026)           | Use the template heading | Median "What does this PR do?" | Median whole description |
| ---------------------- | ------------------------ | ------------------------------ | ------------------------ |
| June                   | 23%                      | 1,614                          | 2,677                    |
| July                   | 56%                      | 1,650                          | 2,860                    |
| August                 | 50%                      | 1,350                          | 3,088                    |
| September              | 91%                      | 608                            | 1,935                    |
| October                | 98%                      | 575                            | 1,960                    |
| November               | 97%                      | 585                            | 2,318                    |
| December (to the 17th) | 99%                      | 612                            | 2,474                    |

August is a transition month with few footer PRs. The section's median sits almost exactly on the 600 budget. Proof that the gate works.

## I didn't see the drift until I wrote this post

I didn't know how far the descriptions had crept back until I pulled these numbers for this post.

From September to December, the average agent-written description grew by about 700 characters (that's the mean; the table shows medians). Part of that is "User-visible impact", a section we added on purpose at the start of September. It accounts for only about 45 characters.

Most of the growth is in Discussion, which had no budget, and in the longest descriptions of the section that did:

- Discussion: The median went from 536 characters in October to 684 in December. Its 90th percentile nearly doubled, from 1,088 to 1,976.
- The longest "What does this PR do?" sections: The median holds at about 600, but the 75th percentile rose from 694 in October to 1,055 in December.

Over the same months, the share of those sections over 1,500 characters went from 8% to 14%. The median was right on budget, but a quarter of descriptions ran far past it.

## What I haven't solved

If you want to try this, pick one standard your agent is supposed to follow. Make it prove that it is following it, every time, before it posts. Look for the gaps.

My agents worked around my limitations by expanding the Discussion section. Recently, I added a budget for the Discussion and another for the full description, which again includes the text inside `<details>`. I don't know yet whether that fixes it or just shifts the drift elsewhere.

I'll write up what I changed, and what the numbers did, in a follow-up post.
