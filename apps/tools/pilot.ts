import { Input } from "../../packages/sim/input.ts";
import { MAX_TICKS, SUBPIXEL, TICK_RATE, initialState, step, type SimState } from "../../packages/sim/sim.ts";
import { TRACK } from "../../packages/sim/track.ts";

// A scripted driver that follows the centerline. It lives outside the simulation,
// so it may use floats and Math.atan2; only its input masks are recorded.

const LOOKAHEAD = 6;
const TURN = 1024;

/** Facts available to the driver at one tick, with speed in pixels per second. */
export const observe = (state: SimState) => ({
  tick: state.tick,
  nextGate: state.nextGate,
  speed: Math.round((state.speed * TICK_RATE) / SUBPIXEL),
  onTrack: state.onTrack,
} as const);

/** The live pilot and the replay inspector share this view. */
export type Telemetry = ReturnType<typeof observe>;

const nearestIndex = (px: number, py: number): number => {
  let best = 0;
  let bestDistance = Infinity;
  TRACK.path.forEach((p, i) => {
    const d = (p.x - px) ** 2 + (p.y - py) ** 2;
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  });
  return best;
};

const pointAt = (i: number) => TRACK.path[i % TRACK.path.length] ?? { x: 0, y: 0 };

const angleTo = (state: SimState, target: { x: number; y: number }): number => {
  const px = state.x / SUBPIXEL;
  const py = state.y / SUBPIXEL;
  const want = (Math.atan2(target.y - py, target.x - px) / (2 * Math.PI)) * TURN;
  return ((((want - state.heading) % TURN) + TURN * 1.5) % TURN) - TURN / 2;
};

/** Pick the next input mask; `brakeAhead` is how sharp a bend must be (binary degrees) to slow for it. */
export const pilotMask = (state: SimState, brakeAhead: number): number => {
  const i = nearestIndex(state.x / SUBPIXEL, state.y / SUBPIXEL);
  const error = angleTo(state, pointAt(i + LOOKAHEAD));
  const far = Math.abs(angleTo(state, pointAt(i + 22)));
  let mask = 0;
  if (error > 4) mask |= Input.right;
  if (error < -4) mask |= Input.left;
  const slowFor = far > brakeAhead ? 760 : 1408;
  mask |= state.speed > slowFor ? Input.brake : Input.throttle;
  return mask;
};

export const recordPilotLap = (brakeAhead: number): { masks: number[]; state: SimState } => {
  const masks: number[] = [];
  let state = initialState();
  while (state.finishTick === null && state.tick < MAX_TICKS) {
    const mask = pilotMask(state, brakeAhead);
    masks.push(mask);
    state = step(state, mask);
  }
  return { masks, state };
};
