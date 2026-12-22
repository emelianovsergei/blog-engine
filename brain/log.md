---
type: "log"
title: "Developer Wiki Change Log"
description: "Track of major modifications and releases."
tags: ["log", "changelog"]
timestamp: "2026-12-22"
sources: []
---
# Developer Wiki Change Log

## [2026-12-22] Switch GitHub PR review from Codex to Cursor Bugbot

- `scripts/watch-merge.sh` now defaults to `cursor[bot]` / check run `Cursor Bugbot` (`success` clean, `neutral`/`failure` findings). Override with `WATCH_MERGE_BOT_ID`, `WATCH_MERGE_BOT_LOGIN`, `WATCH_MERGE_CHECK_NAME`.
- Autoblog merge, heal, watchdog, finalize, and the Claude publish gate read Bugbot High/Medium findings and the commit-bound check. Legacy Codex badges still parse. Filenames `autoblog-codex-heal.yml`, `codex-comments-to-review.sh`, and `[[concepts/codex-heal]]` stay so consumer copies and wiki links keep working.
- Manual re-review is `bugbot run` (posted with `AUTOBLOG_PAT`; Bugbot ignores the command from a bot/App).


## [2026-10-05] No emergency, safety or health topics
- Pulse's 2026-10-05 post ("24-hour AC repair" in a heat wave) was closed after two revisions. Each fix to its safety advice (evacuating before the breaker, 911 for heat illness, a fan cutoff by temperature, then by heat index) drew a new Codex P1.
- The blog shares friendly, everyday homeowner information; it is not a safety guide. `rank` now drops candidates whose topic or query names an emergency, hazard or health risk, `check` rejects such a plan, and the reviewer's editorial policy makes safety or medical guidance a blocker. A held post's safety finding is fixed by cutting the advice to one sentence that points to a professional.

## [2026-10-04] Publish waits out the merge delay; new posts are checked on the live site
- Codex ran out of quota and both posts waited 4.5 hours for the morning sweep: `publish` gave up after 45 minutes, before merge-pending's 1-hour delay ended. It now waits up to 90 minutes when that delay is all that is left.
- pulse-website#431 merged but answered 404 after Vercel's production deploy failed. `scripts/autoblog/check-live.sh` asks the live site for each new post; merge-pending runs it after it merges and the watchdog runs it daily. A `VERCEL_DEPLOY_HOOK` secret lets it redeploy once. See [[concepts/claude-writer]].

## [2026-10-03] Codex's clean-review comment counts as a review
- Codex answered a clean re-review with a comment naming the commit instead of a 👍, and neither `publish` nor merge-pending recognized it, so pulse-website#426 waited for the morning sweep. `examples/autoblog-merge-pending.yml` and `revise.ts codexOnHead` now count that comment when it names the head. See [[concepts/claude-writer]].

## [2026-10-03] Autoblog re-runs a cancelled required check before merging
- A revision can start two runs of one check on the same head, and concurrency cancels one. GitHub kept reading the required check from the cancelled run, so promax-website#339 sat blocked with every check green. `examples/autoblog-merge-pending.yml` and `claude.ts publish` now re-run the repo's cancelled pull_request runs on the head once nothing is running. See [[concepts/claude-writer]].

## [2026-09-30] Autoblog post PRs carry only their own wiki page
- `examples/blog-finalize.yml` restores every existing `brain/` page after the ingest, so a post PR adds only its own page and two open post PRs cannot conflict. Same as pulse-website and promax-website#337. See [[concepts/claude-writer]].

## [2026-09-30] Autoblog approves its own held workflow runs
- `examples/autoblog-merge-pending.yml` and `claude.ts publish` approve pull_request runs that github-actions[bot] started on the head being merged and that are waiting for approval. A held run of a required check blocked promax-website#335 for five hours. See [[concepts/claude-writer]].

