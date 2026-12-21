import assert from "node:assert/strict";
import { copyFile, cp, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import manifest from "../package.json" with { type: "json" };
import { simulate } from "game-stack";
import { createObserver } from "game-stack/observation";
import { decideFor } from "game-stack/agent";
import { createRecorder } from "game-stack/recording";
import { createSession } from "game-stack/lifecycle";
import { createPresenter } from "game-stack/renderer";
import { createPersistence } from "game-stack/persistence";

test("only accepted actions reach the recording, display, and restored state", async () => {
  const step = (state, action) => state + action;
  const recorder = createRecorder(10);
  const session = createSession(step, 10, recorder);
  const observe = createObserver(
    (state, actor) => (actor === "a" ? state : null),
    () => ["plus", "minus"],
  );
  const frames = [];
  const draw = createPresenter({ draw: (view) => frames.push(view) }, (state) => state);

  const advance = async (controller) => {
    const signal = session.signal;
    const decision = await decideFor(controller, {
      actor: "a",
      offer: observe(session.state, "a"),
      fallback: "minus",
      timeoutMs: 1000,
      signal,
    });
    if (!decision) return;
    const action = decision.action === "plus" ? 3 : -2;
    session.apply(action, signal);
  };

  const reply = ({ id }) => ({ id, action: "plus" });
  const pending = advance(reply);
  session.reset();
  await pending;
  assert.deepEqual(recorder.snapshot().actions, []);
  assert.equal(session.state, 10);

  await advance(reply);
  draw(session.state);
  draw(session.state);
  await advance(() => undefined);
  assert.deepEqual(frames, [13, 13]);
  assert.equal(session.state, 11);

  let stored = null;
  const saves = createPersistence(
    { read: () => stored, write: (text) => { stored = text; } },
    { encode: JSON.stringify, decode: JSON.parse },
  );
  assert.equal((await saves.save(recorder.snapshot())).status, "saved");
  const restored = await saves.load();
  assert.equal(restored.status, "loaded");
  const { initial, actions } = restored.value;
  assert.deepEqual(actions, [3, -2]);
  assert.equal(simulate(step, initial, actions, 1), frames[0]);
  assert.equal(simulate(step, initial, actions), session.state);
});

test("a synchronous cancellation listener cannot reverse the order of recorded actions", () => {
  const step = (state, action) => state * 10 + action;
  const recorder = createRecorder(0);
  const session = createSession(step, 0, recorder);
  session.signal.addEventListener("abort", () => session.apply(2), { once: true });
  session.apply(1);
  const { initial, actions } = recorder.snapshot();
  assert.equal(session.state, 12);
  assert.deepEqual(actions, [1, 2]);
  assert.equal(simulate(step, initial, actions), session.state);
  session.reset();
  assert.deepEqual(recorder.snapshot().actions, []);
  assert.deepEqual(actions, [1, 2]);
});

test("every other entry point works in a package without Effect", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "game-stack-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "package.json");
  await copyFile(new URL("../package.json", import.meta.url), file);
  await cp(new URL("../dist", import.meta.url), join(directory, "dist"), { recursive: true });
  const load = createRequire(file);
  assert.equal(manifest.dependencies?.effect, undefined);
  assert.equal(manifest.peerDependenciesMeta.effect.optional, true);
  assert.throws(() => load("game-stack/agent/effect"), { code: "ERR_MODULE_NOT_FOUND" });
  for (const entry of Object.keys(manifest.exports)) {
    if (entry !== "./agent/effect") load(entry.replace(".", "game-stack"));
  }
  assert.equal(load("game-stack").simulate((state, action) => state + action, 1, [2]), 3);
});

test("the optional runtime uses the engine's reply checks and failure policy", async () => {
  const { createEffectRuntime } = await import("game-stack/agent/effect");
  const { Effect } = await import("effect");
  const turn = { actor: "a", offer: { observation: 10, choices: ["plus", "hold"] }, fallback: "hold", timeoutMs: 1000 };
  const play = Effect.gen(function* () {
    const runtime = yield* createEffectRuntime(({ actor }) =>
      actor === "a" ? Effect.fail("offline") : Effect.succeed({ id: "old", action: "plus" }));
    const failed = yield* Effect.promise(() => runtime.decide(turn));
    const stale = yield* Effect.promise(() => runtime.decide({ ...turn, actor: "b" }));
    assert.deepEqual([failed.action, failed.fallback], ["hold", "rejected"]);
    assert.deepEqual([stale.action, stale.fallback], ["hold", "stale"]);
    const stopped = yield* createEffectRuntime(() => Effect.interrupt);
    const missing = yield* Effect.promise(() => stopped.decide(turn));
    assert.deepEqual([missing.action, missing.fallback], ["hold", "unavailable"]);
  });
  await Effect.runPromise(Effect.scoped(play));
});
