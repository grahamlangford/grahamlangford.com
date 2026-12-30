#!/usr/bin/env bash
# Waits until pull request $NUMBER can merge: no conflict, and every check main requires passed.
set -euo pipefail

repo="repos/$GITHUB_REPOSITORY"
required=$(gh api "$repo/rules/branches/main" | jq '[.[] | select(.type == "required_status_checks").parameters.required_status_checks[].context]')
if [[ "$(jq length <<< "$required")" == 0 ]]; then
  echo "::error::main requires no checks, so there's nothing to wait for."
  exit 1
fi

while true; do
  # Read each time: a push to the branch cancels the old commit's checks.
  pull=$(gh api "$repo/pulls/$NUMBER")
  if [[ "$(jq -r .state <<< "$pull")" == closed ]]; then
    echo "Pull request $NUMBER was merged or closed."
    exit 0
  fi
  sha=$(jq -r .head.sha <<< "$pull")
  mergeable=$(jq -r .mergeable <<< "$pull")
  if [[ "$mergeable" == false ]]; then
    echo "::error::Pull request $NUMBER conflicts with main."
    exit 1
  fi
  results=$(gh api "$repo/commits/$sha/check-runs?per_page=100" | jq --argjson required "$required" '
    [.check_runs[] | {name, result: (if .status == "completed" then .conclusion else "pending" end)}] as $runs
    | [$required[] as $name | ($runs | map(select(.name == $name)) | first) // {name: $name, result: "pending"}]')
  failed=$(jq -r '[.[] | select(.result | IN("success", "neutral", "skipped", "pending") | not) | .name] | join(", ")' <<< "$results")
  if [[ -n "$failed" ]]; then
    if [[ "$(gh api "$repo/pulls/$NUMBER" | jq -r .head.sha)" != "$sha" ]]; then continue; fi
    echo "::error::Pull request $NUMBER failed: $failed"
    exit 1
  fi
  if [[ "$mergeable" == true ]] && jq -e 'all(.result != "pending")' <<< "$results" > /dev/null; then
    echo "Pull request $NUMBER is ready to merge."
    exit 0
  fi
  sleep 20
done
