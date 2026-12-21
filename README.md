# Game Stack

Game Stack is a TypeScript engine for deterministic simulation and replay. Your application supplies the state, the actions, and the rule that applies one action. The engine can reconstruct the state after any number of recorded actions. It has no runtime dependencies.

## Build

Use the Node.js version in [`.nvmrc`](.nvmrc) and the pnpm version in [`package.json`](package.json).

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs the type checker, linter, tests, and build. To rebuild just the JavaScript and type declarations in `dist/`, run `pnpm build`.

## Apply actions and replay them

Use the same [`Step`](packages/sim/sim.ts) function for live updates and replay. A step takes the current state and one action and returns the next state. It must leave both inputs unchanged.

```ts
import { simulate, type Step } from "game-stack"

const step: Step<number, number> = (state, delta) => state + delta
const initial = 10
const actions = [3, -2, 5]

const next = step(initial, 3)                          // 13
const checkpoint = simulate(step, initial, actions, 2) // 11
const final = simulate(step, initial, actions)         // 16
```

The fourth argument counts actions. Zero returns the initial state. Omit it to apply the whole sequence. Use an integer between zero and the sequence length. An invalid count throws `RangeError` before the first step. A missing array element throws `TypeError` when replay reaches it.

Your application decides when to call `step`. For turn-based play, apply one accepted move at a time. For real-time play, record the input at each fixed interval, including intervals with no input. If chance affects a result, store the seed in the state or record the outcome in the action.

Record the starting state and the actions that took effect. Validate external recordings against your rules and format version before replay. A recording can stop at any point. Your application decides what counts as a completed run.

## Optional interfaces

Import only what your application uses. The simulation runs without any of these modules.

| Import | Purpose |
| --- | --- |
| [`game-stack/agent`](packages/agent/decide.ts) | Ask a `Controller` to choose a named action. `createDecider` checks the reply and applies a deadline. |
| [`game-stack/agent/lines`](packages/agent/lines.ts) | Exchange one JSON message per line with an external process over Node.js streams. |
| [`game-stack/renderer`](packages/render/renderer.ts) | Define a `Renderer<View>` or a `RendererFactory<View, Host>` with your own view and display types. |

A controller can run locally or call your server. Give it only the actor's observation, legal choices, and request ID. Choose a fallback from those choices. When a reply fails, record the action that took effect. Discard pending results on restart. Keep credentials on the server.

Give the renderer a separate view of the state. Drawing a frame must never advance the simulation.

See the [engine vision](VISION.md), [behavior checks](SPEC.md), and [contribution guide](AGENTS.md).
