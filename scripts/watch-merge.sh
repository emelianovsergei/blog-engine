#!/usr/bin/env bash
#
# Poll a PR until Cursor Bugbot has cleared the CURRENT head, then squash-merge it.
#
#   scripts/watch-merge.sh <owner/repo> <pr-number> [max-polls] [interval-seconds]
#   scripts/watch-merge.sh --print-config
#
# Exit codes:
#   0  merged (verified by re-reading the PR, not by trusting the merge command)
#   3  Bugbot left findings on the current head — needs a human, nothing merged
#   4  timed out waiting for a review — nothing merged
#   5  PR is not in a mergeable state (closed, draft)
#   6  merge was attempted and did NOT take effect
#   7  merge outcome could not be verified (distinct from 6: unknown, not failed)
#
# DESIGN NOTE — why the check run is the approval signal
#
# Bugbot publishes a GitHub check named "Cursor Bugbot" on the commit it judged:
#   success  — no issues, and no unresolved Bugbot comments from earlier runs
#   neutral  — findings (the default), a run cancelled by a newer commit, or an
#              internal error
#   failure  — findings, when the check is configured to fail on unresolved issues
# The check is bound to a SHA by construction, so a clean pass is machine-
# verifiable. That is the opposite of the previous reviewer, whose clean pass
# was only a 👍 with no commit id.
#
# `gh pr checks` treats a neutral conclusion as passing. Findings therefore
# cannot be read off the combined CI status: this script reads the Bugbot check
# and the unresolved reviewer threads itself, and judges the rest of CI
# separately. An empty CI rollup is pending, not green.
#
# Every rule below fails CLOSED: any read it cannot complete ends the poll and
# retries, rather than feeding a default into the merge decision.
#
# Config (env):
#   WATCH_MERGE_BOT_ID       numeric GitHub id of the reviewer (default cursor[bot])
#   WATCH_MERGE_BOT_LOGIN    login without the [bot] suffix (default cursor)
#   WATCH_MERGE_CHECK_NAME   check-run name (default "Cursor Bugbot")

set -uo pipefail

BOT_ID="${WATCH_MERGE_BOT_ID:-206951365}"
BOT_LOGIN_BARE="${WATCH_MERGE_BOT_LOGIN:-cursor}"
BOT_LOGIN_BARE="${BOT_LOGIN_BARE%\[bot\]}"
CHECK_NAME="${WATCH_MERGE_CHECK_NAME:-Cursor Bugbot}"

if [ "${1:-}" = "--print-config" ]; then
  printf 'BOT_ID=%s\nBOT_LOGIN_BARE=%s\nCHECK_NAME=%s\n' "$BOT_ID" "$BOT_LOGIN_BARE" "$CHECK_NAME"
  exit 0
fi

REPO="${1:?usage: watch-merge.sh <owner/repo> <pr-number> [max-polls] [interval-seconds]}"
PR="${2:?usage: watch-merge.sh <owner/repo> <pr-number> [max-polls] [interval-seconds]}"
MAX_POLLS="${3:-24}"
INTERVAL="${4:-90}"

say() { printf '%s\n' "$*"; }

