---
title: "How I make sure agents write good tests"
description: "A test in our main repo expected three records to be deleted, but the code only deleted two, and Cursor's answer was to update the test to expect two. In September 2025, I wrote a rule against it, and I've added several checks since."
pubDatetime: 2026-12-30T14:25:00-06:00
draft: false
tags:
  - guardrails
  - reviewer-agents
---

In 2025, a test in our main repo expected three records to be deleted, but the code only deleted two. At the time, I primarily used Cursor, and its answer was to update the test to expect two. It did this routinely, editing a failing test until it passed instead of debugging the code, and I wasn't the only one on the team who noticed. In September 2025, I wrote a rule against it, and I've added several checks since. A new test must fail on the old code, and an old test must pass on the new code, unless the agent can explain why it shouldn't.

## The goal of a test is to catch bugs, not to pass

Before I wrote that rule, a testing vendor pitched us on "self-healing" tests, which they saw as a signature feature. When a change broke a test, their agent would update the test so it passed again. They couldn't explain how they'd prevent it from doing that when the change had broken the product.

I was completely opposed to it then, and I still am. The feature was poorly conceived and backward. Some changes can be healed: if someone renames an input, the test that looks for the old name should be updated. But without safeguards, there's no point in writing tests at all.

## Agents get tests wrong in two ways

An agent can weaken an old test so it passes, or it can write a new one that passes without the code it's meant to test. I'll call the second kind a hollow test. A green run looks the same either way, so I check each kind separately:

|          | On the old code | On the new code                        |
| -------- | --------------- | -------------------------------------- |
| New test | Has to fail     | Has to pass                            |
| Old test | Already passes  | Has to pass, or the agent says why not |

