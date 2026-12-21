import assert from "node:assert/strict";
import { test } from "node:test";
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
