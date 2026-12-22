import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const script = join(root, "scripts/watch-merge.sh");

test("watch-merge.sh parses", () => {
  const result = spawnSync("bash", ["-n", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("watch-merge.sh defaults to Cursor Bugbot and stays env-configurable", () => {
  const defaults = spawnSync("bash", [script, "--print-config"], {
    encoding: "utf8",
    env: { ...process.env, WATCH_MERGE_BOT_ID: "", WATCH_MERGE_BOT_LOGIN: "", WATCH_MERGE_CHECK_NAME: "" },
  });
  assert.equal(defaults.status, 0, defaults.stderr);
  assert.match(defaults.stdout, /^BOT_ID=206951365$/m);
  assert.match(defaults.stdout, /^BOT_LOGIN_BARE=cursor$/m);
  assert.match(defaults.stdout, /^CHECK_NAME=Cursor Bugbot$/m);

  const overridden = spawnSync("bash", [script, "--print-config"], {
    encoding: "utf8",
    env: {
      ...process.env,
      WATCH_MERGE_BOT_ID: "199175422",
      WATCH_MERGE_BOT_LOGIN: "chatgpt-codex-connector",
      WATCH_MERGE_CHECK_NAME: "legacy-reviewer",
    },
  });
  assert.equal(overridden.status, 0, overridden.stderr);
  assert.match(overridden.stdout, /^BOT_ID=199175422$/m);
  assert.match(overridden.stdout, /^BOT_LOGIN_BARE=chatgpt-codex-connector$/m);
  assert.match(overridden.stdout, /^CHECK_NAME=legacy-reviewer$/m);
});
