import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { Result } from "effect";
import { parseReplayJson } from "../../packages/replay/replay.ts";
import { SUBPIXEL, simulate, type SimState } from "../../packages/sim/sim.ts";
import { formatTicks } from "../../packages/sim/time.ts";
import { TRACK } from "../../packages/sim/track.ts";
import { observe } from "./pilot.ts";

const DEFAULT_REPLAY = resolve(import.meta.dirname, "../../scenarios/apex-01-lap.json");

const describe = (state: SimState) => ({
  tick: state.tick,
  time: formatTicks(state.tick),
  x: state.x / SUBPIXEL,
  y: state.y / SUBPIXEL,
  headingDegrees: Math.round((state.heading * 360) / 1024),
  speedPxPerSecond: observe(state).speed,
  onTrack: state.onTrack,
  nextGate: state.nextGate,
  finished: state.finishTick !== null,
});

type Args = { path: string; tick: number | null; observe: boolean };

const parseArgs = (argv: readonly string[]): Args | string => {
  let path = DEFAULT_REPLAY;
  let tick: number | null = null;
  let observing = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? "";
    if (arg === "--tick") {
      const value = Number(argv[i + 1]);
      if (!/^\d+$/.test(argv[i + 1] ?? "") || !Number.isSafeInteger(value)) return "--tick needs a whole number of ticks";
      tick = value;
      i += 1;
    } else if (arg === "--observe") {
      observing = true;
    } else if (arg.startsWith("-")) {
      return `unknown option ${arg}`;
    } else {
      path = resolve(arg);
    }
  }
  if (observing && tick === null) return "--observe needs --tick";
  return { path, tick, observe: observing };
};

function fail(error: unknown): never {
  console.log(JSON.stringify({ ok: false, error }, null, 2));
  process.exit(1);
}

const args = parseArgs(process.argv.slice(2));
if (typeof args === "string") fail({ _tag: "UsageError", message: args });
const { path, tick } = args;

let text = "";
try {
  text = readFileSync(path, "utf8");
} catch {
  fail({ _tag: "ReadError", message: `cannot read ${basename(path)}` });
}

const parsed = parseReplayJson(text);
if (Result.isFailure(parsed)) fail(parsed.failure);
const { replay, lapTicks } = parsed.success;
if (args.observe && tick !== null) {
  // Observer mode shows only what a driver is shown at that tick, so it must not reveal the lap length either.
  if (tick > lapTicks) fail({ _tag: "UsageError", message: `tick ${tick} is not in the lap` });
  console.log(JSON.stringify({ ok: true, observation: observe(simulate(replay.masks, tick)) }, null, 2));
} else {
  if (tick !== null && tick > lapTicks) fail({ _tag: "UsageError", message: `last recorded tick is ${lapTicks}` });

  console.log(
    JSON.stringify(
      {
        ok: true,
        file: basename(path),
        version: replay.version,
        track: { id: TRACK.id, name: TRACK.name, gates: TRACK.gates.length },
        ticks: replay.masks.length,
        lapTicks,
        lapTime: formatTicks(lapTicks),
        splits: simulate(replay.masks).splits.map((at, i) => ({ gate: i + 1, tick: at, time: formatTicks(at) })),
        state: describe(simulate(replay.masks, tick ?? replay.masks.length)),
      },
      null,
      2,
    ),
  );
}
