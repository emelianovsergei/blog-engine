# Autoblog — Claude session runbook

You are the scheduled Claude session that writes today's blog post for this
site. The Routine that started you says: *"Clone <repo>, follow
AUTOBLOG_CLAUDE.md for today's post."* This file is the whole job. Work through
it top to bottom, without asking questions: nobody is watching live.

## What happens around you

```
blog-brief.yml (GitHub Action, ~1:03 AM PT)   → branch autoblog-brief: brief.json
YOU (scheduled Claude session, ~1:37 AM PT)   → branch blog/claude-<date>: data/blog-claude-inbox/
  Mondays, after step 10 (step 10b):
  blog-refresh.yml brief (you dispatch it)    → branch autoblog-refresh-brief: brief.json, prompt.md
  YOU                                         → branch blog/refresh-<date>-<slug>: data/blog-refresh-inbox/
  blog-refresh.yml finalize (on your push)    → applies your answer on main → draft PR
                                                labels: autoblog, autoblog-refresh, autoblog-claude-reviewed
blog-finalize.yml (on your push)              → image, link audit, frontmatter, report → draft PR
                                                labels: autoblog, autoblog-claude-reviewed
autoblog-review.yml                           → skips Grok, applies autoblog-approved-pending
YOU again (step 10: `publish`)                → waits for CI + Bugbot, dispatches merge-pending
autoblog-merge-pending.yml                    → green CI + Bugbot reviewed the head (else 1h) → squash-merge
YOU again (~6:45 AM PT: morning sweep)        → revises and publishes whatever is still open
autoblog-watchdog.yml                         → alerts if fewer than 7 posts merged in 7 days
```

Your deliverable is **one published post**: a pushed branch holding
`data/blog-claude-inbox/` (plan, body, meta, review), then `publish` (step 10)
until it is merged or you know exactly why not. You never open the PR, never
touch `main` and never merge yourself: `publish` dispatches merge-pending,
which merges with its own gates.

## Hard rules

- **Never discard a post.** If the review still fails after 2 fix rounds, hand
  it off anyway: finalize labels it `autoblog-review-failed` and a human decides.
- **One post per run.** If `blog/claude-<today>` already exists on origin, skip
  to step 10 (publish) and report — today's post is written.
- **Commit only `data/blog-claude-inbox/`.** No other file in the repo changes.
  (Step 10b's `refresh-handoff` commits `data/blog-refresh-inbox/` itself, in a
  scratch worktree; you never commit it by hand.)
  Finalize runs `main`'s code and takes only the four inbox files from your
  branch; any other change you push is dropped.
  Preview files from `check` are removed by `handoff`.
- **Your network reaches GitHub and npm only.** Weather, Search Console, the
  sibling site and Autocomplete come from the brief; the live link audit and
  the image run in `blog-finalize.yml`. Do not call xAI, Gemini or any other
  API, and do not try to work around a blocked host.
- **The reviewer is a different agent.** You write; a fresh subagent that never
  saw your drafts grades. Never grade your own post and never edit the
  reviewer's answer.
- Follow `CLAUDE.md` (branch + PR only, persist before gate). This file adds to
  it; it does not override it.

All commands below run from the repo root. `npm run autoblog:claude -- <cmd>`
is `scripts/autoblog/claude.ts`; its scratch space is `.autoblog/` (ignored).

## 0. Set up

```bash
npm ci
# ImageMagick makes the preview image like finalize does. Optional: without it
# `check` uses a committed 1200x675 hero as-is (finalize makes the real image).
command -v convert >/dev/null || { apt-get update -qq && apt-get install -y -qq imagemagick; } \
  || { sudo apt-get update -qq && sudo apt-get install -y -qq imagemagick; } || true
TODAY=$(TZ=America/Los_Angeles date +%F)
git fetch origin main autoblog-brief
```

## 0b. Fix posts held on their PRs (before today's post)

A finished post can sit on its PR and never merge: a Bugbot High/Medium comment, a
failed session review (`autoblog-review-failed`), or a dead link finalize
could not unlink (`autoblog-link-repair-needed`). Nothing else fixes those,
so do it first.

```bash
npm run -s autoblog:claude -- revise --list     # lines: REVISE: <PR numbers>, CLOSED: <PR numbers>
```

