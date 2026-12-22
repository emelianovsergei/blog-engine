---
type: "concept"
title: "Unreachable Success Paths (Silent Green)"
description: "The recurring autoblog bug shape: an automated check whose success branch cannot be reached, failing in a way that looks like patience or approval."
tags: ["concepts", "ci", "workflows", "reliability"]
timestamp: "2026-09-17"
sources: []
---
# Unreachable Success Paths (Silent Green)

Nearly every autoblog delivery failure to date has had the same shape, and it is
not "the code was wrong." It is:

> A guard reported success without being able to observe the thing it guards.

The failures do not look like failures. A skipped job renders a green check. A
watcher that can never fire looks like it is still waiting. A comment that says
a fix landed looks like a fix landed. So run-level green is never evidence of
delivery — see [[concepts/delivery-guarantee]] for the check that is.

## Known instances

**Bugbot Medium hold + green merge job → in-flight lock drops the next post.**
`autoblog-merge-pending.yml` skip-logs unresolved Bugbot Medium (legacy: Codex
P1) and exits 0. Generate then skips (`open autoblog PR #N (in-flight lock)`).
Watchdog `STRANDED_PR_DAYS=21` does not fire. Pulse #381 and Promax #299 sat in
that state. Fixed by [[concepts/codex-heal]] plus a watchdog hold at
merge-delay+3h and an always-on High hold.

**Exact hour equality + delayed Actions tick → green skip, missed day.**
`generate-blog-post.yml` for `AUTOBLOG_INTERVAL>=1d` required
`PACIFIC_HOUR == AUTOBLOG_HOUR_PT`. GitHub hourly crons are often tens of
minutes (sometimes an hour) late. Pulse's 2026-09-17 1 AM PT slot never
fired; the next tick at 09:06 UTC (2 AM PT) logged
`not due — Pacific hour 2 != AUTOBLOG_HOUR_PT 1` and skipped the generate
job. A skipped job is a green check. Same shape as the DST off-twin skip
that hid the 2026-07-25 outage. Fixed in #39: first tick **at or after**
the hour on a due calendar day; catch-up if a late tick wraps past
midnight and days already exceed the interval. See
[[concepts/delivery-guarantee]].

**Permission missing → gate skips everything, forever.**
`gh pr checks` does not stop at the status rollup; it resolves
`checkSuite.workflowRun`, a field gated behind `actions: read`. Without that
permission the GraphQL query is rejected outright, `gh` exits 1, and
`autoblog-merge-pending.yml` treats every PR as "checks not passing" and skips
it — while the job itself exits 0. The merge gate was off for weeks and the
Actions tab was solid green. Fixed in `examples/autoblog-merge-pending.yml`
(#20), which now declares `checks: read` **and** `actions: read`.

**Predicate only satisfiable on rejection.**
`scripts/watch-merge.sh` originally detected the previous reviewer's approval
by matching the SHA in the review body against the PR head. That reviewer
posted a review body only when it *had* suggestions; a clean pass posted
nothing and swapped its reaction from 👀 to 👍. The watcher could therefore
fire only on rejection. Bugbot's `Cursor Bugbot` check is commit-bound:
`success` is a clean pass, `neutral`/`failure` means findings. The watcher
now reads that check on the current head.

**Unknown collapsed into definite.**
A failed review-comments fetch defaulted to zero findings, so a transient API
error could merge precisely the PR whose findings could not be read. Same shape
one level down, inside the tool written to catch it. Every unreadable state now
retries the poll instead of feeding a default into the decision (#22).

**Stale signal read as current — and the proxies that cannot fix it.**
An approval older than the current head is a verdict on superseded code. The
previous reviewer signalled a clean pass with a 👍, which carries no SHA, so
binding one meant inferring when a SHA became head — and every available proxy
leaked. `scripts/watch-merge.sh` now reads the `Cursor Bugbot` check on the
current head SHA. That check is commit-bound, so a clean `success` cannot be
attributed to an older head. A `neutral` or `failure` conclusion, or an
unresolved `cursor[bot]` thread, holds the merge.

**Success reported for work never committed.**
`/autoblog rewrite` posted its change-notes comment gated on
`hashFiles('change-notes.md') != ''` alone. `blog-engine-rewrite` always writes
`--notes-out` and always exits 0, including when the model returns the post
byte-identical (an ordinary success in [[modules/rewrite]]). The result: a green
run and a sticky comment listing revisions that exist only in the model's reply,
while the branch is unchanged, `autoblog-review-failed` is still attached, no
`synchronize` fires, and review never re-runs. Fixed in #21 by gating on the
commit, not the artifact — and by setting `changed=true` *before* the push, so a
failed push cannot leave the output unset (unset equals neither `true` nor
`false`, which would make both comment steps skip and the run say nothing —
the same bug in a new place).

## The rule that falls out

1. **A guard must fail loudly when it cannot observe.** Never default an
   unreadable state to the permissive value. Retry, or abort.
2. **Ask whether the success branch is reachable at all.** Write down the exact
   observable that fires it and confirm it occurs on the happy path. "It has
   never fired" is a finding, not a quiet quarter.
3. **Gate on the effect, not on the attempt.** A written file, a zero exit and a
   posted comment are attempts. A commit, a merge, a re-read of the resulting
   state are effects. `scripts/watch-merge.sh` re-reads the PR after merging and
   fails loudly if the merge did not take, because a merge command exiting 0 is
   not evidence the PR merged.
4. **Derive thresholds and cutoffs from data, not constants.** Hardcoded windows
   drift out of agreement with the text that quotes them.

This concept is the reason the pipeline has a watchdog at all
([[concepts/delivery-guarantee]]) and why the auto-fix loop counts marker
commits rather than trusting a step's exit code
([[concepts/autofix-loop]]).
