import assert from "node:assert/strict";
import { test } from "node:test";
import { createSession, type Session } from "../packages/lifecycle/session.ts";
import type { Step } from "../packages/sim/sim.ts";

const counted = () => {
  let calls = 0;
  const step: Step<number, number> = (state, action) => {
    calls++;
    return state * 2 + action;
  };
  return { step, calls: () => calls };
};

test("a running session applies moves in order and starts a new decision after each", () => {
  const { step, calls } = counted();
  const session = createSession(step, 1);
  assert.equal(session.phase, "running");
  assert.equal(session.signal, session.signal);
  const first = session.signal;
  assert.equal(session.apply(3, first), true);
  assert.equal(first.aborted, true);
  assert.equal(session.apply(4), true);
  assert.equal(session.state, 14);
  assert.equal(calls(), 2);
  assert.notEqual(session.signal, first);
  assert.equal(session.signal.aborted, false);
});

test("a second reply to the same decision is refused without a step", () => {
  const { step, calls } = counted();
  const session = createSession(step, 0);
  const decision = session.signal;
  assert.equal(session.apply(1, decision), true);
  assert.equal(session.apply(5, decision), false);
  assert.equal(session.state, 1);
  assert.equal(calls(), 1);
});

test("a signal from elsewhere, or one never handed out, is refused", () => {
  const { step, calls } = counted();
  const session = createSession(step, 0);
  assert.equal(session.apply(1, new AbortController().signal), false);
  assert.equal(session.signal.aborted, false);
  assert.equal(session.apply(1, new AbortController().signal), false);
  assert.equal(calls(), 0);
});

test("a step that throws commits nothing and keeps the decision open", () => {
  let fail = true;
  const step: Step<number, number> = (state, action) => {
    if (fail) throw new RangeError("rejected move");
    return state + action;
  };
  const session = createSession(step, 10);
  const decision = session.signal;
  assert.throws(() => session.apply(1, decision), RangeError);
  assert.equal(session.state, 10);
  assert.equal(session.phase, "running");
  assert.equal(decision.aborted, false);
  assert.equal(session.signal, decision);
  fail = false;
  assert.equal(session.apply(1, decision), true);
  assert.equal(session.state, 11);
});

test("pause refuses moves until resume, and resume never revives an old decision", () => {
  const { step, calls } = counted();
  const session = createSession(step, 0);
  const before = session.signal;
  session.pause();
  session.pause();
  assert.equal(session.phase, "paused");
  assert.equal(before.aborted, true);
  const whilePaused = session.signal;
  assert.equal(whilePaused.aborted, true);
  assert.equal(session.apply(1), false);
  assert.equal(calls(), 0);

  session.resume();
  session.resume();
  assert.equal(session.phase, "running");
  const after = session.signal;
  assert.equal(after.aborted, false);
  assert.equal(session.apply(1, before), false);
  assert.equal(session.apply(1, whilePaused), false);
  assert.equal(calls(), 0);
  assert.equal(session.apply(1, after), true);
});

test("resume while running keeps the current decision", () => {
  const { step } = counted();
  const session = createSession(step, 0);
  const decision = session.signal;
  session.resume();
  assert.equal(session.signal, decision);
  assert.equal(decision.aborted, false);
});

test("finish stops play until reset, and reset restores the initial state", () => {
  const { step, calls } = counted();
  const initial = Object.freeze({ value: 5 });
  const session = createSession<Readonly<{ value: number }>, number>((s, a) => ({ value: step(s.value, a) }), initial);
  const decision = session.signal;
  assert.equal(session.apply(1), true);
  session.finish();
  assert.equal(session.phase, "finished");
  assert.equal(session.signal.aborted, true);
  session.pause();
  session.resume();
  session.finish();
  assert.equal(session.phase, "finished");
  assert.equal(session.apply(1), false);
  assert.equal(calls(), 1);

  const ended = session.signal;
  session.reset();
  assert.equal(session.phase, "running");
  assert.equal(session.state, initial);
  assert.equal(session.apply(1, decision), false);
  assert.equal(session.apply(1, ended), false);
  assert.equal(session.apply(2, session.signal), true);
  assert.deepEqual(session.state, { value: 12 });
});

test("reset while running invalidates the decision of the old run", () => {
  const { step } = counted();
  const session = createSession(step, 3);
  session.apply(1);
  const decision = session.signal;
  session.reset();
  assert.equal(decision.aborted, true);
  assert.equal(session.state, 3);
  assert.equal(session.apply(9, decision), false);
  assert.equal(session.state, 3);
});

test("abort listeners already see the new state and phase", () => {
  const { step } = counted();
  const session = createSession(step, 1);
  const seen: unknown[] = [];
  const watch = () =>
    session.signal.addEventListener("abort", () => seen.push([session.state, session.phase, session.signal.aborted]), { once: true });
  watch();
  session.apply(1);
  watch();
  session.pause();
  session.resume();
  watch();
  session.finish();
  session.reset();
  watch();
  session.reset();
  assert.deepEqual(seen, [
    [3, "running", false],
    [3, "paused", true],
    [3, "finished", true],
    [1, "running", false],
  ]);
});

test("a move made from an abort listener is kept", () => {
  const { step } = counted();
  const session = createSession(step, 0);
  session.signal.addEventListener("abort", () => assert.equal(session.apply(5, session.signal), true), { once: true });
  assert.equal(session.apply(1), true);
  assert.equal(session.state, 7);
  assert.equal(session.signal.aborted, false);
});

test("a recorder cannot start another transition while committing an action", () => {
  const actions: number[] = [];
  const session: Session<number, number> = createSession((state: number, action: number) => state * 10 + action, 0, {
    append(action) {
      actions.push(action);
      if (action === 1) {
        assert.equal(session.apply(2), false);
        session.pause();
        session.reset();
      }
    },
    reset() { actions.length = 0; },
  });
  assert.equal(session.apply(1), true);
  assert.equal(session.state, 1);
  assert.deepEqual(actions, [1]);
  assert.equal(session.phase, "running");
});
