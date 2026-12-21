import { angleOf } from "./trig.ts";

export type Point = Readonly<{ x: number; y: number }>;

/** A timing line across the asphalt. Cross it from `a`-`b` in the `forward` direction to count it. */
export type Gate = Readonly<{
  index: number;
  pathIndex: number;
  a: Point;
  b: Point;
  forward: Point;
}>;

export type Track = Readonly<{
  id: string;
  name: string;
  world: Readonly<{ width: number; height: number }>;
  /** Centerline in world pixels, closed, evenly spaced, whole numbers. */
  path: readonly Point[];
  halfWidth: number;
  /** gates[0] is the start/finish line; the rest must be crossed in order. */
  gates: readonly Gate[];
  start: Readonly<{ x: number; y: number; heading: number }>;
}>;

// Hand-placed control points of the original APEX / 01 circuit (world pixels, y down).
const CONTROL: readonly Point[] = [
  { x: 520, y: 850 },
  { x: 820, y: 858 },
  { x: 1090, y: 842 },
  { x: 1300, y: 790 },
  { x: 1428, y: 668 },
  { x: 1440, y: 510 },
  { x: 1360, y: 408 },
  { x: 1392, y: 270 },
  { x: 1318, y: 150 },
  { x: 1168, y: 148 },
  { x: 1088, y: 270 },
  { x: 960, y: 372 },
  { x: 800, y: 330 },
  { x: 676, y: 196 },
  { x: 488, y: 150 },
  { x: 312, y: 204 },
  { x: 214, y: 360 },
  { x: 240, y: 540 },
  { x: 214, y: 700 },
  { x: 300, y: 820 },
];

const SPACING = 16;
const GATE_COUNT = 8;
const HALF_WIDTH = 44;
// Gates reach past the curbs so a wide line still counts; cutting far across the grass does not.
const GATE_REACH = HALF_WIDTH + 56;

const at = <T>(items: readonly T[], i: number): T => {
  const item = items[((i % items.length) + items.length) % items.length];
  if (item === undefined) throw new Error("empty track data");
  return item;
};

const spline = (points: readonly Point[], steps: number): Point[] => {
  const out: Point[] = [];
  points.forEach((_, i) => {
    const [p0, p1, p2, p3] = [at(points, i - 1), at(points, i), at(points, i + 1), at(points, i + 2)];
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const blend = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: blend(p0.x, p1.x, p2.x, p3.x), y: blend(p0.y, p1.y, p2.y, p3.y) });
    }
  });
  return out;
};

const resample = (dense: readonly Point[], spacing: number): Point[] => {
  const out: Point[] = [];
  let carry = 0;
  dense.forEach((p, i) => {
    const q = at(dense, i + 1);
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    let d = carry;
    while (d < length) {
      const t = d / length;
      out.push({ x: Math.round(p.x + (q.x - p.x) * t), y: Math.round(p.y + (q.y - p.y) * t) });
      d += spacing;
    }
    carry = d - length;
  });
  return out;
};

const unit = (v: Point): Point => {
  const length = Math.hypot(v.x, v.y);
  return { x: v.x / length, y: v.y / length };
};

const buildTrack = (): Track => {
  const path = resample(spline(CONTROL, 24), SPACING);
  const gates = Array.from({ length: GATE_COUNT }, (_, index): Gate => {
    const pathIndex = Math.round((index * path.length) / GATE_COUNT);
    const p = at(path, pathIndex);
    const forward = { x: at(path, pathIndex + 1).x - at(path, pathIndex - 1).x, y: at(path, pathIndex + 1).y - at(path, pathIndex - 1).y };
    const n = unit({ x: -forward.y, y: forward.x });
    return {
      index,
      pathIndex,
      a: { x: Math.round(p.x + n.x * GATE_REACH), y: Math.round(p.y + n.y * GATE_REACH) },
      b: { x: Math.round(p.x - n.x * GATE_REACH), y: Math.round(p.y - n.y * GATE_REACH) },
      forward,
    };
  });
  const origin = at(path, 0);
  const ahead = unit({ x: at(path, 1).x - origin.x, y: at(path, 1).y - origin.y });
  // Grid slot sits behind the line, so the clock starts from a standing start.
  const back = 40;
  return {
    id: "apex-01",
    name: "APEX / 01",
    world: { width: 1600, height: 1000 },
    path,
    halfWidth: HALF_WIDTH,
    gates,
    start: {
      x: Math.round(origin.x - ahead.x * back),
      y: Math.round(origin.y - ahead.y * back),
      heading: angleOf(ahead.x, ahead.y),
    },
  };
};

export const TRACK: Track = buildTrack();
