import assert from "node:assert/strict";
import { test } from "node:test";
import { simulate, type Step } from "../packages/sim/sim.ts";

test("replay reaches each live state in order, starting at the supplied state", () => {
  const step: Step<number, number> = (state, action) => state * 2 + action;
  const actions = Object.freeze([3, -1, 4, 1]);
  const initial = 7;
  let current = initial;
  assert.equal(simulate(step, initial, []), initial);
  assert.equal(simulate(step, initial, actions, 0), initial);
  for (const [index, action] of actions.entries()) {
    current = step(current, action);
    assert.equal(simulate(step, initial, actions, index + 1), current);
  }
  assert.equal(simulate(step, initial, actions), current);
});

test("a changed action can affect a checkpoint even when the final result matches", () => {
  const step: Step<{ value: string }, string> = (_, value) => ({ value });
  const start = Object.freeze({ value: "" });
  const original = Object.freeze(["a", "b"]);
  const changed = ["c", "b"];
  assert.equal(simulate(step, start, original, 0), start);
  assert.deepEqual(simulate(step, start, original, 1), { value: "a" });
  assert.deepEqual(simulate(step, start, changed, 1), { value: "c" });
  assert.deepEqual(simulate(step, start, original), simulate(step, start, changed));
  assert.deepEqual(simulate(step, start, original, 1), { value: "a" });
});

test("invalid counts fail before the first step", () => {
  const step: Step<number, number> = () => assert.fail("unexpected step");
  for (const count of [-1, 3, 1.5, NaN, Infinity]) {
    assert.throws(() => simulate(step, 0, [1, 2], count), RangeError);
  }
});

test("a missing action in the requested range is never silently applied", () => {
  const actions = [1];
  actions.length = 2;
  const step: Step<number, number> = (state, action) => state + action;
  assert.equal(simulate(step, 0, actions, 1), 1);
  assert.throws(() => simulate(step, 0, actions), TypeError);
});
