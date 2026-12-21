import { writeFileSync } from "node:fs";
import { Result } from "effect";
import { makeReplay, parseReplay, toReplayJson } from "../../packages/replay/replay.ts";
import { recordPilotLap } from "./pilot.ts";

const BRAKE_AHEAD = 90;

const out = new URL("../../scenarios/apex-01-lap.json", import.meta.url);
const { masks } = recordPilotLap(BRAKE_AHEAD);
const parsed = parseReplay(makeReplay(masks));
if (Result.isFailure(parsed)) {
  console.error(`pilot did not finish: ${parsed.failure.message}`);
  process.exit(1);
}
writeFileSync(out, toReplayJson(parsed.success.replay));
console.log(`wrote ${out.pathname}: ${parsed.success.lapTicks} ticks`);
