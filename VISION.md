# Game Stack vision

A developer can stop at any action, reconstruct the state that led to it, and try a different action. The result depends on the starting state, the rules, and the actions that took effect.

## What belongs in the engine

- Use one transition function for live updates and replay. Let the application decide when to advance and when to stop.
- Keep the simulation independent of clocks, input devices, storage, rendering, and external services.
- Let an application choose its own state and actions. Require no shared world model or file format.
- Give each controller only the information and choices available to its actor. Local and remote controllers follow the same rules.
- Let the application decide which actions to accept. Discard decisions that belong to an earlier state or run.
- Record accepted actions in order. A saved run must replay without contacting the original controller.
- Let the display draw at its own pace. Drawing or skipping a frame cannot change the outcome.
- Make optional features removable. Check that the remaining behavior still works and that the removed feature can no longer act.

The [behavior checks](SPEC.md) turn these goals into tests. Game Stack draws on [Rat Stack's vision](https://ratstack.sh/VISION.md) and [specification](https://github.com/joelhooks/rat-stack/blob/main/SPEC.md).
