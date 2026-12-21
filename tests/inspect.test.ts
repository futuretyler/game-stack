import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const inspect = (...args: string[]): { status: number | null; json: unknown } => {
  const run = spawnSync(process.execPath, ["apps/tools/inspect.ts", ...args], { encoding: "utf8" });
  return { status: run.status, json: JSON.parse(run.stdout) };
};

test("pnpm inspect with no arguments reports the recorded example lap", () => {
  const { status, json } = inspect();
  assert.equal(status, 0);
  assert.partialDeepStrictEqual(json, {
    ok: true,
    track: { id: "apex-01", gates: 8 },
    lapTicks: 893,
    splits: [127, 224, 332, 454, 570, 674, 774].map((tick, i) => ({ gate: i + 1, tick })),
    state: { finished: true, nextGate: 1 },
  });
});

test("--tick shows the car part way round", () => {
  const { status, json } = inspect("scenarios/apex-01-lap.json", "--tick", "120");
  assert.equal(status, 0);
  assert.partialDeepStrictEqual(json, { ok: true, state: { tick: 120, time: "0:02.000", finished: false } });
});

test("a bad replay file or argument exits 1 with a typed error", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "apex-inspect-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, "bad.json");
  writeFileSync(file, JSON.stringify({ version: 9, trackId: "apex-01", masks: [1] }));
  const bad = inspect(file);
  assert.equal(bad.status, 1);
  assert.partialDeepStrictEqual(bad.json, { ok: false, error: { _tag: "UnsupportedReplay" } });
  const usage = inspect("--tick", "soon");
  assert.equal(usage.status, 1);
  assert.partialDeepStrictEqual(usage.json, { ok: false, error: { _tag: "UsageError" } });
});

test("inspection rejects an absent tick instead of reporting the final state", () => {
  const { status, json } = inspect("--tick", "894");
  assert.equal(status, 1);
  assert.partialDeepStrictEqual(json, { ok: false, error: { _tag: "UsageError" } });
});
