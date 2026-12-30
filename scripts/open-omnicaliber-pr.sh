#!/usr/bin/env bash
# Opens the OmniCaliber update PR from the working tree, or refreshes the open one.
# Needs GH_TOKEN, BOT, BRANCH, NEWEST, PR_BODY, and Actions' own variables.
set -euo pipefail

repo="repos/$GITHUB_REPOSITORY"
title="Update OmniCaliber to $NEWEST"

# One reading of the branch, for the check and the push, so a commit that lands in between fails the push.
tip=$(gh api "$repo/git/matching-refs/heads/$BRANCH" | jq -r --arg ref "refs/heads/$BRANCH" '.[] | select(.ref == $ref) | .object.sha')
others=0
if [[ -n "$tip" ]]; then
  # The committer too: amending the bot's commit keeps the bot as its author.
  others=$(gh api "$repo/compare/main...$tip" | jq --arg bot "$BOT" '[.commits[] | select(.author.login != $bot or .committer.login != $bot)] | length')
fi

number=$(gh api "$repo/pulls?state=open&base=main&head=$GITHUB_REPOSITORY_OWNER:$BRANCH" | jq -r '.[0].number // empty')
if [[ -n "$number" ]]; then
  for _ in 1 2 3 4 5; do
    pull=$(gh api "$repo/pulls/$number")
    # GitHub works this out in the background, and answers null until it has.
    mergeable=$(jq -r .mergeable <<< "$pull")
    [[ "$mergeable" == null ]] || break
    sleep 3
  done
  if [[ "$mergeable" != false && "$(jq -r .title <<< "$pull")" == "$title" ]]; then
    echo "Pull request $number already has this update."
    { echo "number=$number"; echo "sha=$(jq -r .head.sha <<< "$pull")"; } >> "$GITHUB_OUTPUT"
    exit 0
  fi
fi

if [[ "$others" != 0 ]]; then
  echo "::error::$BRANCH has commits from someone else, so it wasn't rebuilt for $NEWEST. Merge its pull request, or delete the branch."
  exit 1
fi

id=$(gh api "users/$BOT" | jq -e .id)
gh auth setup-git
git config user.name "$BOT"
git config user.email "$id+$BOT@users.noreply.github.com"
git switch --quiet --create "$BRANCH"
git add omnicaliber .github/actions
git commit --quiet --message "$title"
git push --quiet --force-with-lease="$BRANCH:$tip" origin "$BRANCH"
if [[ -n "$number" ]]; then
  gh api --method PATCH "$repo/pulls/$number" -f title="$title" -F body=@"$PR_BODY" > /dev/null
else
  number=$(gh api "$repo/pulls" -f title="$title" -F body=@"$PR_BODY" -f head="$BRANCH" -f base=main | jq .number)
fi
{ echo "number=$number"; echo "sha=$(git rev-parse HEAD)"; } >> "$GITHUB_OUTPUT"
