import { Result } from "effect";
import { parseReplayJson, toReplayJson, type FinishedReplay, type Replay } from "../../packages/replay/replay.ts";
import { TRACK } from "../../packages/sim/track.ts";

export type BestStore = Pick<Storage, "getItem" | "setItem">;

const KEY = `${TRACK.id}:best-replay`;

export type LoadedBest = Readonly<{ best: FinishedReplay | null; problem: string | null }>;

/** Read the saved best lap. Storage faults and bad data are reported, never thrown: play goes on. */
export const loadBest = (store: BestStore | null): LoadedBest => {
  if (store === null) return { best: null, problem: "storage unavailable: best laps last this visit only" };
  let text: string | null;
  try {
    text = store.getItem(KEY);
  } catch {
    return { best: null, problem: "storage unreadable: best laps last this visit only" };
  }
  if (text === null) return { best: null, problem: null };
  const parsed = parseReplayJson(text);
  if (Result.isFailure(parsed)) return { best: null, problem: `saved best ignored (${parsed.failure._tag})` };
  return { best: parsed.success, problem: null };
};

export const saveBest = (store: BestStore | null, replay: Replay): boolean => {
  if (store === null) return false;
  try {
    // A different tab may have saved a faster lap since this race started.
    const text = store.getItem(KEY);
    if (text !== null) {
      const saved = parseReplayJson(text);
      if (Result.isSuccess(saved) && saved.success.lapTicks <= replay.masks.length) return false;
    }
    store.setItem(KEY, toReplayJson(replay));
    return true;
  } catch {
    return false;
  }
};

/** localStorage itself can throw on access (privacy modes, sandboxed frames). */
export const openBrowserStore = (): BestStore | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};
