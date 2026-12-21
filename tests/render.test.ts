import assert from "node:assert/strict";
import { test } from "node:test";
import { raceFrame, type Frame } from "../apps/game/frame.ts";
import type { Renderer } from "../apps/game/renderer.ts";
import { Input } from "../packages/sim/input.ts";
import { SUBPIXEL, initialState, simulate, step, type SimState } from "../packages/sim/sim.ts";

const at = (x: number, y: number, heading: number): SimState => ({ ...initialState(), x: x * SUBPIXEL, y: y * SUBPIXEL, heading });

test("the car turns the short way across the heading boundary", () => {
  const view = raceFrame({ before: at(100, 50, 1020), now: at(110, 60, 4) }, null, 0.5, "racing");
  assert.equal(view.car.x, 105);
  assert.equal(view.car.y, 55);
  // Halfway between 1020 and 4 is straight along +x, not the long way round to 512.
  assert.ok(Math.abs(Math.sin(view.car.angle)) < 1e-9);
  assert.ok(Math.cos(view.car.angle) > 0.999);
});

test("the renderer sees the current gate, track status, phase and only visible cars", () => {
  const before = at(100, 50, 0);
  const now = { ...at(110, 50, 0), nextGate: 2, onTrack: false };
  assert.deepEqual(raceFrame({ before, now }, null, 1, "paused"), {
    car: { x: 110, y: 50, angle: 0 },
    ghost: null,
    onTrack: false,
    nextGate: 2,
    phase: "paused",
  });
  const shown = raceFrame({ before, now }, { before: at(200, 80, 256), now: at(210, 80, 256) }, 0.5, "racing");
  assert.deepEqual(shown.ghost, { x: 205, y: 80, angle: Math.PI / 2 });
  assert.equal(shown.phase, "racing");
});

test("skipped and repeated draws cannot change the simulation, even if the renderer edits a pose", () => {
  const renderer: Renderer<Frame> = {
    draw: (view) => {
      assert.notEqual(view.ghost, view.car);
      Object.assign(view.car, { x: -1 });
    },
  };
  const masks = Array.from({ length: 120 }, (_, i) => Input.throttle | (i % 30 < 10 ? Input.left : 0));
  let now = initialState();
  masks.forEach((mask, i) => {
    const before = now;
    now = step(now, mask);
    if (i % 3 === 0) return;
    const view = raceFrame({ before, now }, { before, now }, 0.5, "racing");
    renderer.draw(view);
    renderer.draw(view);
  });

  assert.deepEqual(now, simulate(masks));
});
