/**
 * Pure parts of `autoblog:claude revise` (scripts/autoblog/claude.ts), kept
 * here so scripts/autoblog/test-revise.ts can exercise every held-post rule
 * without GitHub.
 */

export const REVISION_MARKER = "<!-- autoblog-revision -->";
export const MAX_REVISIONS = 2;
/** Bare login of the PR reviewer. GraphQL reports `cursor`; REST reports `cursor[bot]`. */
export const BUGBOT = "cursor";
/** @deprecated Use BUGBOT. Kept so older consumer copies still compile. */
export const CODEX = BUGBOT;
export const BUGBOT_CHECK = "Cursor Bugbot";

export interface Finding {
  kind: "bugbot" | "codex" | "review" | "rule" | "gate" | "link";
  severity: string;
  text: string;
  /** What holds the PR. `revise --resolve` closes only these Bugbot threads; an optional Low stays open. */
  blocking?: boolean;
  commentId?: number;
  path?: string;
  line?: number;
}

export interface HeldPr {
  number: number;
  branch: string;
  /** The PR head when it was listed: `revise --resolve` waits for finalize to replace it. */
  headSha: string;
  title: string;
  reasons: string[];
  revisions: number;
  findings: Finding[];
  blocked?: string;
  /** Revised MAX_REVISIONS times and still held: the routine closes it (`revise --list`). */
  capped?: boolean;
}

/**
 * Hold taxonomy shared with merge-pending: High/P0 always hold, Medium/P1 hold
 * when current, Low/P2 never hold. Bugbot comments carry `**High Severity**`
 * (etc.); leftover Codex badges still parse so an in-flight thread is not lost.
 */
export function reviewSeverity(body: string): string | undefined {
  if (/\*\*High Severity\*\*|^High Severity$/im.test(body) || /badge\/P0-|P0 Badge/i.test(body)) return "P0";
  if (/\*\*Medium Severity\*\*|^Medium Severity$/im.test(body) || /badge\/P1-|P1 Badge/i.test(body)) return "P1";
  if (/\*\*Low Severity\*\*|^Low Severity$/im.test(body) || /badge\/P2-|P2 Badge/i.test(body)) return "P2";
  const m = body.match(/badge\/(P[0-3])-|(P[0-3]) Badge/i);
  return m ? (m[1] ?? m[2]).toUpperCase() : undefined;
}

/** @deprecated Use reviewSeverity. */
export const codexSeverity = reviewSeverity;

