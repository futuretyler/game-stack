import { SUBPIXEL, type SimState } from "../../packages/sim/sim.ts";

/** World position in pixels, angle in radians. */
export type Pose = Readonly<{ x: number; y: number; angle: number }>;

/** What the player can see this frame. It holds copies, never simulation state. */
export type Frame = Readonly<{
  car: Pose;
  ghost: Pose | null;
  onTrack: boolean;
  nextGate: number;
  phase: "ready" | "racing" | "paused" | "finished";
}>;

type TickPair = Readonly<{ before: SimState; now: SimState }>;

const lerpAngle = (a: number, b: number, t: number): number => {
  const d = ((((b - a) % 1024) + 1536) % 1024) - 512;
  return ((a + d * t) * Math.PI * 2) / 1024;
};

const pose = ({ before, now }: TickPair, t: number): Pose => ({
  x: (before.x + (now.x - before.x) * t) / SUBPIXEL,
  y: (before.y + (now.y - before.y) * t) / SUBPIXEL,
  angle: lerpAngle(before.heading, now.heading, t),
});

/** `blend` is 0..1 between the last two ticks. Pass a null ghost to hide it. */
export const raceFrame = (car: TickPair, ghost: TickPair | null, blend: number, phase: Frame["phase"]): Frame => ({
  car: pose(car, blend),
  ghost: ghost === null ? null : pose(ghost, blend),
  onTrack: car.now.onTrack,
  nextGate: car.now.nextGate,
  phase,
});
