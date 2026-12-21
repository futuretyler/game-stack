import assert from "node:assert/strict";
import { test } from "node:test";
import { Input } from "../packages/sim/input.ts";
import { SUBPIXEL, initialState, simulate, step } from "../packages/sim/sim.ts";
import { TRACK } from "../packages/sim/track.ts";

const hold = (mask: number, ticks: number): number[] => Array.from({ length: ticks }, () => mask);

test("holding throttle on the grid drives the car forward along the start straight", () => {
  const start = initialState();
  const after = simulate(hold(Input.throttle, 60));
  const [startPoint, nextPoint] = [TRACK.path[0], TRACK.path[1]];
  assert.ok(startPoint && nextPoint);
  const forward = { x: nextPoint.x - startPoint.x, y: nextPoint.y - startPoint.y };
  const moved = { x: after.x - start.x, y: after.y - start.y };
  assert.ok(moved.x * forward.x + moved.y * forward.y > 0, "car moved forward");
  assert.ok(after.speed > 0);
  assert.equal(after.tick, 60);
  assert.equal(after.onTrack, true);
});

test("step is pure: it never mutates its input and repeats exactly", () => {
  const state = simulate(hold(Input.throttle | Input.left, 30));
  const frozen = structuredClone(state);
  const a = step(state, Input.throttle | Input.right);
  const b = step(state, Input.throttle | Input.right);
  assert.deepEqual(state, frozen);
  assert.deepEqual(a, b);
  assert.notEqual(a, state);
});

test("state stays in whole numbers", () => {
  const state = simulate(hold(Input.throttle | Input.left, 200));
  for (const value of [state.x, state.y, state.heading, state.speed, state.tick]) {
    assert.ok(Number.isInteger(value), `${value} is an integer`);
  }
});

test("driving off the asphalt onto the grass slows the car", () => {
  const masks = [...hold(Input.throttle, 70), ...hold(Input.throttle | Input.right, 120)];
  const onGrass = simulate(masks);
  const onAsphalt = simulate(hold(Input.throttle, 70));
  assert.equal(onGrass.onTrack, false);
  assert.ok(onGrass.speed < onAsphalt.speed);
});

test("crossing the start line backwards or skipping gates never finishes a lap", () => {
  const reversing = simulate(hold(Input.brake, 2000));
  assert.equal(reversing.finishTick, null);
  assert.equal(reversing.nextGate, 1);
  const circling = simulate(hold(Input.throttle | Input.left, 3000));
  assert.equal(circling.finishTick, null);
});

test("a finished lap is final: further input changes nothing", () => {
  const finished = { ...initialState(), finishTick: 1234, tick: 1234 };
  assert.equal(step(finished, Input.throttle), finished);
});

test("holding drive or reverse keeps the car inside the world and lets it return", () => {
  for (const mask of [Input.throttle, Input.brake]) {
    let state = initialState();
    for (let i = 0; i < 900; i += 1) {
      state = step(state, mask);
      const x = state.x / SUBPIXEL;
      const y = state.y / SUBPIXEL;
      assert.ok(x >= 0 && x <= TRACK.world.width && y >= 0 && y <= TRACK.world.height, `tick ${state.tick} left the world at ${x}, ${y}`);
    }
    const end = state.x;
    for (let i = 0; i < 60; i += 1) state = step(state, mask === Input.throttle ? Input.brake : Input.throttle);
    assert.ok(mask === Input.throttle ? state.x < end : state.x > end);
  }
});

test("rocking back and forth across the start line never sets a time", () => {
  const rock = [...hold(Input.throttle, 40), ...hold(Input.brake, 60)];
  const state = simulate(Array.from({ length: 10 }, () => rock).flat());
  assert.equal(state.finishTick, null);
  assert.equal(state.nextGate, 1);
});