export function reviewTitle(body: string): string {
  return body
    .replace(/<sub>|<\/sub>|<\/?sup>|!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/Useful\? React with[\s\S]*$/, "")
    .replace(/Reviewed by Cursor Bugbot[\s\S]*$/i, "")
    .replace(/^\s*\**\s*(?:High|Medium|Low) Severity\s*\**\s*$/gim, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** @deprecated Use reviewTitle. */
export const codexTitle = reviewTitle;

function isReviewerLogin(login: string): boolean {
  return login.replace(/\[bot\]$/, "") === BUGBOT || login.replace(/\[bot\]$/, "") === "chatgpt-codex-connector";
}

function holdReason(severity: string): string {
  if (severity === "P0") return "Bugbot High";
  if (severity === "P1") return "Bugbot Medium";
  return "Bugbot Low";
}

export interface CcrThread {
  resolved: boolean;
  outdated: boolean;
  path?: string;
  line?: number | null;
  comment_ids: number[];
}

export interface OpenPr {
  number: number;
  title: string;
  head: { ref: string; sha: string };
  labels: Array<{ name: string }>;
}

export interface ReviewComment {
  id: number;
  body: string;
  user: { login: string } | null;
}

/**
 * Revisions recorded on a PR: distinct revision numbers among the marked
 * comments, so a retried `revise --resolve` (or a timeout note followed by the
 * landed revision) never spends the allowance twice.
 */
export type MarkerComment = { body: string; author_association?: string; user?: { login?: string } | null };

/** A revision marker the routine itself posted (see revisionCount). */
export function isRoutineMarker(c: MarkerComment, markerAuthor?: string): boolean {
  if (!c.body.includes(REVISION_MARKER)) return false;
  return markerAuthor ? c.user?.login === markerAuthor : c.author_association === "OWNER";
}

/**
 * Revisions already made, from the routine's marker comments. The count closes
 * a post at the cap, so only the routine's own markers count: those posted by
 * `markerAuthor` (the login the routine posts as). Without it, only the repo
 * owner's; MEMBER and COLLABORATOR do not prove write access.
 */
export function revisionCount(issueComments: MarkerComment[], markerAuthor?: string): number {
  const seen = new Set<string>();
  for (const c of issueComments) {
    if (!isRoutineMarker(c, markerAuthor)) continue;
    seen.add(c.body.match(/revision (\d+) of/i)?.[1] ?? c.body);
  }
  return seen.size;
}

export function isClaudePostPr(pr: OpenPr): boolean {
  return /^blog\/claude-/.test(pr.head.ref) && pr.labels.some((l) => l.name === "autoblog-claude-reviewed");
}

/**
 * The Monday refresh of a published post, written and reviewed in the session
 * (blog-refresh.yml). `publish` merges it through the same gates as a new
 * post; it is never revised (the post is live either way), so a held one is
 * closed and the next Monday picks again.
 */
export function isClaudeRefreshPr(pr: OpenPr): boolean {
  return /^blog\/refresh-/.test(pr.head.ref) && pr.labels.some((l) => l.name === "autoblog-claude-reviewed");
}

/**
 * Whether an open Claude post PR is held, why, and what to fix. Mirrors
 * autoblog-merge-pending: an unresolved Bugbot High holds even when outdated, an
 * unresolved Medium when current; `autoblog-review-failed` and
 * `autoblog-link-repair-needed` hold too. Current Low findings ride along.
 */
export function classifyPr(
  pr: OpenPr,
  threads: CcrThread[],
  reviewComments: ReviewComment[],
  issueComments: MarkerComment[],
  // merge-pending's AUTOBLOG_HOLD_ON_CODEX_P1: when a site lets a current P1
  // ship, reviving that post would only reset a merge-ready PR.
  holdOnP1 = true,
  /** The login the routine posts revision markers as (see revisionCount). */
  markerAuthor?: string,
): HeldPr | undefined {
  if (!isClaudePostPr(pr) && !isClaudeRefreshPr(pr)) return undefined;
  const labels = pr.labels.map((l) => l.name);
  const byId = new Map(reviewComments.map((c) => [c.id, { body: c.body, login: (c.user?.login ?? "").replace(/\[bot\]$/, "") }]));
  const findings: Finding[] = [];
  const reasons: string[] = [];
  for (const t of threads) {
    const first = byId.get(t.comment_ids[0]);
    if (t.resolved || !first || !isReviewerLogin(first.login)) continue;
    const severity = reviewSeverity(first.body);
    if (!severity) continue;
    const blocking = severity === "P0" || (severity === "P1" && !t.outdated && holdOnP1);
    if (blocking) reasons.push(holdReason(severity));
    if (blocking || !t.outdated) {
      findings.push({
        kind: "bugbot", severity, text: reviewTitle(first.body), blocking,
        commentId: t.comment_ids[0], path: t.path, line: t.line ?? undefined,
      });
    }
  }
  if (labels.includes("autoblog-review-failed")) reasons.push("session review failed");
  if (labels.includes("autoblog-link-repair-needed")) reasons.push("dead link");
  if (reasons.length === 0) return undefined;
  const revisions = revisionCount(issueComments, markerAuthor);
  let blocked: string | undefined;
  if (labels.includes("autoblog-hold")) blocked = "autoblog-hold (a human paused it)";
  else if (labels.includes("autoblog-human-approved") || labels.includes("autoblog-review-failed-overridden")) {
    blocked = "a human approved a head of it";
  } else if (revisions >= MAX_REVISIONS) blocked = `already revised ${revisions} times`;
  return {
    number: pr.number, branch: pr.head.ref, headSha: pr.head.sha, title: pr.title,
    reasons: [...new Set(reasons)], revisions, findings, blocked,
    capped: blocked !== undefined && revisions >= MAX_REVISIONS && !labels.includes("autoblog-hold") &&
      !labels.includes("autoblog-human-approved") && !labels.includes("autoblog-review-failed-overridden"),
  };
}

/**
 * The plan to revise from: the run report's plan with every field the post
 * carries taken from the finalized frontmatter instead. An edit made on the PR
 * after finalize (a human fix, an earlier revision) lives only there.
 */
export function revisionPlan(reportPlan: Record<string, unknown>, frontmatter: Record<string, unknown>): Record<string, unknown> {
  const plan = { ...reportPlan };
  for (const key of Object.keys(reportPlan)) {
    const value = frontmatter[key];
    if (value === undefined || value === null) continue;
    if (Array.isArray(value) !== Array.isArray(reportPlan[key]) || typeof value !== typeof reportPlan[key]) continue;
    plan[key] = value;
  }
  return plan;
}

/**
 * The finalized body minus the links the generator's auto-link pass inserted
 * (recorded in the run report), so regenerating does not link it twice: an
 * inline `[anchor](href)` goes back to its anchor text, and a fallback entry
 * leaves the "Related Resources" block, which goes when it is empty.
 */
export function withoutAutoLinks(body: string, autoLinks: unknown): string {
  if (!autoLinks || typeof autoLinks !== "object") return body;
  let out = body;
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const link of Object.values(autoLinks as Record<string, { href?: string; anchor?: string; title?: string; strategy?: string } | null>)) {
    if (!link?.href) continue;
    if (link.strategy === "fallback") {
      out = out.replace(new RegExp(`^- \\[[^\\]\\n]*\\]\\(${escape(link.href)}\\)[ \\t]*\\n?`, "m"), "");
    } else if (link.anchor) {
      out = out.replace(`[${link.anchor}](${link.href})`, link.anchor);
    }
  }
  // The generator's pass also leaves an extra blank line each time it runs;
  // collapse them so repeated revisions do not grow the gap.
  return out.replace(/(^|\n)## Related Resources[ \t]*\n+(?=## |\s*$)/, "$1").replace(/\n{3,}/g, "\n\n");
}


/**
 * What the run report says held the post, for a PR labelled
 * `autoblog-review-failed` or `autoblog-link-repair-needed`: the rule
 * violations finalize found, the session review's blocker/major issues, why
 * the review gate failed (a score floor or the overall score can fail it with
 * no blocker at all), and the links finalize could not unlink. Without these
 * the session could resubmit the same defect and spend a revision.
 */
export function reportFindings(report: Record<string, unknown>, reasons: string[]): Finding[] {
  const findings: Finding[] = [];
  const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
  if (reasons.includes("session review failed")) {
    for (const key of ["planViolations", "bodyViolations", "structuralViolations"]) {
      const list = report[key];
      if (!Array.isArray(list)) continue;
      for (const v of list) findings.push({ kind: "rule", severity: "blocker", text: `${key}: ${text(v)}`, blocking: true });
    }
    const review = (report.claudeReview as { result?: Record<string, unknown> } | undefined)?.result;
    if (review) {
      for (const issue of (review.issues as Array<Record<string, unknown>> | undefined) ?? []) {
        if (issue.severity === "minor") continue;
        findings.push({
          kind: "review", severity: String(issue.severity), blocking: true,
          text: `${text(issue.message)}${issue.suggestion ? `\nSuggestion: ${text(issue.suggestion)}` : ""}${issue.location ? `\nWhere: ${text(issue.location)}` : ""}`,
        });
      }
      if (review.pass === false) {
        // ReviewResult.scores is an array of { dimension, score, reasoning }
        // (blog-engine src/review.ts); a keyed object is accepted too.
        const raw = review.scores;
        const pairs: Array<[string, number]> = Array.isArray(raw)
          ? raw.map((s) => [String((s as { dimension?: unknown })?.dimension ?? ""), Number((s as { score?: unknown })?.score)])
          : raw && typeof raw === "object"
            ? Object.entries(raw as Record<string, unknown>).map(([d, v]) => [d, typeof v === "number" ? v : Number((v as { score?: unknown })?.score)])
            : [];
        const low = pairs
          .filter(([dim, v]) => dim && dim !== "humanVoice" && Number.isFinite(v) && v < 6)
          .map(([dim, v]) => `${dim} ${v}`);
        const overall = typeof review.overallScore === "number" ? review.overallScore : undefined;
        const parts = [
          ...(low.length ? [`below the 6.0 floor: ${low.join(", ")}`] : []),
          ...(overall !== undefined && overall < 7 ? [`overall ${overall} is below 7.0`] : []),
          ...(review.thresholdReasoning ? [text(review.thresholdReasoning)] : []),
        ];
        findings.push({
          kind: "gate", severity: "blocker", blocking: true,
          text: `The review gate failed${parts.length ? `: ${parts.join("; ")}` : "."}`,
        });
      }
    }
  }
  if (reasons.includes("dead link")) {
    const audit = report.linkAudit as { unresolved?: unknown[] } | undefined;
    for (const url of audit?.unresolved ?? []) {
      findings.push({
        kind: "link", severity: "blocker", blocking: true,
        text: `Dead link finalize could not unlink: ${text(url)}. Remove it or replace it with a live page.`,
      });
    }
  }
  return findings;
}

// ─── publish ────────────────────────────────────────────────────────────────

export interface CheckRun {
  name: string;
  status: string;
  conclusion: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  /** Name of the Actions workflow that ran it (merge-pending's `workflowName`); unset for app checks. */
  workflow?: string;
}

export interface CommitStatus {
  context: string;
  state: string;
  description?: string | null;
  creator?: { login?: string } | null;
}

/**
 * CI on one commit, classified exactly as merge-pending's rollup gate does:
 * every run counts, except a cancelled run that a later passing run of the
 * same check (same workflow and name) superseded. A failure stays a failure
 * even after a passing rerun, an unfinished run (a queued rerun included) is
 * pending, skipped and neutral pass. Bugbot Heal helpers and the Cursor Bugbot
 * review check are ignored: a findings check is `neutral`, which is not a CI
 * failure, and merge-pending holds on the threads themselves.
 */
export function ciSummary(runs: CheckRun[], statuses: CommitStatus[]): { pending: string[]; failing: string[] } {
  const live = runs.filter((r) =>
    !r.name.startsWith("Heal PR ")
    && r.workflow !== "Autoblog Codex Heal"
    && r.workflow !== "Autoblog Bugbot Heal"
    && r.name !== BUGBOT_CHECK
    && r.name !== "Cursor Bugbot Autofix");
  const passed = (r: CheckRun) => r.status === "completed" && r.conclusion === "success";
  const sameCheck = (a: CheckRun, b: CheckRun) => a.name === b.name && (a.workflow ?? "") === (b.workflow ?? "");
  // merge-pending's `startedAt // completedAt`: a run cancelled while queued never started.
  const stamp = (r: CheckRun) => r.started_at || r.completed_at || "";
  const counted = live.filter((r) =>
    !(r.conclusion === "cancelled" && stamp(r) &&
      live.some((p) => sameCheck(p, r) && passed(p) && stamp(p) > stamp(r))));
  const pending: string[] = [];
  const failing: string[] = [];
  // No checks of either kind yet: CI has not started. merge-pending refuses a
  // head with an empty rollup, so this is "wait", never "green".
  if (counted.length === 0 && statuses.length === 0) pending.push("CI (no checks yet)");
  for (const run of counted) {
    if (run.status !== "completed") pending.push(run.name);
    else if (!["success", "skipped", "neutral"].includes(run.conclusion ?? "")) failing.push(run.name);
  }
  // Statuses come newest first; the first one per context is current.
  const seen = new Set<string>();
  for (const s of statuses) {
    if (seen.has(s.context)) continue;
    seen.add(s.context);
    if (s.state === "pending") pending.push(s.context);
    else if (s.state !== "success") failing.push(s.context);
  }
  return { pending, failing };
}

/**
 * Whether Bugbot has finished on this exact head. The `Cursor Bugbot` check is
 * commit-bound: `success` is a clean pass, `neutral`/`failure` mean it finished
 * with findings (or an error). An unfinished or missing check is still pending.
 */
export function bugbotOnHead(runs: CheckRun[]): "reviewed" | "pending" {
  const matches = runs.filter((r) => r.name === BUGBOT_CHECK);
  if (matches.length === 0) return "pending";
  const latest = [...matches].sort((a, b) =>
    (a.started_at || a.completed_at || "").localeCompare(b.started_at || b.completed_at || ""),
  )[matches.length - 1];
  if (latest.status !== "completed") return "pending";
  const conclusion = latest.conclusion;
  if (conclusion === "success" || conclusion === "neutral" || conclusion === "failure") return "reviewed";
  return "pending";
}

/** @deprecated Use bugbotOnHead. Reactions and Codex review objects are no longer the signal. */
export function codexOnHead(
  _head: string,
  _approvedAt: string | undefined,
  _reviews: Array<{ user?: { login?: string } | null; commit_id?: string; state?: string }>,
  _plusOnes: { request: unknown[]; pr: unknown[]; soleHead: boolean },
  _comments: Array<{ user?: { login?: string } | null; body?: string; created_at?: string }>,
  runs: CheckRun[] = [],
): "reviewed" | "limited" | "pending" {
  return bugbotOnHead(runs);
}

/** SHA markers left on old `@codex review` / `bugbot run` request comments. */
export function headRequestComments<T extends { body?: string }>(comments: T[], head: string): T[] {
  return comments.filter((c) => (c.body ?? "").includes(`autoblog-codex-heal-head: ${head}`));
}

export type PublishVerdict =
  | "ready" // every gate passed: merge-pending can merge it now
  | "delayed" // unused for Bugbot; kept so older callers still type-check
  | "held" // a blocking finding: revise it (step 0b)
  | "blocked" // held, but a human must act (paused, human-approved, revision cap)
  | "broken" // CI failed on the finalized head
  | "wait"; // finalize, the review, CI or Bugbot is still running

export interface PublishState {
  finalized: boolean;
  approvedOnHead: boolean;
  /** Minutes since the head was approved; merge-pending's delay counts from here. */
  approvedMinutes?: number;
  pendingLabel: boolean;
  ci: { pending: string[]; failing: string[] };
  review?: "reviewed" | "pending";
  /** @deprecated Use review. */
  codex?: "reviewed" | "limited" | "pending";
  held?: HeldPr;
  /** `autoblog-hold`: a human paused it; merge-pending skips it whatever else holds. */
  paused?: boolean;
}

/**
 * `delayMinutes` is merge-pending's AUTOBLOG_MERGE_DELAY: once it has passed,
 * merge-pending merges without a Bugbot review, so a Bugbot that never answers
 * does not hold a post forever. Findings still hold via `held`.
 */
export function publishVerdict(s: PublishState, delayMinutes = 60): PublishVerdict {
  if (s.paused) return "blocked";
  if (s.held) return s.held.blocked ? "blocked" : "held";
  if (!s.finalized) return "wait";
  if (s.ci.failing.length) return "broken";
  if (!s.approvedOnHead || !s.pendingLabel || s.ci.pending.length) return "wait";
  const reviewed = (s.review ?? s.codex) === "reviewed";
  if (reviewed || (s.approvedMinutes ?? 0) >= delayMinutes) return "ready";
  return "wait";
}
