---
title: "Every finding was real, and few of them mattered"
description: "Before I opened the PR for my blog's security.txt, it went through four rounds of review by my reviewer agents, and every finding they raised was real. The change more than doubled, and when I questioned its daily check, the agent that wrote it admitted the date validation was more than the file needs, so I had it remove most of that code."
pubDatetime: 2026-12-22T15:28:00-06:00
modDatetime: 2026-12-30T15:34:00-06:00
draft: false
tags:
  - reviewer-agents
  - guardrails
---

<!-- grammar-ignore-next -->

Earlier this month, Cloudflare flagged my blog's domain for missing a `security.txt`, the small file that tells security researchers how to reach you. The fix was a four-line file, plus a step in my site's daily production check that fails when the file is about to expire, so the failure email doubles as my yearly renewal reminder. Before I opened the PR, it went through four rounds of review by my reviewer agents. Every finding they raised was real, and by the end the change had more than doubled. Then I questioned the daily check. The agent that wrote it defended the schedule but admitted the date validation was "more than a file you edit once a year needs", so I had it remove most of that code.

## The reviewers catch what I'd have missed

<!-- grammar-ignore-next -->

From August to November 2026, about 70% of the high- and highest-risk PRs I reviewed at work had at least one finding from a third-party automated reviewer that the author fixed before merge. A few of them:

- A code comment called a function "pure", but the function it called used up a one-time permission. The automated reviewer read the called function and caught the false claim.
- An access check lived in a method the framework never calls when it creates a record, so the create endpoint skipped a check that every other endpoint enforced.
- A redaction step cut text down to a short prefix _before_ scanning it for names and email addresses, so anything that straddled the cut would have gone through unredacted. We caught it before any personal data was exposed.

In most of these, the automated reviewer commented, and the author fixed it, before I started my own review, which let me review a cleaner diff than I otherwise would have. The automated reviewers do get things wrong. On one PR, an automated reviewer confidently said a user ID was an integer; the author changed the code to match, and I had to point out that the ID is a UUID.

My own reviewer agents work the same way, as [fresh agents](/posts/why-my-agents-dont-review-their-own-code/) rather than the agent that wrote the code, and they run before I open a PR.

<!-- grammar-ignore-next -->

## A score says a finding is real, not that it's worth the code

Back to `security.txt`. Here's how the change grew. The counts are lines added under `scripts/` and tests in the production check's test file, which had 19 tests before the branch:

| Stage                                       | Lines added | Tests |
| ------------------------------------------- | ----------- | ----- |
| First version, before review                | 174         | 24    |
| After a cleanup pass and four review rounds | 354         | 32    |
| After my question and the cut               | 247         | 28    |

<!-- grammar-ignore-next -->

Seven of the branch's ten commits answered review findings. My reviewer agents caught that `Date.parse` quietly accepts `2027-02-30` by rolling it forward to March. They asked the check to accept lowercase `t` and `z` in timestamps, a `tel:` contact, and trailing spaces, which RFC 9116 (the `security.txt` standard) allows. They asked for exact boundary tests at 30 and 365 days, minute 75, and month 13. In the last round, one reviewer noted that a leap second (`23:59:60Z`) is valid but rejected. Every one of those was correct.

<!-- grammar-ignore-next -->

