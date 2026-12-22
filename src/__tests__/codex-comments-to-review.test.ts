import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const script = join(root, "examples/scripts/codex-comments-to-review.sh");

const HIGH_BODY =
  "### Do not tell readers to stay in a gas leak\n\n" +
  "**High Severity**\n\n" +
  "Evacuate and call the utility from outside before any diagnosis.\n\n" +
  "<sup>Reviewed by Cursor Bugbot for commit `abc1234`. Configure here.</sup>";

const MEDIUM_BODY =
  "### Remove the unverified service-call anecdote\n\n" +
  "**Medium Severity**\n\n" +
  "A repo-wide search finds no supporting job record. Replace it with a hypothetical example.\n\n" +
  "<sup>Reviewed by Cursor Bugbot for commit `abc1234`. Configure here.</sup>";

const LOW_BODY =
  "### Stop presenting the seven-day peak AQI as today's reading\n\n" +
  "**Low Severity**\n\n" +
  "The generation report records 54 only as the maximum AQI in a seven-day forecast.\n\n" +
  "<sup>Reviewed by Cursor Bugbot for commit `abc1234`. Configure here.</sup>";

const LEGACY_P1_BODY =
  "**<sub><sub>![P1 Badge](https://img.shields.io/badge/P1-orange?style=flat)</sub></sub>  Remove the unverified service-call anecdote**\n\n" +
  "A repo-wide search finds no supporting job record. Replace it with a hypothetical example.\n\n" +
  "Useful? React with 👍 / 👎.";

function run(input: unknown): { status: number; stdout: string; stderr: string } {
  const result = spawnSync("bash", [script], {
    cwd: root,
    encoding: "utf8",
    input: JSON.stringify(input),
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

test("maps Bugbot High/Medium comments into ReviewResult issues and drops Low", () => {
  const { status, stdout } = run([
    {
      body: MEDIUM_BODY,
      path: "content/blog/sacramento-duct-cleaning-fair-oaks-wildfire-attic.mdx",
      line: 90,
    },
    {
      body: LOW_BODY,
      path: "content/blog/sacramento-duct-cleaning-fair-oaks-wildfire-attic.mdx",
      line: 83,
    },
    {
      body: HIGH_BODY,
      path: "content/blog/gas-cooktop-clicking-not-lighting-rocklin-summer.mdx",
      line: 46,
    },
  ]);
  assert.equal(status, 0);
  const result = JSON.parse(stdout) as {
    pass: boolean;
    issues: Array<{
      dimension: string;
      severity: string;
      message: string;
      suggestion: string;
      location?: string;
    }>;
    suggestions: string[];
    thresholdReasoning: string;
    modelUsed: string;
    summary: string;
  };
  assert.equal(result.pass, false);
  assert.equal(result.suggestions.length, 0);
  assert.match(result.thresholdReasoning, /High\/Medium only|P0\/P1 only/i);
  assert.equal(result.issues.length, 2);
  assert.equal(result.modelUsed, "cursor[bot]");

  const high = result.issues.find((i) => i.severity === "blocker");
  const medium = result.issues.find((i) => i.severity === "major");
  assert.ok(high);
  assert.ok(medium);
  assert.equal(high.dimension, "contentQuality");
  assert.equal(medium.dimension, "contentQuality");
  assert.equal(
    high.location,
    "content/blog/gas-cooktop-clicking-not-lighting-rocklin-summer.mdx:46",
  );
  assert.equal(
    medium.location,
    "content/blog/sacramento-duct-cleaning-fair-oaks-wildfire-attic.mdx:90",
  );
  assert.match(medium.message, /Remove the unverified service-call anecdote/i);
  assert.doesNotMatch(medium.message, /Medium Severity|Reviewed by Cursor Bugbot/i);
  assert.doesNotMatch(medium.suggestion, /Reviewed by Cursor Bugbot/i);
  assert.ok(!result.issues.some((i) => /AQI/i.test(i.message)));
});

test("exits 2 with empty issues when only Low Severity comments are present", () => {
  const { status, stdout } = run([
    {
      body: LOW_BODY,
      path: "content/blog/foo.mdx",
      line: 1,
    },
  ]);
  assert.equal(status, 2);
  const result = JSON.parse(stdout) as { pass: boolean; issues: unknown[] };
  assert.equal(result.issues.length, 0);
  assert.equal(result.pass, true);
});

test("still maps a legacy Codex P1 badge during the reviewer switch", () => {
  const { status, stdout } = run([
    {
      body: LEGACY_P1_BODY,
      path: "content/blog/foo.mdx",
      line: 12,
    },
  ]);
  assert.equal(status, 0);
  const result = JSON.parse(stdout) as { issues: Array<{ severity: string; message: string }> };
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].severity, "major");
  assert.match(result.issues[0].message, /Remove the unverified service-call anecdote/i);
});
