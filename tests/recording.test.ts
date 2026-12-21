import assert from "node:assert/strict";
import { test } from "node:test";
import { createSession } from "../packages/lifecycle/session.ts";
import { createRecorder } from "../packages/recording/record.ts";
import { simulate, type Step } from "../packages/sim/sim.ts";

type Point = { x: number; y: number };
const move: Step<Point, Point> = (state, action) => ({ x: state.x * 2 + action.x, y: state.y + action.y });

test("a snapshot replays to every live state, repeatedly, through the shared step", () => {
  const recorder = createRecorder<Point, Point>({ x: 1, y: 0 });
  const live: Point[] = [{ x: 1, y: 0 }];
  for (const action of [{ x: 3, y: 1 }, { x: -1, y: 2 }, { x: 4, y: -5 }]) {
    recorder.append(action);
    live.push(move(live.at(-1) ?? assert.fail("no state"), action));
  }
  const { initial, actions } = recorder.snapshot();
  for (let round = 0; round < 2; round++) {
    for (const [count, expected] of live.entries()) assert.deepEqual(simulate(move, initial, actions, count), expected);
  }
});

test("an earlier snapshot keeps its length after later appends", () => {
  const recorder = createRecorder<number, number>(0);
  recorder.append(1);
  const before = recorder.snapshot();
  recorder.append(2);
  assert.deepEqual(before, { initial: 0, actions: [1] });
  assert.deepEqual(recorder.snapshot(), { initial: 0, actions: [1, 2] });
});

test("changing the inputs or a snapshot never changes the history", () => {
  const initial = { x: 0, y: 0 };
  const action = { x: 1, y: 1 };
  const recorder = createRecorder<Point, Point>(initial);
  recorder.append(action);
  initial.x = 99;
  action.y = 99;
  const first = recorder.snapshot();
  first.initial.y = 42;
  const firstAction = first.actions[0];
  assert.ok(firstAction);
  firstAction.x = 42;
  assert.deepEqual(recorder.snapshot(), { initial: { x: 0, y: 0 }, actions: [{ x: 1, y: 1 }] });
});

test("a failed copy leaves the state, history and pending decision intact", () => {
  const recorder = createRecorder<number, unknown>(0);
  const session = createSession<number, unknown>((state) => state + 1, 0, recorder);
  session.apply(1);
  const signal = session.signal;
  assert.throws(() => session.apply(() => 2, signal), { name: "DataCloneError" });
  assert.equal(session.state, 1);
  assert.equal(session.signal, signal);
  assert.equal(signal.aborted, false);
  assert.deepEqual(recorder.snapshot(), { initial: 0, actions: [1] });
});

test("recording only accepted moves replays to the session's state", () => {
  const start = { x: 1, y: 0 };
  const recorder = createRecorder<Point, Point>(start);
  const session = createSession(move, start, recorder);
  const stale = session.signal;
  session.apply({ x: 2, y: 1 }, stale);
  session.apply({ x: 50, y: 50 }, stale);
  session.pause();
  session.apply({ x: 60, y: 60 });
  session.resume();
  session.apply({ x: -3, y: 4 }, session.signal);
  const { initial, actions } = recorder.snapshot();
  assert.equal(actions.length, 2);
  assert.deepEqual(simulate(move, initial, actions), session.state);
});
