import assert from "node:assert/strict";
import { test } from "node:test";
import { createPresenter, type RendererFactory } from "../packages/render/renderer.ts";
import { simulate, type Step } from "../packages/sim/sim.ts";

type View = { values: number[] };
type State = { visible: View; hidden: number };

const initial: State = { visible: { values: [1] }, hidden: 42 };
const project = (state: Readonly<State>) => state.visible;
const step: Step<State, number> = (state, delta) => ({
  visible: { values: state.visible.values.map((value) => value + delta) },
  hidden: state.hidden,
});

test("a renderer can change only its copy of the projected data", () => {
  const state = structuredClone(initial);
  const frames: View[] = [];
  const present = createPresenter({
    draw(view: Readonly<View>) {
      frames.push(structuredClone(view));
      view.values.push(99);
    },
  }, project);
  present(state);
  present(state);
  assert.deepEqual(state, initial);
  assert.deepEqual(frames, [{ values: [1] }, { values: [1] }]);
});

test("repeated, skipped and absent draws give the same states as replay", () => {
  const actions = [3, -1, 4];
  const present = createPresenter({ draw: (view: Readonly<View>) => view.values.pop() }, project);
  for (const draws of [[1, 1, 1], [2, 0, 1], [0, 0, 0]]) {
    let state = structuredClone(initial);
    for (const [index, action] of actions.entries()) {
      state = step(state, action);
      for (let n = 0; n < (draws[index] ?? 0); n++) present(state);
      assert.deepEqual(state, simulate(step, initial, actions, index + 1));
    }
  }
});

test("a renderer mounted on a custom host draws the projected view synchronously", async () => {
  const host: string[] = [];
  const mount: RendererFactory<number, string[]> = async (lines) => ({
    draw: (value) => lines.push(String(value)),
  });
  const present = createPresenter(await mount(host), (state: number) => state * 2);
  present(3);
  assert.deepEqual(host, ["6"]);
});

test("an asynchronous renderer returns its failure to the caller", async () => {
  const present = createPresenter({
    async draw() { throw new Error("draw failed"); },
  }, project);
  await assert.rejects(async () => present(initial), /draw failed/);
});
