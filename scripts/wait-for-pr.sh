#!/usr/bin/env bash
# Waits until pull request $NUMBER, last pushed at $SHA, can merge: no conflict, and every check main requires passed.
set -euo pipefail

repo="repos/$GITHUB_REPOSITORY"
required=$(gh api "$repo/rules/branches/main" | jq '[.[] | select(.type == "required_status_checks").parameters.required_status_checks[].context]')
if [[ "$(jq length <<< "$required")" == 0 ]]; then
  echo "::error::main requires no checks, so there's nothing to wait for."
  exit 1
fi

# The pull request can still show the commit before $SHA, whose checks passed, just after a push.
lag=6
# Ends at the workflow step's timeout.
while true; do
  # Read each time: a push to the branch cancels the old commit's checks.
  pull=$(gh api "$repo/pulls/$NUMBER") || { sleep 20; continue; }
  if [[ "$(jq -r .state <<< "$pull")" == closed ]]; then
    echo "Pull request $NUMBER was merged or closed."
    exit 0
  fi
  sha=$(jq -r .head.sha <<< "$pull")
  if [[ "$sha" == "$SHA" ]]; then lag=0; fi
  if [[ "$lag" -gt 0 ]]; then
    lag=$((lag - 1))
    sleep 20
    continue
  fi
  mergeable=$(jq -r .mergeable <<< "$pull")
  if [[ "$mergeable" == false ]]; then
    echo "::error::Pull request $NUMBER conflicts with main."
    exit 1
  fi
  results=$(gh api "$repo/commits/$sha/check-runs?per_page=100" | jq --argjson required "$required" '
    [.check_runs[] | {id, name, result: (if .status == "completed" then .conclusion else "pending" end)}] as $runs
    | [$required[] as $name | ($runs | map(select(.name == $name)) | max_by(.id)) // {name: $name, result: "pending"}]') || { sleep 20; continue; }
  failed=$(jq -r '[.[] | select(.result | IN("success", "neutral", "skipped", "pending") | not) | .name] | join(", ")' <<< "$results")
  if [[ -n "$failed" ]]; then
    head=$(gh api "$repo/pulls/$NUMBER" | jq -r .head.sha) || { sleep 20; continue; }
    if [[ "$head" != "$sha" ]]; then continue; fi
    echo "::error::Pull request $NUMBER failed: $failed"
    exit 1
  fi
  if [[ "$mergeable" == true ]] && jq -e 'all(.result != "pending")' <<< "$results" > /dev/null; then
    echo "Pull request $NUMBER is ready to merge."
    exit 0
  fi
  sleep 20
done
