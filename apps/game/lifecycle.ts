import { setup } from "xstate";

/**
 * Race lifecycle. The simulation state lives in the game loop; this machine only
 * decides which phase the loop is in, so illegal moves (pausing on the grid,
 * finishing while paused) cannot happen.
 */
export const raceMachine = setup({
  types: {
    // SAFETY: XState uses this declaration only for event type inference.
    events: {} as
      | { type: "GO" }
      | { type: "PAUSE" }
      | { type: "RESUME" }
      | { type: "FINISH" }
      | { type: "RETRY" },
  },
}).createMachine({
  id: "race",
  initial: "ready",
  on: { RETRY: ".ready" },
  states: {
    ready: { on: { GO: "racing" } },
    racing: { on: { PAUSE: "paused", FINISH: "finished" } },
    paused: { on: { RESUME: "racing", PAUSE: "racing" } },
    finished: {},
  },
});
