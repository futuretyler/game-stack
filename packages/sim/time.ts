import { TICK_RATE } from "./sim.ts";

/** "m:ss.mmm" for a whole number of ticks. */
export const formatTicks = (ticks: number): string => {
  const ms = Math.round((ticks * 1000) / TICK_RATE);
  const seconds = ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
  return `${Math.floor(ms / 60000)}:${seconds}`;
};

/** "+0.217" or "-0.105" seconds between two tick counts. */
export const formatDelta = (ticks: number): string =>
  `${ticks > 0 ? "+" : ticks < 0 ? "-" : "±"}${(Math.round((Math.abs(ticks) * 1000) / TICK_RATE) / 1000).toFixed(3)}`;
