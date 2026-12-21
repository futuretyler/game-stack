# Game Stack

Game Stack is a TypeScript game engine with no runtime dependencies. You supply the state, actions, and rules. The engine can replay each action, ask a local or remote controller for a decision, and restore a saved run. Each feature outside simulation is optional.

## Build

Use the Node.js version in [`.nvmrc`](.nvmrc) and the pnpm version in [`package.json`](package.json).

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` checks types, runs the linter and tests, builds the engine, then tests the public imports. To rebuild just the JavaScript and type declarations in `dist/`, run `pnpm build`.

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

## Choose the parts you need

| Primitive | Import | What it does |
| --- | --- | --- |
| Simulation | [`game-stack`](packages/sim/sim.ts) | `simulate` replays any prefix of an action sequence. |
| Observation | [`game-stack/observation`](packages/observation/observe.ts) | `createObserver` builds one actor's view and lists choices from that view. |
| Decision | [`game-stack/agent`](packages/agent/decide.ts) | `decideFor` asks a controller to choose an offered action by name. |
| Recording | [`game-stack/recording`](packages/recording/record.ts) | `createRecorder` copies the starting state and the actions that took effect. |
| Lifecycle | [`game-stack/lifecycle`](packages/lifecycle/session.ts) | `createSession` applies actions, pauses, resumes, finishes, and resets a run. |
| Presentation | [`game-stack/renderer`](packages/render/renderer.ts) | `createPresenter` draws a copy of the view you select. |
| Persistence | [`game-stack/persistence`](packages/persistence/persistence.ts) | `createPersistence` saves and loads checked data through your storage adapter. |

## Ask an actor for a decision

Your application supplies the rules for what an actor can see. Pass a pure projection to `createObserver`. It receives the state and actor, and returns the visible facts or `null`. The second function gets only those facts. Include anything it needs to determine legal choices.

Here `Action` is a union of string names. Your application defines `State`, the rule functions, the controller, a fallback action, and a timeout in milliseconds. Give the session and its recorder the same immutable starting state.

```ts
import { createObserver } from "game-stack/observation"
import { decideFor } from "game-stack/agent"
import { createRecorder } from "game-stack/recording"
import { createSession } from "game-stack/lifecycle"

const observe = createObserver(project, choices)
const recorder = createRecorder<State, Action>(initial)
const session = createSession(step, initial, recorder)

async function advance(actor: string) {
  const signal = session.signal
  const offer = observe(session.state, actor)
  const decision = await decideFor(controller, {
    actor, offer, fallback, timeoutMs, signal,
  })
  if (decision) session.apply(decision.action, signal)
}
```

Choose a fallback from the offered actions. A timeout or invalid reply selects it. A missing view, an empty list, or cancellation returns `null`. Capture the signal before asking and pass it back when applying the reply. A pause, reset, finish, or intervening action makes the old signal invalid, even after resume.

Use a local function or a server as the `Controller`. For a process that reads and writes one JSON message per line, use [`game-stack/agent/lines`](packages/agent/lines.ts) with Node.js streams. Keep credentials on the server. If actions carry data, map each name to the action your step accepts.

## Draw, save, and restore

Use `createPresenter(renderer, projectFrame)` to get a draw function. Pass it `session.state` whenever the display needs a frame. If drawing is asynchronous, await the result. A `RendererFactory` can mount a renderer on a host such as a canvas. The display and the actor can use different views.

Use plain data for views, choices, and recordings. The engine uses `structuredClone` to copy them. Avoid functions, class instances, and shared memory.

Take a `recorder.snapshot()` before `session.reset()` to keep the previous run. The snapshot contains `initial` and `actions`. The session appends each accepted action for you. If you run without a session, call `recorder.append(action)` after each successful step.

To save a snapshot, pass a text store and a codec to `createPersistence(store, codec)`. The store reads and writes text. The codec converts a value to text and checks its format, version, and contents on decode. Use one instance per save slot to keep operations in order.

- `save(snapshot)` returns `saved`, `invalid`, or `unconfirmed` in its `status` field. Check storage before retrying an unconfirmed write. It may have succeeded.
- `load()` returns `loaded`, `missing`, `invalid`, or `unavailable`. Only a loaded result has a `value`. Replay it with `simulate(step, value.initial, value.actions)` before replacing the active state.

See the [engine vision](VISION.md), [behavior checks](SPEC.md), and [contribution guide](AGENTS.md).
