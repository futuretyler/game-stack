import { Result, Schema } from "effect";
import { MAX_MASK } from "../sim/input.ts";
import { MAX_TICKS, simulate } from "../sim/sim.ts";
import { TRACK } from "../sim/track.ts";

export const REPLAY_VERSION = 1;

const Mask = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: MAX_MASK }));

const ReplaySchema = Schema.Struct({
  version: Schema.Literal(REPLAY_VERSION),
  trackId: Schema.Literal(TRACK.id),
  masks: Schema.Array(Mask).check(Schema.isMinLength(1), Schema.isMaxLength(MAX_TICKS)),
});

/** Read version and track before the full shape, so a future format is "unsupported", not "malformed". */
const Header = Schema.Struct({ version: Schema.Unknown, trackId: Schema.Unknown });

export type Replay = typeof ReplaySchema.Type;

/** A replay that the simulation drove to the finish line on its last tick. */
export type FinishedReplay = Readonly<{ replay: Replay; lapTicks: number }>;

export type ReplayError =
  | Readonly<{ _tag: "MalformedReplay"; message: string }>
  | Readonly<{ _tag: "UnsupportedReplay"; message: string }>
  | Readonly<{ _tag: "UnfinishedReplay"; message: string }>;

const decodeHeader = Schema.decodeUnknownResult(Header);
const decodeReplay = Schema.decodeUnknownResult(ReplaySchema);

export const parseReplay = (input: unknown): Result.Result<FinishedReplay, ReplayError> => {
  const header = decodeHeader(input);
  if (Result.isFailure(header)) return Result.fail({ _tag: "MalformedReplay", message: "expected a replay with a version and trackId" });
  if (header.success.version !== REPLAY_VERSION || header.success.trackId !== TRACK.id) {
    return Result.fail({
      _tag: "UnsupportedReplay",
      message: `expected version ${REPLAY_VERSION} on track ${TRACK.id}`,
    });
  }
  const decoded = decodeReplay(input);
  if (Result.isFailure(decoded)) return Result.fail({ _tag: "MalformedReplay", message: `expected 1 to ${MAX_TICKS} input masks from 0 to ${MAX_MASK}` });

  const replay = decoded.success;
  const end = simulate(replay.masks);
  if (end.finishTick === null) {
    return Result.fail({ _tag: "UnfinishedReplay", message: `no finish after ${replay.masks.length} ticks` });
  }
  if (end.finishTick !== replay.masks.length) {
    // A canonical replay ends on its finish tick; trailing input would make two files mean one lap.
    return Result.fail({ _tag: "UnfinishedReplay", message: `input continues ${replay.masks.length - end.finishTick} ticks past the finish` });
  }
  return Result.succeed({ replay, lapTicks: end.finishTick });
};

export const parseReplayJson = (text: string): Result.Result<FinishedReplay, ReplayError> => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return Result.fail({ _tag: "MalformedReplay", message: "invalid JSON" });
  }
  return parseReplay(raw);
};

export const makeReplay = (masks: readonly number[]): Replay => ({
  version: REPLAY_VERSION,
  trackId: TRACK.id,
  masks: [...masks],
});

export const toReplayJson = (replay: Replay): string => `${JSON.stringify(replay)}\n`;