## [2026-09-29] Weekly refresh written by the Claude session
- `examples/blog-refresh.yml` no longer calls a model. It has two stages: a brief that writes the engine's refresh prompt, and a finalize that applies the session's answer and opens a Claude-reviewed PR.
- `examples/scripts/autoblog/claude.ts` adds `refresh-brief`, `refresh-check`, `refresh-review` and `refresh-handoff`. `publish` merges refresh PRs, and closes a held one with `autoblog-refresh-dropped`.
- New `examples/scripts/refresh-blog-post.ts` and `test-refresh-fixtures.ts`. The runbook gains step 10b. See [[concepts/claude-writer]].

## [2026-09-25] Claude writer: examples for the scheduled-session pipeline

The consumer sites move writing to a scheduled Claude session. `examples/` gains `blog-brief.yml`, `blog-finalize.yml`, `AUTOBLOG_CLAUDE.md` and `scripts/autoblog/` (brief builder and session CLI, with Pulse's `site.ts` as the worked example). `autoblog-review.yml` gains a `claude-reviewed` job, so `autoblog-claude-reviewed` PRs skip the Grok review and auto-fix. Codex heal skips them too. CI heal and the watchdog count `blog/claude-*`. `generate-blog-post.yml` is `workflow_dispatch` only. The watchdog defaults to 7 posts per 7 days. Refresh and backfill text now names the `AUTOBLOG_MERGE_DELAY` window instead of a 24-hour one. In `autoblog-ci-heal.yml` the stale-run check was gated on its own output, so it never ran and the link repair after it never ran either; that is fixed. No package release: no `src/` change. Consumers: [pulse-website#401](https://github.com/emelianovsergei/pulse-website/pull/401), [promax-website#320](https://github.com/emelianovsergei/promax-website/pull/320). [[concepts/claude-writer]].

## [2026-09-24] Grok timeout fails over to Opus 5.5

A Grok chat abort surfaces as `TypeError: fetch failed` with a timeout cause. That error is not retried. Undici header, body, and connect timeouts count: `HeadersTimeoutError` (`UND_ERR_HEADERS_TIMEOUT`), `BodyTimeoutError`, and `ConnectTimeoutError`. Node's header deadline is 300s, ahead of the 360s abort. The Grok-failure model is `claude-opus-5-5`. A plain `fetch failed` with no timeout cause still retries. Release 0.18.2. Site pins merged 2026-09-24: [pulse-website#396](https://github.com/emelianovsergei/pulse-website/pull/396) (`v0.17.4`), [promax-website#316](https://github.com/emelianovsergei/promax-website/pull/316) (`v0.15.4`). Both generate jobs allow 45 minutes.

## [2026-09-23] grok-4.7 uses reasoning effort high

Text calls for model `grok-4.7` send `reasoning_effort: high`. Every other model stays at low. A high-effort chat call waits up to 360s before the client gives up. A 180s abort would fall through to Claude and drop the Grok draft. Releases: 0.18.1 on main, 0.17.2 on the Pulse pin line, 0.15.2 on the Promax pin line. Site pins merged 2026-09-23: [pulse-website#392](https://github.com/emelianovsergei/pulse-website/pull/392), [promax-website#312](https://github.com/emelianovsergei/promax-website/pull/312).

## [2026-09-22] Merge-pending ignores a superseded CANCELLED check

Promax #308 stayed open because the rollup held a CANCELLED `review`
beside a SUCCESS `review` three seconds later, both from Autoblog AI
Review. The gate counted the cancelled run as CI not green. The match key is check type + workflow name + check name, and the
passing run must have started later than the cancellation. A success
from a different workflow does not hide a cancelled run. A newer
cancellation still fails. A FAILURE of the same key still fails.
[[concepts/delivery-guarantee]].

## [2026-09-22] Codex-heal Skip step keeps the PR echo in a block scalar

A one-line `run:` value treats `#` as a YAML comment. `echo "PR #$PR ..."`
became `echo "PR` and failed the noop/wait path on Pulse and Promax.
[[concepts/delivery-guarantee]].

## [2026-09-21] Text defaults move to grok-4.7

Review, rewrite, refresh, keywords, topic candidates, and wiki ingest
default to `grok-4.7`. The adapter still sends `reasoning_effort: low`.
Image generation stays `grok-imagine-image-2.0`. Package version 0.18.0.

## [2026-09-21] FAQ answers, heal GH_REPO, watchdog day floor

Codex heal could not change a FAQ answer: `mergeFrontmatter` dropped `faqs`,
the second run returned no diff, and the PR was labelled `autoblog-codex-p1`.
A review that mentions an FAQ now copies answers when the question strings
stay the same. CI-heal sets job-level `GH_REPO` so a non-link failure can
comment without a checkout. Watchdog cutoffs floor to `00:00:00Z` so a late
18:00Z cron does not drop the first day's merge. [[concepts/delivery-guarantee]].

## [2026-09-21] Codex P0/P1 heal

AI-approved autoblog PRs with unresolved Codex P1 sat unmerged while
merge-pending stayed green and generate skipped the next slot (Pulse #381,
Promax #299). `autoblog-codex-heal.yml` rewrites P0/P1 only, waits for a
Codex re-review of the new head, then resolves the old threads.
Merge-pending now always holds P0. Watchdog surfaces a P1 hold after
merge-delay+3h, not 21 days. [[concepts/codex-heal]] ·
[[concepts/delivery-guarantee]] · [[concepts/unreachable-success-path]].

## [2026-09-17] hour gate: first tick at or after HOUR_PT

GitHub hourly ticks are often tens of minutes late. Exact
`PACIFIC_HOUR == AUTOBLOG_HOUR_PT` skipped Pulse’s 2026-09-17 slot
(tick at 2:06 AM PT, green skip). Due-check is now first tick at or after
that hour on a due calendar day; closed same-day drafts consume the slot;
a late tick that wraps past midnight catch-up generates. Copied to both
consumers. #39. [[concepts/delivery-guarantee]] ·
[[concepts/unreachable-success-path]].

## [2026-09-16] cadence knob (hourly tick + repo vars)

- Generate, merge, and watchdog crons are now ticks. Pace is `AUTOBLOG_INTERVAL`
  (default `1d`), merge wait is `AUTOBLOG_MERGE_DELAY` (default `1h`), and
  unresolved Codex P1 comments hold merge when `AUTOBLOG_HOLD_ON_CODEX_P1` is
  true. Watchdog windows are derived from the interval.
- [[concepts/delivery-guarantee]] table and watchdog section updated.

## [2026-09-07] examples/ resync for the twice-weekly cadence + refresh/backfill

- `examples/` now mirrors the pulse-website Phase D+E workflow set: Wed+Sat
  generation with `RUN_KEY` collision-proof keys and pending-PR download,
  review/rewrite passing `--required-headings`/`--faq-policy` to the rubric-aware
  guards, watchdog Mon+Thu with the weekly post count, plus three new templates:
  `autoblog-ci-heal.yml`, `blog-refresh.yml`, `autoblog-backfill.yml`.
- [[concepts/delivery-guarantee]] table and watchdog section updated.

## [2026-09-06] ingest | 10 module page(s) updated

- [[modules/candidates|Topic Candidate Generator]] — Generates a list of candidate weekly blog topics matching seasonal and weather conditions.
- [[modules/gsc|Gsc]] — Google Search Console — the only first-party demand signal available.
- [[modules/index|Index]] — Public API of the blog topic-selection engine.
- [[modules/orchestrator|Topic Selection Orchestrator]] — Orchestrates the selection of weekly blog topics using seasonal, weather, and keyword demand signals.
- [[modules/refresh|Refresh]] — Refresh an existing post against the Search Console queries it already ranks for.
- [[modules/rewrite|Blog Post Rewriter]] — Rewrites blog posts using LLMs to fix issues highlighted in the review rubric.
- [[modules/rubric|Rubric]] — The single source of truth for what a good post is.
- [[modules/types|Type Definitions]] — Centralized TypeScript interfaces and type definitions used throughout the engine.
- [[modules/cli-refresh|Cli Refresh]] — blog-engine-refresh — refresh a published post against the Search Console queries it ranks for, or backfill its GEO frontmatter fields.
- [[modules/cli-rewrite|Cli Rewrite]] — blog-engine-rewrite — apply a previous review's feedback to revise a post.

## [2026-08-19] Grok migration + six-phase quality rework

Moved the whole pipeline to Grok, then fixed the quality machinery underneath
it. Engine v0.11.0 -> v0.16.0, tests 204 -> 256, every phase verified on live
production runs rather than in tests alone.

- **Grok everywhere.** Text on `grok-4.6` (topic selection, planning, keyword
  research, writing, review, rewrite); images on `grok-imagine-image-2.0` via
  `generateGrokImage()`. Embeddings stay on Gemini — xAI has none. Fallback
  chain grok -> claude -> gemini is unchanged. `reasoning_effort` is gated by a
  behavioural probe rather than a hardcoded model list, because the xAI models
  API exposes no capability flags: send it, and on a 4xx naming the parameter,
  strip, memoise and retry. Confirmed live that `grok-4.20-0309-non-reasoning`
  rejects it while grok-4.6 accepts it.
- **Image generation had been silently broken.** `imagen-4.0-ultra-generate-001`
  was retired upstream and returned 404 on every run, so every recent post
  quietly used Pexels stock art. Now live AI images again.
- **Rewrite-path parity.** The auto-fix rewrite had no link policy and no audit,
  and reintroduced a denylisted URL that generation had stripped — leaving the
  post permanently red. See [[concepts/ci-heal]].
- **One rubric.** Writer, planner, reviewer and the deterministic checker now
  render from a single rule array. See [[concepts/shared-rubric]].
- **`humanVoice` dimension**, shipped advisory: scored and reported, excluded
  from the gate until there are enough real scores to calibrate. `overall` is an
  unweighted mean, so enforcing a cold dimension would move the bar for every
  post at once. Clear `DEFAULT_GATE.advisoryDimensions` to enforce. Scoring
  8.0-8.5 on every post so far.
- **Real demand signal.** See [[concepts/demand-signal]] — the previous one was
  unavailable in half of all runs and ~27% junk.
- **Search Console wired in.** [[modules/gsc]]. Note for future confusion: GSC
  was already set up in the *lead-scout* repo (SA granted 2026-07-16); it had
  simply never been connected to this pipeline. The service account with actual
  property access on both sites is `visibility-fetcher@pulse-hvac-automation`,
  NOT the similarly-named `google-search-console-mcp`, which has none.

**Deferred to next week:** feed `findOpportunities()` into candidate
*generation*. Topics are still invented blind and demand only re-sorts them, so
a near-miss like `ac installation citrus heights` (2,630 impressions at position
9.4) cannot surface unless the model happens to propose it. Held back so the
first fully autonomous cron run tests the shipped state on its own.

## [2026-08-19] ingest | 2 module page(s) updated

- [[modules/gsc|Gsc]] — Google Search Console — the only first-party demand signal available.
- [[modules/index|Index]] — Public API of the blog topic-selection engine.

## [2026-08-19] ingest | 5 module page(s) updated

- [[modules/demand|Search Demand Scorer]] — Scores candidate blog topics against real search suggest frequency signals.
- [[modules/index|Index]] — Public API of the blog topic-selection engine.
- [[modules/keywords|Keyword Researcher]] — Extracts and clusters search query suggestions into structured keyword profiles.
- [[modules/rank|Topic Ranker]] — Ranks candidate topics by combining category mix, weather anomaly, and demand scores.
- [[modules/suggest|Google Autocomplete Client]] — Retrieves autocomplete suggestions from Google's search suggest API.

## [2026-08-19] ingest | 4 module page(s) updated

- [[modules/index|Index]] — Public API of the blog topic-selection engine.
- [[modules/review|Blog Post Reviewer]] — Evaluates blog post drafts against SEO, keyword target, and quality rubric criteria.
- [[modules/rubric|Rubric]] — The single source of truth for what a good post is.
- [[modules/cli-rewrite|Cli Rewrite]] — blog-engine-rewrite — apply a previous review's feedback to revise a post.

## [2026-08-19] ingest | 4 module page(s) updated

- [[modules/index|Index]] — Public API of the blog topic-selection engine.
- [[modules/review|Blog Post Reviewer]] — Evaluates blog post drafts against SEO, keyword target, and quality rubric criteria.
- [[modules/rubric|Rubric]] — The single source of truth for what a good post is.
- [[modules/cli-review|Cli Review]] — blog-engine-review — AI quality review for a draft blog post.

## [2026-08-19] ingest | 9 module page(s) updated

- [[modules/candidates|Topic Candidate Generator]] — Generates a list of candidate weekly blog topics matching seasonal and weather conditions.
- [[modules/index|Index]] — Public API of the blog topic-selection engine.
- [[modules/link-audit|Link Audit]] — Outbound-link auditing and repair, shared by every path that writes a post.
- [[modules/links|Links]] — Outbound-link policy and liveness checking for generated blog content.
- [[modules/review|Blog Post Reviewer]] — Evaluates blog post drafts against SEO, keyword target, and quality rubric criteria.
- [[modules/rewrite|Blog Post Rewriter]] — Rewrites blog posts using LLMs to fix issues highlighted in the review rubric.
- [[modules/xai|Xai]] — xAI Grok adapter that satisfies the structural `GeminiLike` interface, so it drops into every existing call site (candidates, review, rewrite) and the consumer 
- [[modules/cli-repair|Cli Repair]] — blog-engine-repair — deterministically strip dead/denylisted links from a post.
- [[modules/cli-rewrite|Cli Rewrite]] — blog-engine-rewrite — apply a previous review's feedback to revise a post.

## [2026-08-18] ingest | 2 module page(s) updated

- [[modules/client|Unified Model Client]] — Abstract client interface managing fallback routing, retries, and multi-model configuration.
- [[modules/xai|Xai]] — xAI Grok adapter that satisfies the structural `GeminiLike` interface, so it drops into every existing call site (candidates, review, rewrite) and the consumer 

## [2026-08-18] ingest | 6 module page(s) updated

- [[modules/candidates|Topic Candidate Generator]] — Generates a list of candidate weekly blog topics matching seasonal and weather conditions.
- [[modules/client|Unified Model Client]] — Abstract client interface managing fallback routing, retries, and multi-model configuration.
- [[modules/review|Blog Post Reviewer]] — Evaluates blog post drafts against SEO, keyword target, and quality rubric criteria.
- [[modules/rewrite|Blog Post Rewriter]] — Rewrites blog posts using LLMs to fix issues highlighted in the review rubric.
- [[modules/types|Type Definitions]] — Centralized TypeScript interfaces and type definitions used throughout the engine.
- [[modules/xai|Xai]] — xAI Grok adapter that satisfies the structural `GeminiLike` interface, so it drops into every existing call site (candidates, review, rewrite) and the consumer 

## [2026-08-18] ingest | 10 module page(s) updated

- [[modules/candidates|Topic Candidate Generator]] — Generates a list of candidate weekly blog topics matching seasonal and weather conditions.
- [[modules/client|Unified Model Client]] — Abstract client interface managing fallback routing, retries, and multi-model configuration.
- [[modules/index|Index]] — Public API of the blog topic-selection engine.
- [[modules/keywords|Keyword Researcher]] — Extracts and clusters search query suggestions into structured keyword profiles.
- [[modules/review|Blog Post Reviewer]] — Evaluates blog post drafts against SEO, keyword target, and quality rubric criteria.
- [[modules/rewrite|Blog Post Rewriter]] — Rewrites blog posts using LLMs to fix issues highlighted in the review rubric.
- [[modules/xai|Xai]] — xAI Grok adapter that satisfies the structural `GeminiLike` interface, so it drops into every existing call site (candidates, review, rewrite) and the consumer 
- [[modules/cli-review|Cli Review]] — blog-engine-review — AI quality review for a draft blog post.
- [[modules/cli-rewrite|Cli Rewrite]] — blog-engine-rewrite — apply a previous review's feedback to revise a post.
- [[modules/cli-shared|Cli Shared]] — Shared CLI helpers — argv parsing, config composition, Gemini client construction.

## [2026-08-02] Delivery guarantee: examples/ resync, watchdog, watch-merge (#20, #21, #22)

- No `src/` changes today — all three PRs are workflow/tooling. `wiki:ingest` is
  hash-gated on `src/*.ts`, so it correctly reported "no pages updated"; the
  wiki gap was at the concept level, documented here by hand. (That gap is
  itself an instance of [[concepts/unreachable-success-path]]: the guard passed
  because it cannot see this class of change.)
- **#20** — resynced `examples/` with the copies running in pulse/promax (the
  templates had drifted ~3 weeks and shipped a merge gate missing the CI gate,
  head-SHA pin, label re-read, link-repair skip and `actions: read`), and added
  the two missing workflows: `autoblog-watchdog.yml` and
  `generate-blog-post.yml`. Rewrite moved to Sonnet 5. New concept page:
  [[concepts/delivery-guarantee]].
- **#21** — `/autoblog rewrite` posted a "revision landed" comment gated on
  `hashFiles('change-notes.md')` alone, so a byte-identical model response
  produced a green run and a sticky comment describing revisions that were
  never committed. Now gated on the commit; the no-op path reuses the same
  sticky header so it replaces a stale success comment.
- **#22** — added `scripts/watch-merge.sh` (dev tool, not published). Codex
  posts a review body only when it *has* findings, so the obvious
  "review-body SHA == head" approval predicate is unsatisfiable exactly when
  the PR is fine. It reads `commit_id` off the review object instead of the
  prose, and binds a bare 👍 to a head by *witnessing* the head each poll rather
  than inferring activation from committer dates or check-run starts (both
  rejected as leaky). Bare-reaction merges are off by default — a clean, green
  PR with only a 👍 exits 8 rather than merging. Fails closed on any unreadable
  state and re-reads the PR after merging.
- New concept pages: [[concepts/delivery-guarantee]],
  [[concepts/unreachable-success-path]].

## [2026-07-27] ingest | 1 module page(s) updated

- [[modules/link-repair|Link Repair]] — The edits a link sweep makes to published MDX once `links.ts` has decided a URL is dead.

## [2026-07-27] ingest | 2 module page(s) updated

- [[modules/index|Index]] — Public API of the blog topic-selection engine.
- [[modules/link-repair|Link Repair]] — The edits a link sweep makes to published MDX once `links.ts` has decided a URL is dead.

## [2026-07-27] ingest | 1 module page(s) updated

- [[modules/links|Links]] — Outbound-link policy and liveness checking for generated blog content.

## [2026-07-27] ingest | 1 module page(s) updated

- [[modules/links|Links]] — Outbound-link policy and liveness checking for generated blog content.

## [2026-07-27] ingest | 1 module page(s) updated

- [[modules/links|Links]] — Outbound-link policy and liveness checking for generated blog content.

## [2026-07-27] ingest | 23 module page(s) updated

- [[modules/anthropic|Anthropic Provider Adapter]] — Connects the blog-engine to Anthropic Claude models for review and rewriting tasks.
- [[modules/candidates|Topic Candidate Generator]] — Generates a list of candidate weekly blog topics matching seasonal and weather conditions.
- [[modules/categories|Category Classifier]] — Classifies blog posts into categories and analyzes category distribution history.
- [[modules/client|Unified Model Client]] — Abstract client interface managing fallback routing, retries, and multi-model configuration.
- [[modules/config|Configuration Store]] — Contains category definitions, location defaults, and taxonomy profiles.
- [[modules/dedup|Semantic Deduplicator]] — Uses vector embeddings to filter out candidate topics that overlap with existing posts.
- [[modules/demand|Search Demand Scorer]] — Scores candidate blog topics against real search suggest frequency signals.
- [[modules/index|Index]] — Public API of the blog topic-selection engine.
- [[modules/keywords|Keyword Researcher]] — Extracts and clusters search query suggestions into structured keyword profiles.
- [[modules/links|Links]] — Outbound-link policy and liveness checking for generated blog content.
- [[modules/orchestrator|Topic Selection Orchestrator]] — Orchestrates the selection of weekly blog topics using seasonal, weather, and keyword demand signals.
- [[modules/planning|Topic Alignment Guard]] — Ensures post topics align to planned keywords, target areas, and accuracy guidelines.
- [[modules/rank|Topic Ranker]] — Ranks candidate topics by combining category mix, weather anomaly, and demand scores.
- [[modules/review|Blog Post Reviewer]] — Evaluates blog post drafts against SEO, keyword target, and quality rubric criteria.
- [[modules/rewrite|Blog Post Rewriter]] — Rewrites blog posts using LLMs to fix issues highlighted in the review rubric.
- [[modules/season|Season Context Mapper]] — Maps calendar dates and time zones to seasons and microclimate profiles.
- [[modules/suggest|Google Autocomplete Client]] — Retrieves autocomplete suggestions from Google's search suggest API.
- [[modules/types|Type Definitions]] — Centralized TypeScript interfaces and type definitions used throughout the engine.
- [[modules/weather|Weather Client]] — Fetches regional weather data and detects anomalies like heat waves or cold snaps.
- [[modules/cli-frontmatter|Cli Frontmatter]] — YAML frontmatter reader/writer for the CLI tools, backed by the `yaml` package.
- [[modules/cli-review|Cli Review]] — blog-engine-review — AI quality review for a draft blog post.
- [[modules/cli-rewrite|Cli Rewrite]] — blog-engine-rewrite — apply a previous review's feedback to revise a post.
- [[modules/cli-shared|Cli Shared]] — Shared CLI helpers — argv parsing, config composition, Gemini client construction.

## [2026-07-05] Real YAML frontmatter parser (v0.7.1)
- E2E testing of the auto-fix loop exposed the true root cause of the #227
  false blocker: `src/cli/frontmatter.ts`'s hand-rolled "minimal YAML" parser
  mangled nested `faqs`/`citations` arrays into single strings — the reviewer
  was fed corrupted frontmatter (it never miscounted), and the rewriter
  serialized `[object Object]` entries that crashed the consumer prerender
  (caught by the auto-fix build gate, exactly as designed).
- Replaced with the `yaml` package (new runtime dependency); nested
  structures now round-trip losslessly. Empty `tags:` still normalizes to [].

## [2026-07-05] Auto-fix loop on review failure (v0.7.0)
- `examples/autoblog-review.yml`: on a genuine gate fail (exit 2), automatically
  rewrite the post with Claude Sonnet (`blog-engine-rewrite`), build-validate,
  commit with an `[autoblog-autofix]` marker, and push with `AUTOBLOG_PAT` so
  review re-fires — capped at `AUTOBLOG_MAX_AUTOFIX` attempts (default 2),
  then human handoff. New concept page: [[concepts/autofix-loop]].
- `src/review.ts`: `buildVerifiedFacts()` injects deterministic faqs/citations/
  length facts into the review prompt to prevent false structural blockers.
- Default models bumped `claude-sonnet-4-6` → `claude-sonnet-5` (review,
  rewrite, keywords).

## [2026-07-01] Wiki Implementation
- Initialized Karpathy-style Obsidian wiki structure inside the repository.
- Created `scripts/wiki-ingest.ts` to parse exports and JSDocs.
- Set up `scripts/wiki-lint.ts` for graph integrity checks.
