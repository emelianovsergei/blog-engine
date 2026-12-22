---
type: "concept"
title: "Bugbot High/Medium Self-Heal"
description: "Bounded rewrite loop that clears unresolved Bugbot High/Medium comments on an otherwise approved autoblog PR so merge-pending can ship."
tags: ["concepts", "ci", "automation", "bugbot", "review"]
timestamp: "2026-12-22"
sources: []
---
# Bugbot High/Medium Self-Heal

This page used to describe Codex P0/P1 heal. The filename and
`[[concepts/codex-heal]]` link stay so existing references keep working.
GitHub PR review is now Cursor Bugbot (`cursor[bot]`, check run
`Cursor Bugbot`). Codex auto-review is disabled.

[[concepts/autofix-loop]] recovers from a failing **AI review**. [[concepts/ci-heal]]
recovers from red **CI**. Neither sees the state that actually stranded Pulse
#381 and Promax #299: AI review PASS, CI green, `autoblog-approved-pending`,
and an unresolved reviewer **Medium** (legacy: Codex P1) that
`autoblog-merge-pending` skip-logs while the job stays green. Generate's
in-flight lock then drops the next daily slot.

`examples/autoblog-codex-heal.yml` is the net for that state. The workflow
file name is unchanged; the job is `Autoblog Bugbot Heal`.

## State machine

```
unresolved Bugbot High/Medium on current HEAD
    no AUTOBLOG_PAT ──────────────► skip + comment
    [autoblog-codexfix] count ≥ cap ► autoblog-codex-p1 + handoff
    else ─► map comments to ReviewResult (Low dropped) ► blog-engine-rewrite
            ► blog:check ► npm run build ► commit [autoblog-codexfix]
            ► reply in each High/Medium thread ► push with PAT ► `bugbot run`

unresolved Bugbot High/Medium only on an older SHA
    Bugbot has not judged current HEAD ► wait
    Bugbot judged HEAD with no new High/Medium ► resolve old High/Medium threads (leave Low)

no unresolved High/Medium ► noop (merge-pending may ship)
```

High always holds in merge-pending. Medium holds when `AUTOBLOG_HOLD_ON_CODEX_P1`
is true (the variable name is unchanged). Low never heals and never holds.

Severity mapping: Bugbot **High** = legacy P0, **Medium** = legacy P1,
**Low** = legacy P2. Leftover Codex badges still parse.

Do **not** ask Bugbot to rewrite the PR from a comment. That path has no
attempt cap and no build gate.

## Loop-prevention

- Attempt counter = PR comments containing `<!-- autoblog-codex-heal-run -->`,
  posted at the start of every rewrite (including no-diff and failed
  builds). Successful pushes still use `[autoblog-codexfix]` in the commit
  message. Cap is `AUTOBLOG_MAX_CODEXFIX` (default 2). `autoblog-codex-p1`
  is terminal: eligibility skips it. Separate from `[autoblog-autofix]` /
  `[autoblog-cifix]`. Marker and label names stay so in-flight consumer PRs
  keep their counters.
- A Bugbot pass is the `Cursor Bugbot` check on HEAD: `success` is clean;
  `neutral` or `failure` means findings (or a cancelled/error run). The
  check is commit-bound, so a clean pass is machine-verifiable.
- Do not resolve High/Medium threads on the push. Merge-pending holds on any
  unresolved Medium; resolving immediately would let it squash a head Bugbot
  has not seen. Resolve only after Bugbot has judged the new HEAD: check
  `success`, or a completed check whose output says the review finished.
  `neutral` alone is not enough — it also means cancelled or errored.
- Bugbot auto-reviews on `synchronize` after a PAT push. The healer also
  comments `bugbot run` after the push. Bugbot ignores that command when a
  bot or GitHub App posts it, so the comment uses `AUTOBLOG_PAT`.
- Trigger is `pull_request_review` from `cursor[bot]`, `check_run` completed
  for `Cursor Bugbot` (a clean pass may post no review), plus a daily scan
  and `workflow_dispatch`. Not `synchronize`, so the PAT push cannot cancel
  the job that just pushed.
- Backfill PRs are skipped (do not rewrite old bodies).

Mapper: `examples/scripts/codex-comments-to-review.sh`. Consumers copy it to
`.github/scripts/`. The filename is unchanged. No engine pin bump — Promax
stays on v0.15.0.

See [[concepts/delivery-guarantee]], [[concepts/autofix-loop]],
[[concepts/unreachable-success-path]].

PRs labelled `autoblog-claude-reviewed` are not eligible. Grok rewrites are
off for Claude-written posts, so an unresolved High/Medium on one holds for a
human. The watchdog surfaces it after the merge delay plus 3h. See
[[concepts/claude-writer]].

## Custom Notes