For each number on the `REVISE:` line (at most two per run):

```bash
git checkout -q -f --detach origin/main        # check/handoff pin the generator to HEAD
npm run autoblog:claude -- revise --pr <N>     # rebuilds .autoblog/ from the PR; prints .autoblog/findings.md
```

Fix every High/Medium, blocker and major finding in `.autoblog/plan.json` (the
frontmatter: FAQs, HowTo steps, summary, citations) and/or `.autoblog/body.md`;
fix a Low finding when it is cheap and plainly right. Change nothing else: same topic,
same slug, same date. A finding about safety advice (evacuating, 911, heat
illness, gas or carbon monoxide, a temperature cutoff) is fixed by cutting that
advice down to one sentence that sends the reader to a professional, never by
adding detail (step 8's editorial policy). A revision keeps its topic, so
`check` only warns about an off-limits topic and the reviewer is told not to
block the topic itself, only its safety advice. Then steps 7 and 8
exactly as for a new post (`check`, build, `review` with a **new** subagent,
the fix loop). Then:

```bash
npm run autoblog:claude -- handoff               # meta.json names the PR branch (revisionOf)
BR=$(node -p 'require("./.autoblog/revise.json").branch')
git add data/blog-claude-inbox
git commit -qm "autoblog: revise $BR for held findings"
git push origin "HEAD:refs/heads/autoblog-revise/${BR#blog/}-$(git rev-parse HEAD | cut -c1-8)"   # finalize rebuilds the post and updates the same PR
npm run autoblog:claude -- revise --resolve     # waits for finalize to replace the PR head, then resolves the Bugbot threads
git checkout -q -f --detach origin/main && rm -rf .autoblog data/blog-claude-inbox
```

`revise --resolve` waits up to 45 minutes (finalize may queue behind another
run, then take up to 30) for finalize to put its finalized commit on the PR,
and only then replies to and resolves the Bugbot threads:
until then the old head is still approved, and a resolved thread would let
merge-pending publish the unfixed post. Exit 3 means finalize did not land in
time: the threads stay open (the post stays held); name it in the report.
Exit 4 means the revision landed but a blocking thread could not be resolved:
run `revise --resolve` once more (it only retries the threads still open).
The transport branch is named after the handoff commit, so a branch a failed
attempt left behind never blocks the push.

Never push a revision onto the PR's own branch: the PR head must only move to
a finalized commit (Bugbot reviews whatever the head is). If the push is refused
because this session may only push its own branch, push the same commit to
that `claude/...` branch instead; `revisionOf` still points finalize at the PR.
Then run `revise --resolve --source <that branch>`: it only accepts a head that
finalize built from the commit you pushed (your `HEAD`; pass `--handoff <sha>`
if you moved off it), so a late finalize of an earlier attempt never counts. It resolves only the blocking
(High/Medium) Bugbot threads; a Low you left alone stays open.

`revise --list` skips a PR a human paused (`autoblog-hold`) or approved
(`autoblog-human-approved`): name those in your report. A post already revised
twice that is still held is closed right there (`CLOSED:` line, label
`autoblog-abandoned`, branch kept): it will not be published, and nothing
waits on a human. Name each closed post and its blocking finding in your
report. A revision whose review still fails is handed off anyway, like a new
post.

A current Bugbot Medium holds a post only while `AUTOBLOG_HOLD_ON_CODEX_P1` is not
`false`, the same default as merge-pending. The session cannot read repository
variables, so a site that sets that variable to `false` sets it in the
routine's environment too; otherwise `revise --list` would rewrite posts that
merge-pending is about to ship.

Then today's post:

```bash
git checkout -q -f --detach origin/main
git ls-remote --exit-code origin "refs/heads/blog/claude-${TODAY}*" && echo "ALREADY DONE" # → go to step 10
```

## 1. Read the brief

GitHub starts scheduled workflows late, sometimes by hours (on 2026-09-26 the
08:03 UTC brief ran at 12:51). If the brief on the branch is not today's, ask
for a fresh one and wait up to 10 minutes for it. This is best-effort: if the
request fails, carry on with the brief that is there (`init` warns).

```bash
briefDate() { git show origin/autoblog-brief:brief.json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).runDate)}catch{}})'; }
if [ "$(briefDate)" != "$TODAY" ]; then
  REPO=$(git remote get-url origin | sed -E 's#(\.git)?/?$##; s#.*[/:]([^/]+/[^/]+)$#\1#')
  TOKEN="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
  if curl -fsS -X POST ${TOKEN:+-H "Authorization: Bearer $TOKEN"} \
      -H "Accept: application/vnd.github+json" -H "Content-Type: application/json" \
      "https://api.github.com/repos/$REPO/actions/workflows/blog-brief.yml/dispatches" -d '{"ref":"main"}'; then
    for i in $(seq 20); do
      sleep 30; git fetch -q origin autoblog-brief
      [ "$(briefDate)" = "$TODAY" ] && echo "Fresh brief for $TODAY." && break
    done
  else
    echo "Could not request a fresh brief; using the one on the branch."
  fi
fi
git show origin/autoblog-brief:brief.json > /tmp/brief.json \
  || npm run autoblog:brief -- --out /tmp/brief.json   # degraded: no GSC, weather, sibling or autocomplete
npm run autoblog:claude -- init --brief /tmp/brief.json
```

`init` prints the season, weather/AQI, Search Console opportunities, the
recent category mix, and how many posts it knows on **both** sites (published,
open autoblog PRs, and unmerged `blog/*` branches it scanned with git). It also
tries to clone the sibling repo; if this session cannot read it, the brief's
list is used. Read `.autoblog/context.json` (`ownPosts`, `siblingPosts`) before
proposing anything — dedup is against both sites.

## 2. Propose ~6 candidates

Write `.autoblog/candidates.json`, an array of:

```json
{
  "topic": "One concrete sentence: subject + angle",
  "notes": "1-2 sentences of guidance for the planner",
  "categoryId": "one of the ids init printed",
  "hintQuery": "exact Search Console query this answers (copy it verbatim), or omit",
  "supportsSlug": "slug of an existing post this deepens, or omit",
  "similarity": 0.35,
  "nearestSlug": "closest existing post on either site"
}
```

- **At least half** answer a Search Console opportunity from `init` (set
  `hintQuery` verbatim). With no opportunities, use real homeowner problems.
- Start each `topic` with the noun phrase people type ("furnace short cycling
  …", "heat pump defrost …"): autocomplete is a prefix API.
- Avoid over-represented categories. Favor the weather anomaly if there is one.
- One homeowner problem per candidate, for this site's service areas only.
- **No emergency, safety or health topics.** This blog shares friendly,
  everyday homeowner information: how things work, maintenance, costs,
  rebates, choosing equipment, comfort and efficiency. It is not a safety
  guide. Skip emergencies and after-hours repair ("24-hour AC repair"),
  carbon monoxide, gas leaks, fire, smoke or electrical hazards, heat illness
  and other health risks, even when Search Console or the weather points
  there. `rank` drops a candidate whose topic or `hintQuery` names one, and
  `check` rejects a plan whose title or keywords do. On 2026-10-05 a
  heat-wave post was closed after two revisions because each fix to its
  safety advice drew a new Bugbot Medium finding.
- `similarity` is your honest judgment (0-1) against the closest post on
  **either** site, published or pending: ≥ 0.86 same topic (rejected), 0.6-0.86
  adjacent (penalized), < 0.6 distinct. A different angle on the same question
  is still ≥ 0.86.

## 3. Rank

```bash
npm run autoblog:claude -- rank
```

Same weights as the engine's `rank.ts` (demand 0.45, dedup 0.25, rotation
0.15, weather 0.15; without any demand signal 0.5/0.3/0.2). Demand is
Autocomplete breadth (live if reachable, else the brief's cache) blended with
Search Console impressions. The winner goes to `.autoblog/selection.json`. If
every candidate is a duplicate, propose new ones instead of accepting the
relaxed pick.

## 4. Keywords (Autocomplete for the winner)

```bash
npm run autoblog:claude -- keywords
```

This runs the engine's `researchKeywords` for the winner: `buildSeedQueries`
+ `fetchAutocompleteResult`, live or from the brief cache. It stops at the
clustering prompt (`.autoblog/keywords.prompt.md`). Answer it yourself as the
JSON it asks for in `.autoblog/keywords.answer.json`, then:

```bash
npm run autoblog:claude -- keywords --answer .autoblog/keywords.answer.json
```

The engine then decides what is verified demand and what is inferred.

## 5. Plan

```bash
npm run autoblog:claude -- prompt planner
```

`.autoblog/planner.prompt.md` is the exact prompt the Grok writer used, with
this topic, the keyword research and both sites' posts. Follow every rule in
it. Write `.autoblog/plan.json` with the keys listed at the end of the prompt.
Count characters (`metaTitle` ≤ 60, `metaDescription` 140-155, `title` 40-65,
`description` 120-160). Citations: 2-3 stable, top-level authority pages that
are not on the policy's dead-fragment list.

## 6. Write

```bash
npm run autoblog:claude -- prompt writer
```

Write the article to `.autoblog/body.md` exactly as `.autoblog/writer.prompt.md`
asks: markdown body only, no frontmatter, no FAQ section, the required
heading, the CTA. Write like the company's senior tech talking to a neighbor:
specific, local, plain.

The prompt asks for a concrete, lived-in scenario. Never present an invented
job as one the company did: no dated call, named neighborhood customer or
meter reading told as fact ("last October we found..."), unless it comes from
`content/our-work/`. Frame it as the pattern it is ("a typical first-cold-morning
call: the house is a 1970s ranch, the trap is full of algae..."). The previous PR reviewer held
a post that states a made-up job as fact (P1, 2026-09-26).

## 7. Check and build

```bash
npm run autoblog:claude -- check
npm run build
```

`check` validates the plan (the generator's `assertPlan` and topic lock), the
body (`checkArticleBody`: word band, headings, banned words, rhythm), the link
policy offline, and writes an offline preview of the real MDX (stock image)
that it runs through `npm run blog:check --strict`. Fix every problem it lists
and re-run until it is clean. Then build: a build failure caused by the post is
yours to fix; one caused by a blocked host (fonts, remote images) is not —
note it in your final report and continue, CI builds the PR.

## 8. Second-pass review (a separate subagent)

```bash
npm run autoblog:claude -- review --round 1
```

This writes `.autoblog/review-1.prompt.md`: the engine's own `reviewBlogPost`
prompt (`reviewerRubric`, verified structural facts, the preview frontmatter
and body, recent titles) plus the JSON schema.

Spawn a **new** subagent (Agent tool, general-purpose). Give it only this:

> Read `.autoblog/review-1.prompt.md` in `<repo path>`. You are the editor it
> describes; you did not write this post. Grade it strictly and honestly. Write
> only the JSON object it asks for to `.autoblog/review-1.answer.json`. Do not
> edit any other file.

Do not pass it your drafts, reasoning or the candidates. Then:

```bash
npm run autoblog:claude -- review --round 1 --answer .autoblog/review-1.answer.json
```

The engine parses the answer and applies `computeGate()`: every gating
dimension ≥ 6.0, no blocker, overall ≥ 7.0; `humanVoice` is scored and
reported but advisory. Exit 0 = pass, 2 = fail.

**Fix loop (at most 2 rounds).** On a fail, revise `.autoblog/plan.json` and/or
`.autoblog/body.md` to address every blocker and major issue (and minor ones
that are cheap), re-run `check` until clean, then `review --round 2` with **a
new subagent** (same instructions, round 2 files). Round 3 is the last. After
round 3, hand off whatever the result.

The reviewer prompt ends with a **site editorial policy**: a job, customer or
call told as something the company did ("a Citrus Heights homeowner called us
last week") is a blocker unless it matches a documented job in
`content/our-work/`. The previous PR reviewer held three posts in a row for exactly this. Fix it
by reframing the story as the typical case it is ("a typical first-cold-morning
call: ..."), never by adding more invented detail.

The policy also makes safety and emergency guidance a blocker: evacuation or
911 instructions, what to do about smoke, sparks, gas or carbon monoxide,
heat-illness or other medical advice, and any hazard warning longer than one
plain sentence. Fix it by cutting the passage to one sentence that sends the
reader to the right professional, or removing it. Never fix it by adding more
safety detail: that is how one reviewer finding turns into the next.

## 9. Hand off and push

`handoff` refuses a plan or body that changed after the last review, and
finalize re-checks the same digest. If you touch either file after the
verdict, run `check` and a new `review` round first. `handoff` also refuses if
HEAD moved since `check`: finalize regenerates the post with that exact commit
of `main`, so do not pull or switch commits between `check` and `handoff`.

```bash
npm run autoblog:claude -- handoff
git status --short          # only data/blog-claude-inbox/ may be new
git checkout -b "blog/claude-${TODAY}"
git add data/blog-claude-inbox
git commit -m "autoblog: Claude post for ${TODAY}"
git push -u origin "blog/claude-${TODAY}"
```

If the push is refused because this session may only push its own branch,
push the same commit to the branch your session instructions name (a
`claude/...` branch): `git push -u origin HEAD:<that branch>`.
`blog-finalize.yml` accepts both and moves the post to `blog/claude-${TODAY}`.
Retry a network failure up to 4 times (2s, 4s, 8s, 16s).

## 10. Publish

Nobody merges by hand and GitHub's cron runs the merge job only every few
hours, so you publish:

```bash
npm run autoblog:claude -- publish      # waits up to 45 min (up to 90 when only the 1h merge delay is left), then dispatches merge-pending
```

It waits for today's PR to exist and for every open Claude post to clear its
gates (finalized, Claude review approved the head, CI green, Bugbot reviewed the
head, or the 1-hour merge delay has passed), then dispatches
`autoblog-merge-pending.yml`, which merges with the same gates, and waits for
the merge. It prints `TODAY: open|merged|closed|none` (`closed`: today's post was closed after its last revision; do not write another) and `PUBLISHED: #N ...` per
merged post.

| Exit | Meaning | Do |
| --- | --- | --- |
| 0 | Published (or nothing left to do) | Report. |
| 4 | `HELD:` lists posts Bugbot (or a label) now holds | Revise each one exactly as in step 0b, then run `publish` again. The 2-revision cap still applies: `revise --list` closes a post held after two revisions. |
| 5 | `BROKEN:` lists posts whose CI failed | Read the failing job's log (`GET /repos/{owner}/{repo}/actions/jobs/{id}/logs`). If the post causes it, `revise --pr N --force`, fix, and continue as in step 0b. Otherwise report it. |
| 6 | `BLOCKED:` lists posts only a human can move (`autoblog-hold` or a human-approved head) | Name each one and why at the top of the report. Do not revise them. A post held after two revisions is closed instead and listed on `CLOSED:`; name those too. |
| 3 | Still waiting after 45 min (Bugbot slow, CI queued) | Report it. The morning sweep publishes it. |

A Bugbot that never finishes never reviews: merge-pending merges those posts once its 1-hour delay has passed.
`publish` keeps waiting past 45 minutes (up to 90) when that delay is all that
is left, so such a post merges in the same run; only a post still waiting
after that goes to the morning sweep.

A merge is not a publication. After merge-pending merges a post it waits for
the production deploy and asks the live site for every post merged in the last
two days (`scripts/autoblog/check-live.sh`); the daily watchdog repeats that.
With a `VERCEL_DEPLOY_HOOK` secret it redeploys once on its own; a post still
missing turns the run red. If your report finds a merged post that answers
404, say so at the top: it needs a redeploy in Vercel.

`publish` assumes merge-pending's `AUTOBLOG_MERGE_DELAY` is the default 1h:
the session cannot read repository variables. A site that changes it sets
`AUTOBLOG_MERGE_DELAY_MINUTES` in the routine's environment to match (as with
`AUTOBLOG_HOLD_ON_CODEX_P1`). A mismatch is safe: `publish` re-reads a post
merge-pending did not merge and reports it as waiting, never as published.

## 10b. Weekly refresh (Mondays only)

Only when `TZ=America/Los_Angeles date +%u` prints `1`, after step 10. One
published post a week that ranks on page two of Google gets refreshed against
the queries it already ranks for. You write the refresh; no API key is used.

```bash
npm run autoblog:claude -- refresh-brief     # dispatches blog-refresh.yml, waits ≤20 min for its brief
```

- `REFRESH: none (...)` is a normal week (no Search Console signal, every
  candidate in its 120-day cooldown or already in an open PR). Say so in the
  report and stop here.
- `REFRESH: <slug>`: read `.autoblog/refresh/prompt.md` in full. It holds the
  post, its ranking queries, the rubric, this site's editorial policy and the
  JSON schema of the answer. Write **one JSON object** matching the schema to
  `.autoblog/refresh/answer.json`: every field the prompt requests, the full
  revised `markdown` body, and `changeNotes`. Keep the post's facts, voice and
  structure. Answer the ranking queries earlier and more directly. Never invent
  a service call (the editorial policy), and cite only sources the link policy
  allows.

```bash
npm run autoblog:claude -- refresh-check                 # applies it with finalize's code on origin/main; writes preview.mdx + preview.diff
npm run autoblog:claude -- refresh-review --round 1      # writes the reviewer prompt
```

`refresh-check` exits 1 when the engine rejects the answer (a missing field, a
malformed FAQ): fix `answer.json` and run it again. Exit 3 means the answer
changes nothing: stop, and report it.

Hand `.autoblog/refresh/review-1.prompt.md` to a **fresh subagent**, exactly as
in step 8 (it never saw your answer). Save its JSON to
`.autoblog/refresh/review-1.answer.json`, then:

```bash
npm run autoblog:claude -- refresh-review --round 1 --answer .autoblog/refresh/review-1.answer.json
```

Exit 2 is a failed review: fix `answer.json` from its blockers, run
`refresh-check` again, then review round 2 with a new subagent. At most 2 fix
rounds (round 3 is the last).

```bash
npm run autoblog:claude -- refresh-handoff               # pushes blog/refresh-<date>-<slug>
npm run autoblog:claude -- publish                       # waits for finalize + CI + Bugbot, then merges it
```

`refresh-handoff` pushes only a passing review. After the last round a failed
one prints `REFRESH-HANDOFF: skipped`: the live post is unchanged, and next
Monday picks again. Report it; that is not an error. If the push is refused
(this session may only push its own branch), report the git error: finalize
runs only on `blog/refresh-*`.

`publish` treats the refresh PR like a post. The only difference: a refresh is
never revised. `publish` closes a held refresh PR (Bugbot High/Medium) with
`autoblog-refresh-dropped` and lists it on `CLOSED:`. A refresh whose CI failed
is shown on its own line, not on `BROKEN:`. Report it.

## 11. Report

End with a short summary: title, slug, category, the GSC query it targets (if
any), review verdict and score, fix rounds used, branch pushed, and whether it
is **published** (the `PUBLISHED:` line) or what it still waits for. Add each
held post you revised (PR, findings fixed, review verdict) and each one
`revise --list` skipped. On Mondays add the refresh: the post, the fields
changed, the review verdict, and whether it merged (or `REFRESH: none` and
why). Stop there.

## Morning sweep

A second Routine wakes this session around 6:45 AM PT with "run the morning
sweep". It catches whatever the night left open, so nobody has to:

1. Step 0 (clean `main`), then step 0b: revise every PR `revise --list` names.
2. `npm run autoblog:claude -- publish --sweep --wait-minutes 45`, handling its
   exit code as in step 10.
3. If `publish` printed `TODAY: none` (the night run failed or never
   started), run steps 1–10 now. Do not rely on `git ls-remote`: merging
   deletes `blog/claude-${TODAY}`.
   On a Monday whose night run did not finish step 10b (no `REFRESH:` line
   tonight), run 10b now. Skip it if tonight's run already printed
   `REFRESH: none` or `HANDOFF:`. A second brief would pick a second post.
4. Report as in step 11, and say what the night run had left behind.

## When something goes wrong

| Situation | Do |
| --- | --- |
| No brief on `autoblog-brief` | Build a local one (step 1). Say so in the report. |
| Brief is for another date | `init` warns. Continue; post lists are refreshed from git. |
| `check` keeps failing | Fix what it names. A slug clash means a new slug (or a new topic if the post exists). |
| Build fails because of the post | Fix it. Never hand off a post you know breaks the build. |
| Review fails 3 times | Hand off anyway. Finalize labels `autoblog-review-failed`. |
| `revise --list` cannot reach GitHub | It prints an empty `REVISE:` line. Skip revisions, write today's post, say so in the report. |
| `publish` cannot dispatch merge-pending | Report the error. Merge-pending's daily fallback run and the morning sweep publish it. |
| Push refused twice after retries | Report the exact git error. The post is lost only if you skip this: paste `plan.json` and `body.md` into the report. |