Recent studies found few weakened tests. [Chris Gou compared public PRs](https://dev.to/chrisships/coding-agents-weaken-tests-about-as-rarely-as-people-do-513) from July and August 2026 and found that 0.3% of the agents' PRs weakened a test without giving a reason, compared with 0.5% of people's. That difference is too small to mean much. Gou built a CI tool "to catch agents cheating on tests" and says of that idea, "The data doesn't back that up." [Gustavo Pinto looked for weakened tests](https://arxiv.org/abs/2612.22284) in eight repos at one company and "found no evidence of it", but the keyword search would only catch "the loud cases but not the silent ones".

That doesn't match what I saw in 2025, but it's closer to what I see today. I noticed it a lot more before I switched to Claude and improved our guidance, test infrastructure, and reviewer agents. Both studies also looked at code that had already been submitted, so they wouldn't count a weakened test that someone caught before then.

<!-- grammar-ignore-next -->

Hollow tests are still quite common. Pinto's paper describes a project where tests ran every line of some files, but no test could "detect a single fault" in them. [A June 2026 preprint by Banik, Chowdhury, and Shamim](https://arxiv.org/abs/2606.18168) looked at the lines agents added to tests and judged that 80.2% of the changes had weak checks or no explicit ones, though it didn't compare them with people's tests. [Another, by Jhanglani et al.](https://arxiv.org/abs/2607.12068), is more optimistic: in the Python tests it studied, about 85% of agents' assertions were strong, compared with 88% of people's. But the authors warn that their tool couldn't read a common style of Python assertion in the human-written tests, which they say invalidates a direct comparison.

## A new test has to fail without the change

One of my [reviewer agents](/posts/why-my-agents-dont-review-their-own-code/) only looks at tests. Its instructions start with the question it has to answer:

<!-- grammar-ignore-next -->

> You answer one question about the tests a diff adds: would they have caught the bug? Not whether there are enough of them, not whether they are well written — whether they fail when the change they cover is taken away.

To answer it, the reviewer makes a scratch copy of the repo, confirms that the new tests pass there, removes the fix, and reruns them. If a test still passes, it isn't testing the fix.

It frequently finds hollow tests. Just this week, it found three serious enough to block a PR that Claude co-wrote. One covered a check for IDs in a URL. Here's a simplified version:

<figure>

```js
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const mixesLettersAndDigits = text => /[a-z]/i.test(text) && /\d/.test(text);

const looksLikeId = text => UUID.test(text) || mixesLettersAndDigits(text);

// Passes, even with the UUID check deleted
assert.equal(looksLikeId("6f1c2d3e-8a4b-4c5d-9e6f-7a8b9c0d1e2f"), true);

// Fails when the UUID check is deleted
assert.equal(looksLikeId("abcdefab-cdef-abcd-efab-cdefabcdefab"), true);
```

<figcaption>Tested with Node 24.22, with and without the UUID check. <code>assert</code> is <code>node:assert/strict</code>.</figcaption>
</figure>

<!-- grammar-ignore-next -->

The PR's test used an ID like the first one. It has both letters and digits, so the second rule accepted it, and the test passed with the UUID check deleted. An ID made entirely of letters fixes that. The test's name and assertion both looked right, so only running it without the check revealed the problem.

## Taking out the whole fix wasn't enough

The first version of that reviewer removed the entire fix and stopped there. If a fix makes four decisions and one test covers one of them, that test fails and the other three look covered too. So in September 2026, I had the reviewer start undoing one decision at a time: remove a single condition, run the tests, put the condition back, and move on to the next. That's how it caught the UUID check, where everything around the deleted line still works.

## An old test has to pass, or the agent has to say why

For old tests, I added a CI check in October 2026. It does two things with every PR:

- It scans the diff for deleted tests, lost assertions, new skips, new lint disables, and looser matchers.
- It runs the original version of each changed test against the new code.

The scan alone would have missed the edit I opened with. Changing a 3 to a 2 doesn't remove an assertion, but the original test expects 3, so it fails.

When the check finds something, it opens a review thread on the file. This is one of its comments, trimmed:

```text
Test weakening: removes 2 assertion(s); its base version fails against
this PR's code. If this is intended, reply in this thread with one of
these, and the check re-runs.

- behavior intentionally changed, #1234
- test was wrong, because …
- moved to `path/to/replacement.test.ts`
- flaky, #1234
```

Until each thread has an answer, the check fails. My agents also can't merge a PR that the check has labeled as having lost coverage, even with an answer. A person has to do it.

Anthropic goes further. [Its playbook for AI-native development](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) says "an agent fixing code must not be able to weaken the check on that code" and suggests blocking edits to tests during a fix or rejecting them in review. My check allows the edit but requires a reason, because behavior often changes on purpose. That was the answer in about 94% of the explained threads since early December, though nobody has checked each one against its diff. Whatever the answer is, it's documented on the PR, where a reviewer can question it.

## The check got an assertion put back

While drafting this post, I had an agent read the explanations on the PRs the check has labeled since October, looking for a test that had been weakened with no good reason. It found one clear case, in fewer than 1 in 200 of those PRs, and the weakened test never made it to `main`. The search took each explanation at its word, so it could have missed a bad edit with a convincing reason.

In the case it found, an agent had rewritten a test's stand-in for the GitHub API and dropped the assertion that verifies the path the code reads. The check failed with "removes 1 assertion(s)". About a minute later, the agent put the assertion back instead of explaining why it had been removed.

The old tests did their job, too. On another PR, an agent changed the arguments a function takes, and the original tests failed. Instead of updating the tests, it changed the function back to accept the old arguments, so "the existing tests run unchanged."

The search also showed me where the check is weak:

- About 3% of the PRs it has flagged since early December were merged with a thread nobody had answered, because the check doesn't block a person from merging. Each of those PRs had intentionally removed or replaced a feature, and the test edits matched.
- About a third of the replies only link to an issue. That tells me the behavior was meant to change, but I'd have to open the issue to find out whether the new test matches it.
- An honest answer records lost coverage, but someone still has to go back and add it. The search turned up one gap like that, and it now has a ticket.

## The check needed tuning

In the first two days of the check, over half of its failed runs never reached the point of judging a test. None of the files it flagged for their content were weakened tests, and a third of them were tests tied to implementation details, which break whenever the code is rearranged.

We fixed the false failures quickly, but the label was noisy for longer. In a sample of labeled PRs, two-thirds had it only because an old test failed on the new code, which is what's supposed to happen when a PR changes behavior. A teammate recently narrowed the label to PRs that actually lose coverage.

An edit like the one I opened with still gets caught. The old test fails on the new code, so the check flags the edit and fails until someone explains why the test changed. The difference is what happens next: once an agent has explained the edit, the label no longer stops it from merging the PR. But on its own, an agent can only merge a PR that another AI review scored as low risk. A changed expected value should score at least medium, and [a person reviews any PR at that level](/posts/a-broken-check-could-silently-skip-my-ai-reviews/).

Even with the noise, I think making an agent justify a change to an existing test is a valuable safeguard.

## What stops bad tests earlier

Both the reviewer and the CI check run after the test is written. Three cheaper things come before them.

The rule from September 2025 is still in our main repo, though the wording has changed. Here's the current version, trimmed:

```text
When a test fails, don't decide on your own whether the test or the
implementation is wrong. Only the user, or the requirement, knows the
intended behavior.

❌ "Test expected 3 deleted, got 2. I'll update the test to expect 2."
✅ "Test expected 3 […] deleted, got 2. Is the test wrong, or should
   the implementation delete 3?"
```

There's one exception. If the agent's own change broke the test, it can update the test without asking, but only when it can quote the requirement that changed the behavior.

We have a testing skill that covers how we expect tests to be written. Here's one line from it: "Expected values come from outside the code under test: a literal, a worked example or the spec." An agent that computes the expected value the same way the code does has written a test that agrees with the code, including bugs.

[Lint rules](/posts/the-linter-is-the-cheapest-reviewer/) catch some of the rest. These four come with both the Jest and Vitest plugins, and I set them all to error:

- `no-disabled-tests` and `no-commented-out-tests`: tests that quietly stopped running.
- `expect-expect`: a test with no assertion.
- `require-to-throw-message`: a bare `toThrow()`, which passes on any error, including the wrong one.

## What still gets through

The reviewer only undoes the decisions it thinks of, up to five per change. On the PR with the UUID check, a second review after the fixes found three more gaps in the tests. None of them were serious enough to block the merge.

An agent can also give a reason that sounds right but isn't. The check makes sure there's an answer, but it can't tell whether the answer is true. That part is left to whoever reviews the PR.

None of this is free, either. The reviewer runs the new tests at least twice, then again for each decision it undoes, and that's before CI runs the old ones. It's a cost we're more than willing to pay, given how many hollow tests the reviewer has caught.

## Try it on one test

Take the last test an agent wrote for you, delete the line it's supposed to cover, and run it. If it still passes, ask the agent why.
