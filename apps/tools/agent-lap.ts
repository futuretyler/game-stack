import { createDecider, type Controller, type Decision } from "../../packages/agent/decide.ts";
import { MAX_TICKS, initialState, step, type SimState } from "../../packages/sim/sim.ts";
import { observe, pilotMask, type Telemetry } from "./pilot.ts";

/** Each pace is the pilot's `brakeAhead`. Steady is the value that recorded the reference lap. */
export const PACES = Object.freeze({ steady: 90, cautious: 60, push: 120 });
/** A pace lasts until the next gate or the finish line. */
export type Pace = keyof typeof PACES;
// SAFETY: PACES is a frozen literal with exactly these string keys.
const CHOICES = Object.keys(PACES) as Pace[];
/** Applied when a controller is late, wrong, or unavailable. */
export const SAFE_PACE: Pace = "steady";

const racing = (state: SimState): boolean => state.finishTick === null && state.tick < MAX_TICKS;

/**
 * Drive one lap: before the start and after each gate, ask the controller for a pace, then let the
 * scripted pilot steer every tick until the next gate. Only `step` changes the state.
 */
export const driveLap = async (
  controller: Controller<Telemetry, Pace>,
  options: Readonly<{ timeoutMs: number; signal?: AbortSignal }>,
): Promise<{ masks: number[]; decisions: Decision<Pace>[]; state: SimState }> => {
  const decide = createDecider(controller, options);
  const masks: number[] = [];
  const decisions: Decision<Pace>[] = [];
  let state = initialState();
  while (racing(state)) {
    const decision = await decide({ actor: "driver", choices: CHOICES, fallback: SAFE_PACE, observation: observe(state) });
    options.signal?.throwIfAborted();
    decisions.push(decision);
    const gate = state.nextGate;
    while (racing(state) && state.nextGate === gate) {
      const mask = pilotMask(state, PACES[decision.action]);
      masks.push(mask);
      state = step(state, mask);
    }
  }
  return { masks, decisions, state };
};
