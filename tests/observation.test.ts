import assert from "node:assert/strict";
import { test } from "node:test";
import { createObserver } from "../packages/observation/observe.ts";

type State = { shared: number[]; hidden: Record<string, number> };
type View = { marks: number[]; own: number };

const observe = createObserver<State, string, View, string>(
  (state, actor) => {
    const own = state.hidden[actor];
    return own === undefined ? null : { marks: state.shared, own };
  },
  (view) => (view.own > 0 ? ["right", "left"] : []),
);

test("a zero observation is visible and can offer actions", () => {
  const numeric = createObserver(
    (value: number, scale: number) => value * scale,
    (view: number) => view === 0 ? ["first"] : [],
  );
  assert.deepEqual(numeric(0, 2), { observation: 0, choices: ["first"] });
});

test("another actor's private changes cannot affect the view, choices, or their order", () => {
  const state = { shared: [3, 1], hidden: { a: 10, b: 20 } };
  const before = observe(state, "a");
  assert.deepEqual(before, { observation: { marks: [3, 1], own: 10 }, choices: ["right", "left"] });
  state.hidden.b = 0;
  assert.deepEqual(observe(state, "a"), before);
  assert.deepEqual(observe(state, "b"), { observation: { marks: [3, 1], own: 0 }, choices: [] });
  assert.equal(observe(state, "c"), null);
});

test("choices receive only a copy of the visible data, and run only for a visible actor", () => {
  const state = { shared: [1], hidden: { a: 10 } };
  const actor = { private: 2, visible: false };
  const select = createObserver<State, typeof actor, number[], string>(
    (current, who) => (who.visible ? current.shared : null),
    (...args) => {
      assert.deepEqual(args, [[1]]);
      assert.notEqual(args[0], state.shared);
      Object.assign(args[0], { 0: 7 });
      return ["first"];
    },
  );
  assert.equal(select(state, actor), null);
  actor.visible = true;
  assert.deepEqual(select(state, actor), { observation: [1], choices: ["first"] });
  assert.deepEqual(state.shared, [1]);
});

test("the caller, state and list of choices share no mutable data", () => {
  const listed = [{ name: "x" }];
  const list = createObserver<State, string, number[], { name: string }>(
    (state) => state.shared,
    () => listed,
  );
  const state = { shared: [3, 1], hidden: {} };
  const result = list(state, "a");
  assert.ok(result);
  result.observation.push(7);
  const first = result.choices[0];
  assert.ok(first);
  first.name = "y";
  assert.deepEqual(state.shared, [3, 1]);
  assert.deepEqual(listed, [{ name: "x" }]);
  state.shared.push(5);
  listed[0] = { name: "z" };
  assert.deepEqual(result, { observation: [3, 1, 7], choices: [{ name: "y" }] });
});

test("an uncloneable observation fails before a caller can receive it", () => {
  const invalid = createObserver(
    () => () => {},
    () => [],
  );
  assert.throws(() => invalid(0, "a"), { name: "DataCloneError" });
});
