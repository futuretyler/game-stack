import { Input } from "./input.ts";
import { ONE, cos, sin, wrapAngle } from "./trig.ts";
import { TRACK, type Point } from "./track.ts";

export const TICK_RATE = 60;
/** A lap that takes longer than three minutes is a DNF; replays are bounded by this. */
export const MAX_TICKS = TICK_RATE * 180;
/** Positions and speeds are in 1/256 world pixel. */
export const SUBPIXEL = 256;

export type SimState = Readonly<{
  tick: number;
  x: number;
  y: number;
  /** 0..1023, 1024 per turn, 0 points along +x. */
  heading: number;
  /** Signed, subpixels per tick. */
  speed: number;
  onTrack: boolean;
  /** Index into TRACK.gates of the next line to cross. 0 means the finish line. */
  nextGate: number;
  /** Tick on which each gate after the start was crossed, in order. */
  splits: readonly number[];
  finishTick: number | null;
}>;

export const TOP_SPEED = 1408;
const GRASS_TOP_SPEED = 512;
const REVERSE_TOP_SPEED = -384;
const LOW_GEAR = 640;
const ACCEL_LOW = 24;
const ACCEL_HIGH = 14;
const BRAKE = 48;
const COAST_DRAG = 6;
const GRASS_DRAG = 40;
const TURN_MAX = 12;
/** The car stays this many pixels inside the world edge, always on screen and able to drive back. */
const EDGE = 24;
const TURN_AT_TOP = 7;

export const initialState = (): SimState => ({
  tick: 0,
  x: TRACK.start.x * SUBPIXEL,
  y: TRACK.start.y * SUBPIXEL,
  heading: TRACK.start.heading,
  speed: 0,
  onTrack: true,
  nextGate: 1,
  splits: [],
  finishTick: null,
});

const towards = (value: number, target: number, amount: number): number =>
  value < target ? Math.min(target, value + amount) : Math.max(target, value - amount);

const nextSpeed = (speed: number, mask: number, onTrack: boolean): number => {
  const throttle = (mask & Input.throttle) !== 0;
  const brake = (mask & Input.brake) !== 0;
  let s = speed;
  if (brake && s > 0) s = Math.max(0, s - BRAKE);
  else if (brake) s = Math.max(REVERSE_TOP_SPEED, s - ACCEL_LOW);
  else if (throttle && s < 0) s = Math.min(0, s + BRAKE);
  else if (throttle) s = Math.min(TOP_SPEED, s + (s < LOW_GEAR ? ACCEL_LOW : ACCEL_HIGH));
  else s = towards(s, 0, COAST_DRAG);
  if (!onTrack && s > GRASS_TOP_SPEED) s = Math.max(GRASS_TOP_SPEED, s - GRASS_DRAG);
  return s;
};

const turnRate = (speed: number): number => {
  const s = Math.abs(speed);
  if (s < 256) return Math.trunc((s * TURN_MAX) / 256);
  return TURN_MAX - Math.trunc(((s - 256) * (TURN_MAX - TURN_AT_TOP)) / (TOP_SPEED - 256));
};

/** True when the point (world pixels) lies on the asphalt or its curbs. */
export const isOnTrack = (px: number, py: number): boolean => {
  const limit = TRACK.halfWidth * TRACK.halfWidth;
  const path = TRACK.path;
  for (let i = 0; i < path.length; i += 1) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    if (a === undefined || b === undefined) continue;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((px - a.x) * abx + (py - a.y) * aby) / (abx * abx + aby * aby)));
    const dx = px - (a.x + abx * t);
    const dy = py - (a.y + aby * t);
    if (dx * dx + dy * dy <= limit) return true;
  }
  return false;
};

const cross = (o: Point, a: Point, b: Point): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** The car's move from p to q crosses the gate line, travelling forward. */
const crossesGate = (gateIndex: number, p: Point, q: Point): boolean => {
  const gate = TRACK.gates[gateIndex];
  if (gate === undefined) return false;
  if ((q.x - p.x) * gate.forward.x + (q.y - p.y) * gate.forward.y <= 0) return false;
  const d1 = cross(gate.a, gate.b, p);
  const d2 = cross(gate.a, gate.b, q);
  const d3 = cross(p, q, gate.a);
  const d4 = cross(p, q, gate.b);
  return d1 * d2 <= 0 && d1 !== d2 && d3 * d4 <= 0;
};

/** Advance one fixed 1/60 s tick. Pure: returns a new state and never reads clocks or randomness. */
export const step = (state: SimState, mask: number): SimState => {
  if (state.finishTick !== null || state.tick >= MAX_TICKS) return state;

  const speed = nextSpeed(state.speed, mask, state.onTrack);
  const steer = ((mask & Input.right) !== 0 ? 1 : 0) - ((mask & Input.left) !== 0 ? 1 : 0);
  const heading = wrapAngle(state.heading + steer * Math.sign(speed) * turnRate(speed));
  const freeX = state.x + Math.trunc((speed * cos(heading)) / ONE);
  const freeY = state.y + Math.trunc((speed * sin(heading)) / ONE);
  const x = Math.max(EDGE * SUBPIXEL, Math.min((TRACK.world.width - EDGE) * SUBPIXEL, freeX));
  const y = Math.max(EDGE * SUBPIXEL, Math.min((TRACK.world.height - EDGE) * SUBPIXEL, freeY));
  const tick = state.tick + 1;

  const from = { x: state.x / SUBPIXEL, y: state.y / SUBPIXEL };
  const to = { x: x / SUBPIXEL, y: y / SUBPIXEL };
  const crossed = crossesGate(state.nextGate, from, to);
  const finished = crossed && state.nextGate === 0;

  return {
    tick,
    x,
    y,
    heading,
    // Hitting the world edge scrubs off half the speed.
    speed: x === freeX && y === freeY ? speed : Math.trunc(speed / 2),
    onTrack: isOnTrack(to.x, to.y),
    nextGate: crossed ? (state.nextGate + 1) % TRACK.gates.length : state.nextGate,
    splits: crossed && !finished ? [...state.splits, tick] : state.splits,
    finishTick: finished ? tick : null,
  };
};

/** Run masks from the grid. Stops early at `untilTick` if given. */
export const simulate = (masks: readonly number[], untilTick = masks.length): SimState => {
  let state = initialState();
  const end = Math.min(untilTick, masks.length);
  for (let i = 0; i < end; i += 1) state = step(state, masks[i] ?? 0);
  return state;
};