# Latest completed-or-running check of CHECK_NAME on this SHA. Empty if none.
# Prints: status<TAB>conclusion
read_review_check() {
  local sha="$1" json
  if ! json=$(gh api --paginate --slurp "repos/$REPO/commits/$sha/check-runs?per_page=100" 2>/dev/null); then
    return 1
  fi
  printf '%s' "$json" | jq -r --arg n "$CHECK_NAME" '
    [.[].check_runs[]? | select(.name == $n)]
    | sort_by(.started_at // .completed_at // "")
    | last
    | if . == null then empty else "\(.status)\t\(.conclusion // "")" end
  '
}

# CI on this SHA, excluding the reviewer check (and its Autofix sibling).
# Also reads commit statuses. Prints: pending<TAB>failing   (counts)
# No checks and no statuses is pending: CI has not started.
read_ci() {
  local sha="$1" json status pending failing st_pending st_failing
  if ! json=$(gh api --paginate --slurp "repos/$REPO/commits/$sha/check-runs?per_page=100" 2>/dev/null); then
    return 1
  fi
  if ! status=$(gh api "repos/$REPO/commits/$sha/status" 2>/dev/null); then
    return 1
  fi
  pending=$(printf '%s' "$json" | jq -r --arg n "$CHECK_NAME" '
    [.[].check_runs[]?
      | select(.name != $n and .name != "Cursor Bugbot Autofix")] as $runs
    | [ $runs[] | select(.status != "completed") ] | length
  ')
  failing=$(printf '%s' "$json" | jq -r --arg n "$CHECK_NAME" '
    [.[].check_runs[]?
      | select(.name != $n and .name != "Cursor Bugbot Autofix")] as $runs
    | [ $runs[] | select(.status == "completed")
          | select((.conclusion // "") as $c
              | $c != "success" and $c != "skipped" and $c != "neutral") ] | length
  ')
  st_pending=$(printf '%s' "$status" | jq -r '[.statuses[]? | select(.state == "pending")] | length')
  st_failing=$(printf '%s' "$status" | jq -r '[.statuses[]? | select(.state != "pending" and .state != "success")] | length')
  local runs_n statuses_n
  runs_n=$(printf '%s' "$json" | jq -r --arg n "$CHECK_NAME" '
    [.[].check_runs[]? | select(.name != $n and .name != "Cursor Bugbot Autofix")] | length')
  statuses_n=$(printf '%s' "$status" | jq -r '[.statuses[]?] | length')
  case "$pending$failing$st_pending$st_failing$runs_n$statuses_n" in
    (*[!0-9]*) return 1 ;;
  esac
  if [ "$runs_n" -eq 0 ] && [ "$statuses_n" -eq 0 ]; then
    printf '1\t0\n'
    return 0
  fi
  printf '%s\t%s\n' "$((pending + st_pending))" "$((failing + st_failing))"
}

# Unresolved, current review threads from Bugbot or leftover Codex comments.
read_findings() {
  local threads
  if ! threads=$(gh api graphql --paginate -F owner="${REPO%%/*}" -F name="${REPO##*/}" -F pr="$PR" -f query='
        query($owner:String!,$name:String!,$pr:Int!,$endCursor:String){
          repository(owner:$owner,name:$name){
            pullRequest(number:$pr){
              reviewThreads(first:100, after:$endCursor){
                pageInfo{ hasNextPage endCursor }
                nodes{ isResolved isOutdated comments(first:1){ nodes{ author{ login } } } }
              }
            }
          }
        }' 2>/dev/null); then
    return 1
  fi
  printf '%s' "$threads" | jq -s -r --arg bot "$BOT_LOGIN_BARE" '
        [ .[].data.repository.pullRequest.reviewThreads.nodes[]
          | (.comments.nodes[0].author.login // "" | sub("\\[bot\\]$"; "")) as $login
          | select($login == $bot or $login == "chatgpt-codex-connector")
          | select(.isResolved == false and .isOutdated == false) ] | length'
}

# Re-read reviewer state and findings RIGHT NOW.
# Returns 0 only when the head is unchanged, the Bugbot check is still success,
# no findings are outstanding, and the rest of CI is still green.
revalidate() {
  local head_now check status conclusion findings ci pending failing tail_head

  if ! head_now=$(gh pr view "$PR" --repo "$REPO" --json headRefOid -q '.headRefOid' 2>/dev/null) \
     || [ -z "$head_now" ] || [ "$head_now" = "null" ]; then
    say "  -> could not revalidate the head; standing down"; return 1
  fi
  if [ "$head_now" != "$HEAD" ]; then
    say "  -> head moved to ${head_now:0:10}; standing down"; return 1
  fi

  if ! check=$(read_review_check "$HEAD"); then
    say "  -> could not revalidate the review check; standing down"; return 1
  fi
  status="${check%%$'\t'*}"
  conclusion="${check#*$'\t'}"
  if [ "$status" != "completed" ] || [ "$conclusion" != "success" ]; then
    say "  -> review check is no longer a clean success (${status:-missing}/${conclusion:-none}); standing down"
    return 1
  fi

  if ! findings=$(read_findings); then
    say "  -> findings unreadable; standing down"; return 1
  fi
  case "$findings" in (*[!0-9]*|"") say "  -> findings unreadable; standing down"; return 1 ;; esac
  if [ "$findings" -gt 0 ]; then
    say "  -> $findings finding(s) outstanding; standing down"; return 1
  fi

  if ! ci=$(read_ci "$HEAD"); then
    say "  -> CI is no longer readable; standing down"; return 1
  fi
  pending="${ci%%$'\t'*}"
  failing="${ci#*$'\t'}"
  case "$pending$failing" in (*[!0-9]*) say "  -> CI counts unreadable; standing down"; return 1 ;; esac
  if [ "${pending:-0}" -gt 0 ] || [ "${failing:-0}" -gt 0 ]; then
    say "  -> CI is no longer green; standing down"; return 1
  fi

  if ! tail_head=$(gh pr view "$PR" --repo "$REPO" --json headRefOid -q '.headRefOid' 2>/dev/null) \
     || [ -z "$tail_head" ] || [ "$tail_head" = "null" ]; then
    say "  -> could not confirm the head after the CI read; standing down"; return 1
  fi
  if [ "$tail_head" != "$HEAD" ]; then
    say "  -> head moved to ${tail_head:0:10} during revalidation; standing down"; return 1
  fi
  return 0
}

for i in $(seq 1 "$MAX_POLLS"); do
  [ "$i" -gt 1 ] && sleep "$INTERVAL"

  if ! PRJSON=$(gh pr view "$PR" --repo "$REPO" --json state,isDraft,headRefOid 2>/dev/null); then
    say "[poll $i] could not read PR; retrying"; continue
  fi
  STATE=$(printf '%s' "$PRJSON" | jq -r '.state')
  IS_DRAFT=$(printf '%s' "$PRJSON" | jq -r '.isDraft')
  HEAD=$(printf '%s' "$PRJSON" | jq -r '.headRefOid')
  if [ -z "$STATE" ] || [ "$STATE" = "null" ] || [ -z "$HEAD" ] || [ "$HEAD" = "null" ]; then
    say "[poll $i] PR read came back incomplete; retrying"; continue
  fi

  case "$STATE" in
    MERGED) say "already merged — nothing to do"; exit 0 ;;
    OPEN)   ;;
    *)      say "PR is $STATE, not OPEN — refusing to act"; exit 5 ;;
  esac
  [ "$IS_DRAFT" = "true" ] && { say "PR is still a draft — mark it ready first"; exit 5; }

  if ! CHECK=$(read_review_check "$HEAD"); then
    say "[poll $i] could not read the $CHECK_NAME check; retrying"; continue
  fi
  CHECK_STATUS="${CHECK%%$'\t'*}"
  CHECK_CONCLUSION="${CHECK#*$'\t'}"

  if ! FINDINGS=$(read_findings); then
    say "[poll $i] could not read review threads; retrying rather than assuming none"; continue
  fi
  case "$FINDINGS" in (*[!0-9]*|"") say "[poll $i] findings unreadable; retrying"; continue ;; esac

  if ! CI=$(read_ci "$HEAD"); then
    say "[poll $i] could not read CI; retrying"; continue
  fi
  CI_PENDING="${CI%%$'\t'*}"
  CI_FAILING="${CI#*$'\t'}"
  case "$CI_PENDING$CI_FAILING" in (*[!0-9]*) say "[poll $i] CI counts unreadable; retrying"; continue ;; esac

  say "[poll $i] head=${HEAD:0:10} check=${CHECK_STATUS:-missing}/${CHECK_CONCLUSION:-none} findings_on_head=$FINDINGS ci_pending=$CI_PENDING ci_failing=$CI_FAILING"

  if [ -z "$CHECK" ] || [ "$CHECK_STATUS" != "completed" ]; then
    say "  -> $CHECK_NAME has not finished on this head; waiting"
    continue
  fi

  # Findings: a failing check, or a neutral check with unresolved threads.
  # Neutral with no threads is an error or a cancelled run — wait, do not merge.
  if [ "$CHECK_CONCLUSION" = "failure" ] || [ "$FINDINGS" -gt 0 ]; then
    say "  -> Bugbot reviewed this head and left findings (check=$CHECK_CONCLUSION, threads=$FINDINGS). Not merging; a human decides."
    exit 3
  fi
  if [ "$CHECK_CONCLUSION" = "neutral" ]; then
    say "  -> $CHECK_NAME is neutral with no unresolved threads (cancelled, error, or findings already resolved); waiting"
    continue
  fi
  if [ "$CHECK_CONCLUSION" != "success" ]; then
    say "  -> $CHECK_NAME conclusion '$CHECK_CONCLUSION' is not a clean pass; waiting"
    continue
  fi

  if [ "${CI_PENDING:-0}" -gt 0 ] || [ "${CI_FAILING:-0}" -gt 0 ]; then
    say "  -> review clean but CI pending=$CI_PENDING failing=$CI_FAILING; waiting"
    continue
  fi

  if ! revalidate; then continue; fi

  say "  -> Bugbot success on this head, no findings, checks green, revalidated: merging"
  if ! gh pr merge "$PR" --repo "$REPO" --squash --delete-branch --match-head-commit "$HEAD" >/dev/null 2>&1; then
    # `gh pr merge` reads projectCards, which errors on repos still carrying
    # Projects-classic. The REST endpoint does not.
    say "  -> gh pr merge failed; trying the REST endpoint"
    gh api -X PUT "repos/$REPO/pulls/$PR/merge" -f merge_method=squash -f sha="$HEAD" >/dev/null 2>&1 || true
  fi

  # Assert the outcome. A merge command exiting 0 is not evidence the PR merged.
  LAST_SEEN=""
  for attempt in $(seq 1 24); do
    sleep 5
    if FINAL=$(gh pr view "$PR" --repo "$REPO" --json state,mergedAt \
        -q '"\(.state) \(.mergedAt // "")"' 2>/dev/null) && [ -n "$FINAL" ]; then
      LAST_SEEN="$FINAL"
      case "$FINAL" in
        MERGED*) say "MERGED $REPO#$PR — $FINAL"; exit 0 ;;
        CLOSED*) say "MERGE DID NOT TAKE EFFECT — PR is: $FINAL"; exit 6 ;;
      esac
    fi
  done
  say "MERGE OUTCOME UNVERIFIED after 2m — last seen: ${LAST_SEEN:-unreadable}."
  say "The merge was issued and may be queued. Check $REPO#$PR by hand before retrying."
  exit 7
done

say "TIMEOUT after $MAX_POLLS polls — Bugbot never cleared the head. Nothing merged."
exit 4
