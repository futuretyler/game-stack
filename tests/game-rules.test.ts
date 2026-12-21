import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createActor } from "xstate";
import { loadBest, saveBest, type BestStore } from "../apps/game/best-store.ts";
import { raceMachine } from "../apps/game/lifecycle.ts";
import { Result } from "effect";
import { makeReplay, parseReplayJson } from "../packages/replay/replay.ts";

const lapText = readFileSync(new URL("../scenarios/apex-01-lap.json", import.meta.url), "utf8");
const lapMasks = Result.getOrThrow(parseReplayJson(lapText)).replay.masks;

const phaseAfter = (...events: Array<"GO" | "PAUSE" | "RESUME" | "FINISH" | "RETRY">): unknown => {
  const actor = createActor(raceMachine).start();
  for (const type of events) actor.send({ type });
  return actor.getSnapshot().value;
};

test("race lifecycle: start, pause, resume, finish, instant retry", () => {
  assert.equal(phaseAfter(), "ready");
  assert.equal(phaseAfter("PAUSE"), "ready", "cannot pause on the grid");
  assert.equal(phaseAfter("GO", "PAUSE"), "paused");
  assert.equal(phaseAfter("GO", "PAUSE", "FINISH"), "paused", "cannot finish while paused");
  assert.equal(phaseAfter("GO", "PAUSE", "RESUME", "FINISH"), "finished");
  assert.equal(phaseAfter("GO", "FINISH", "GO"), "finished");
  assert.equal(phaseAfter("RETRY"), "ready");
  assert.equal(phaseAfter("GO", "RETRY"), "ready");
  assert.equal(phaseAfter("GO", "PAUSE", "RETRY"), "ready");
  assert.equal(phaseAfter("GO", "FINISH", "RETRY"), "ready");
});

const memoryStore = (): BestStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

test("a saved best lap loads back with its simulated time", () => {
  const store = memoryStore();
  assert.equal(saveBest(store, makeReplay(lapMasks)), true);
  const loaded = loadBest(store);
  assert.equal(loaded.problem, null);
  assert.equal(loaded.best?.lapTicks, lapMasks.length);
});

test("storage faults and tampered saves never break play", () => {
  const broken: BestStore = {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  };
  assert.equal(loadBest(broken).best, null);
  assert.match(loadBest(broken).problem ?? "", /unreadable/);
  assert.equal(saveBest(broken, makeReplay(lapMasks)), false);
  assert.equal(saveBest({ ...broken, getItem: () => null }, makeReplay(lapMasks)), false);
  assert.equal(loadBest(null).best, null);

  const tampered = memoryStore();
  tampered.data.set("apex-01:best-replay", JSON.stringify({ version: 1, trackId: "apex-01", masks: lapMasks.slice(0, 200) }));
  assert.equal(loadBest(tampered).best, null);
  assert.match(loadBest(tampered).problem ?? "", /UnfinishedReplay/);
});

test("a slower finish from another tab cannot replace a faster saved lap", () => {
  const store = memoryStore();
  assert.ok(saveBest(store, makeReplay(lapMasks)));
  assert.equal(saveBest(store, makeReplay([0, ...lapMasks])), false);
  assert.equal(loadBest(store).best?.lapTicks, lapMasks.length);
});

test("a failed read never overwrites an unknown best lap", () => {
  const store = memoryStore();
  store.getItem = () => { throw new Error("SecurityError"); };
  assert.equal(saveBest(store, makeReplay(lapMasks)), false);
  assert.equal(store.data.size, 0);
});
