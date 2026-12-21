import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Result } from "effect";
import { parseReplay, parseReplayJson, toReplayJson } from "../packages/replay/replay.ts";
import { Input } from "../packages/sim/input.ts";
import { MAX_TICKS, simulate } from "../packages/sim/sim.ts";

const lapText = readFileSync(new URL("../scenarios/apex-01-lap.json", import.meta.url), "utf8");
const lap = Result.getOrThrow(parseReplayJson(lapText)).replay;

const errorTag = (input: unknown): string => {
  const result = parseReplay(input);
  assert.ok(Result.isFailure(result), "expected a rejected replay");
  return result.failure._tag;
};

test("the recorded example lap decodes and its time comes from the simulation", () => {
  const result = parseReplayJson(lapText);
  assert.ok(Result.isSuccess(result));
  assert.equal(result.success.lapTicks, lap.masks.length);
  assert.equal(result.success.replay.trackId, "apex-01");
});

test("a replay survives export and re-import unchanged", () => {
  const first = parseReplayJson(lapText);
  assert.ok(Result.isSuccess(first));
  const again = parseReplayJson(toReplayJson(first.success.replay));
  assert.ok(Result.isSuccess(again));
  assert.deepEqual(again.success, first.success);
});

test("malformed input is rejected, not thrown", () => {
  assert.equal(Result.isFailure(parseReplayJson("{not json")), true);
  assert.equal(errorTag(null), "MalformedReplay");
  assert.equal(errorTag({ version: 1, trackId: "apex-01" }), "MalformedReplay");
  assert.equal(errorTag({ version: 1, trackId: "apex-01", masks: [1, 2, 16] }), "MalformedReplay");
  assert.equal(errorTag({ version: 1, trackId: "apex-01", masks: [1, 1.5] }), "MalformedReplay");
  assert.equal(errorTag({ version: 1, trackId: "apex-01", masks: [] }), "MalformedReplay");
  assert.equal(errorTag({ version: 1, trackId: "apex-01", masks: Array(MAX_TICKS + 1).fill(Input.throttle) }), "MalformedReplay");
});

test("other versions and other tracks are unsupported", () => {
  assert.equal(errorTag({ ...lap, version: 2 }), "UnsupportedReplay");
  assert.equal(errorTag({ ...lap, trackId: "apex-02" }), "UnsupportedReplay");
});

test("an unfinished lap, or input after the finish, is not a best time", () => {
  assert.equal(errorTag({ ...lap, masks: lap.masks.slice(0, -1) }), "UnfinishedReplay");
  assert.equal(errorTag({ ...lap, masks: [...lap.masks, Input.throttle] }), "UnfinishedReplay");
});

test("a deeply nested version is rejected without printing the input", () => {
  const version = "[".repeat(20_000) + "1" + "]".repeat(20_000);
  const result = parseReplayJson(`{"version":${version},"trackId":"apex-01"}`);
  assert.ok(Result.isFailure(result));
  assert.equal(result.failure._tag, "UnsupportedReplay");
  assert.ok(result.failure.message.length < 100);
});

test("one steering change alters a split even when the finish time matches", () => {
  const changed = simulate(lap.masks.with(0, Input.throttle | Input.right));
  assert.equal(changed.finishTick, lap.masks.length);
  assert.notEqual(changed.splits[1], simulate(lap.masks).splits[1]);
});