My pre-PR review loop gates on confidence. Each reviewer scores how sure it is that a finding is real, and my agent fixes anything at or above the gate. So a real edge case in a file I edit once a year gets the same fix as a real bug in a payment flow. When Anthropic launched Code Review, they reported that ["less than 1% of findings are marked incorrect"](https://claude.com/resources/articles/code-review). None of my reviewer agents were wrong on this PR either, but my general reviewer's instructions say that its score "grades whether the finding is real, not how much it matters."

## My agent fixed what nobody required

<!-- grammar-ignore-next -->

The misstep here is my agent's: it broke a limit I'd already written into my review loop. My review loop lets an agent fix a finding below the gate in one narrow case:

<!-- grammar-ignore-next -->

> Fixing one anyway is fine when it is obviously right and the fix is a line …

In the first round, my general reviewer made three suggestions below its gate, including requiring a strict RFC 3339 date in the file's `Expires` field. The agent made all three anyway, about 30 lines across three files, well past "a line". The later rounds of date validation were built on that choice. The loop's three-round cap stopped and asked me, because the trailing-spaces finding landed on the `Contact` matcher a round-two fix had already changed. I told it to fix that and run another round.

Two days later, the same thing happened while I was building a skill that helps me pick my next blog post, whose script parses the backlog table. Rounds two and three of the review added 86 net lines, including wording and test fixes. Some findings were real bugs, such as a post idea with an already-written outline being reported as out of step with its draft. Others cleared the gate too, but they were inputs I'll probably never write, like an escaped `\|` at the end of a status cell or a quoted URL in a draft's front matter. My agent covered most of those with a single compact test instead of a separate test for each, which kept the diff smaller. My review loop should have asked me whether they needed to be covered at all.

Anthropic's own prompting guide warns against this. Its sample prompt for keeping changes small says ["Don't add error handling, fallbacks, or validation for scenarios that can't happen."](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices#overeagerness) My reviewer agents asked for inputs that could technically happen, and my agent added code for nearly all of them.

Imbue [saw a related problem](https://imbue.com/blog/2026-04-29-how-ai-code-review-can-make-correct-code-worse) in an experiment published in April 2026. One agent reviewed code that another had written, and a third fixed what the review found. On average, the review and fixes didn't significantly change the test scores. But the weaker of the two models they used for fixing sometimes changed more than the review asked for. When they tried this on 15 tasks whose code already passed every test, the extra changes broke one of them. Letting the weaker model skip some of the findings, with instructions like "Address the issue when confident", reduced the extra changes.

## Where I put a human back in the loop

In November 2026, a teammate opened a PR at work to remove unnecessary barriers to deploying low-risk code. It included a check that read our Python settings file with regular expressions and decided whether a change to it was low risk. I reviewed it with my reviewer agents and posted their findings, alongside the automated reviewers'. Each round, one of them found one new way to sneak a real change past the check:

<!-- grammar-ignore-next -->

- a `;` inside a type annotation, hiding a second statement behind lint suppressions;
- a non-ASCII letter in a method name, which Python folds into a different, ASCII name;
- a safe-looking setting assigned another setting, then emptied in place with `*=`.

<!-- grammar-ignore-next -->

Every one was a real gap in a check that's supposed to fail closed. Every patch also gave the next round more parser to attack. Seven rounds in, I added two rules to my setup, and the PR merged with two low-likelihood gaps left as follow-ups. The first rule has my reviewer agents score this kind of input below the gate:

> An input only an author hiding a change would write — a lookalike Unicode name, a lint suppression added to smuggle in a second statement — rests on a colleague acting maliciously … so score it 50.

It has one exception:

> The exception is a gate whose author is the adversary it exists to stop: a hook that denies an AI coding agent's command, which a denied AI agent retries in another shape, or a check that runs on untrusted forks.

The second rule is the one that puts me back in the loop. The agent watching an open PR now stops and asks me instead of patching again:

> A second finding on one construct says the mechanism is the defect, and each patch to it hands the next reviewer one more input to find.

It gives me three options: "Replace the mechanism", "Split it out" into its own PR, or "Accept the gap" and say what covers it. That was a month before `security.txt`, and neither rule covers what happened there: nobody was hiding a change, and this stop only watches a PR once it's open. The pre-PR loop has its own stop, the one that asked me about the `Contact` matcher, and it waited until round three.

## Human review moved to what's worth fixing

In his write-up of a November 2026 podcast with Harjot Gill, CEO of the AI code review company CodeRabbit, Gergely Orosz summed up one of Gill's views as ["Human code review is dead, long live the human review!"](https://newsletter.pragmaticengineer.com/p/software-factories-and-code-reviews) The full takeaway is more moderate than the headline: "Harjot thinks that we will stop reviewing code generated by agents. Instead, we'll spend more time reviewing the planning and final asset." Ankit Jain went further on Latent Space in March 2026, in ["How to Kill the Code Review"](https://latent.space/p/reviews-dead): "Code must not be reviewed by humans." The site's editor added that they're "not there yet", though they called it "clearly on the horizon."

<!-- grammar-ignore-next -->

My own practice partly matches Jain's: a dedicated agent rates the risk of each PR, following a guidance doc that we maintain. I don't review low-risk PRs at all. I still read the code in medium-risk PRs, but not line by line the way I used to; I save that for the high- and highest-risk ones. Reviewers, mine and the automated ones, do most of the reading. What they don't do is ask whether a fix is worth its code, and the three stories above show that question coming up in the diff itself, after the plan was settled.

I might try handing part of that question to an agent, too. It would review the findings themselves, score how much each fix is worth, and drop the unlikely edge cases before my agent writes any code for them.

<!-- grammar-ignore-next -->

Other teams already filter what their reviewers find. HubSpot wrote, ["The most common failure mode wasn't incorrect feedback. It was unhelpful feedback."](https://hubspot.engineering/blog/automated-code-review-the-6-month-evolution/) They added a second agent that judges each review comment before it's posted. At Cloudflare, a coordinator agent [drops speculative findings and nitpicks](https://blog.cloudflare.com/ai-code-review), and the security reviewer is told not to flag "Theoretical risks that require unlikely preconditions".

Reviewers now do most of the finding, and they catch things I'd miss. What's left for me is deciding which findings deserve code. That's a judgment about this file, this risk, and who could break it, and an agent can only help if I write that context down first.
