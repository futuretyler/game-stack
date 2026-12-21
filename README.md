# Game Stack

Game Stack is a composable, agent-native game engine for TypeScript. You supply the rules, renderer, controllers, and storage. The seven primitives have no runtime dependencies. An [optional Effect runtime](#run-a-controller-with-effect) manages agent services across turns.

A human, a script, or an AI agent can control the same actor. Each controller gets the actor's view and a list of legal choices. You can also run a simulation without a controller or a display.

For games that keep running after players leave, [host a persistent world](#host-a-persistent-world). The optional Alchemy package can also host recordings on their own.

## Choose who applies actions

Give one system the final say over game state.

| How you use Game Stack | Who applies actions? | What you connect |
| --- | --- | --- |
| As the game engine | A Game Stack session calls your `step` function. | Supply the rules. Add a controller, a renderer, or a recorder as needed. |
| As an agent harness | Your existing engine checks proposals against the current world and applies legal actions. | Connect observation and decision. If you want a recording, log only actions the engine confirms. |

For example, use [Rive data binding](https://rive.app/docs/runtimes/web/data-binding) to draw a view of a Game Stack session. If you [build the whole game in Rive](https://rive.app/games), your app can ask Game Stack for a decision and send the proposal back to Rive.

See [suggested integrations](#suggested-integrations) for other ways to connect the parts.

## Choose the parts you need

Import any of the seven primitives on its own. The package root exports only the simulation.

| Primitive | Import | What it does |
| --- | --- | --- |
| Simulation | [`game-stack`](packages/sim/sim.ts) | `simulate` replays any prefix of an action sequence. |
| Observation | [`game-stack/observation`](packages/observation/observe.ts) | `createObserver` builds one actor's view and lists choices from that view. |
| Decision | [`game-stack/agent`](packages/agent/decide.ts) | `decideFor` asks a controller to choose an offered action by name. |
| Recording | [`game-stack/recording`](packages/recording/record.ts) | `createRecorder` copies the starting state and the actions that took effect. |
| Lifecycle | [`game-stack/lifecycle`](packages/lifecycle/session.ts) | `createSession` applies actions, pauses, resumes, finishes, and resets a run. |
| Presentation | [`game-stack/renderer`](packages/render/renderer.ts) | `createPresenter` draws a copy of the view you select. |
| Persistence | [`game-stack/persistence`](packages/persistence/persistence.ts) | `createPersistence` saves and loads checked data through your storage adapter. |

## Build

The TypeScript compiler builds the package. Oxlint checks the source, and Node.js runs the tests. Use the Node.js version in [`.nvmrc`](.nvmrc) and the pnpm version in [`package.json`](package.json).

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` checks types, runs the linter and tests, builds the engine, then tests the public imports. Run `pnpm build` to rebuild just the JavaScript modules and type declarations in `dist/`.

Game Stack borrows [Rat Stack's approach to removable parts](VISION.md#independent-parts). The development install includes Effect to build and test the optional runtime. A game can use all seven primitives without installing Effect or Alchemy.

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

## Ask an actor for a decision

Your application supplies the rules for what an actor can see. Pass a pure projection to `createObserver`. It receives the state and actor, and returns the visible facts or `null`. The second function gets only those facts. Include anything it needs to determine legal choices.

This example uses a Game Stack session. `Action` is a union of string names. Your application defines `State`, the rule functions, the controller, a fallback action, and a timeout in milliseconds. Give the session and its recorder the same immutable starting state.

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

A `Controller` returns a reply with the request `id` and a chosen `action` name. If actions carry data, map each name to the action your step accepts.

### Run a controller with Effect

Use [`game-stack/agent/effect`](packages/agent/effect.ts) when a controller shares a service across turns, such as a connection to an agent process. For a plain function or a promise, call `decideFor` directly.

Run `pnpm add effect@^4.2.1` in the application. Create one runtime for the game loop. Keep the loop inside `Effect.scoped` so the runtime stays open until play ends.

The application supplies three parts.

- `choose` takes a `DecisionRequest` and returns an Effect with the controller's reply.
- `provider` is an Effect layer that opens and closes the services `choose` needs.
- `runGame` runs the loop until the game ends or the signal tells it to stop. It returns a promise.

```ts
import { Effect } from "effect"
import { createEffectRuntime } from "game-stack/agent/effect"

const play = Effect.gen(function* () {
	const runtime = yield* createEffectRuntime(choose)
	yield* Effect.promise((signal) => runGame(runtime.decide, { signal }))
})

await Effect.runPromise(play.pipe(Effect.scoped, Effect.provide(provider)))
```

Inside the loop, call `await decide({ actor, offer, fallback, timeoutMs, signal })` with the same options as `decideFor`. Pass the original session signal to `session.apply`. Only the game applies a decision.

Each turn has its own scope. A timeout interrupts the request and selects the fallback. If the controller stops on its own, the fallback reason is `unavailable`. Cancelling the turn or closing the runtime returns `null`. Pass the signal from `Effect.tryPromise` to any external call that supports cancellation.

## Draw, save, and restore

Use `createPresenter(renderer, projectFrame)` to get a draw function. Pass it `session.state` whenever the display needs a frame. If drawing is asynchronous, await the result. A `RendererFactory` can mount a renderer on a host such as a canvas. The display and the actor can use different views.

Use plain data for views, choices, and recordings. The engine uses `structuredClone` to copy them. Avoid functions, class instances, and shared memory.

Take a `recorder.snapshot()` before `session.reset()` to keep the previous run. The snapshot contains `initial` and `actions`. The session appends each accepted action for you. If you run without a session, call `recorder.append(action)` after each successful step.

To save a snapshot, pass a text store and a codec to `createPersistence(store, codec)`. The store reads and writes text. The codec converts a value to text and checks its format, version, and contents on decode. Use one instance per save slot to keep operations in order.

- `save(snapshot)` returns `saved`, `invalid`, or `unconfirmed` in its `status` field. Check storage before retrying an unconfirmed write. It may have succeeded.
- `load()` returns `loaded`, `missing`, `invalid`, or `unavailable`. Only a loaded result has a `value`. For a saved Game Stack recording, run `simulate(step, value.initial, value.actions)` before replacing the active state.

## Host a persistent world

Choose who owns the next move. For a local game, the session runs on the device. For a persistent world, a server runs the same `step` function. Players submit actions against the world revision they last saw.

The [optional hosting package](infra/README.md) uses Alchemy to configure private Cloudflare Workers. Choose the capabilities your game needs.

- **Cloud recordings** let a player resume on a different device. The server connects `createPersistence` to Cloudflare R2 through [`recordingStore`](infra/store.ts). The game still defines the file format.
- **Persistent worlds** can take turns with no players connected. Each [world](infra/cloudflare/world.ts) has its own Durable Object, a Cloudflare service that stores state and wakes on a schedule. The game chooses when to wake, which action to propose, and when to stop.

If a player moves while an agent decides, the world discards the outdated proposal. A reconnecting player reads the current revision from the server. A replay uses the accepted actions and needs no agent or cloud connection.

The engine build does not install Alchemy. See [local checks and setup](infra/README.md#check-the-host-locally) to try the hosting package without a Cloudflare account.

## Suggested integrations

A port is an interface such as `Controller` or `Renderer`. An adapter connects that interface to a particular tool. The options below are starting points for your own adapters.

| What you want to connect | Where it fits | Options to explore |
| --- | --- | --- |
| Human input | `Controller` | Keyboard, mouse, touchscreen, gamepad |
| Scripted decisions | `Controller` | Scripts, behavior trees, state machines |
| Local models | `Controller` | Ollama, LM Studio |
| Hosted models | `Controller` through your server | OpenAI, Anthropic, Google Gemini |
| Agent frameworks | `Controller` | OpenAI Agents SDK, Vercel AI SDK, LangGraph |
| Development agents and playtests | A custom bridge to `Controller` | T3 Code, Codex CLI, Claude Code |
| Animation and 2D graphics | `Renderer` | Rive, Lottie, Canvas, PixiJS, Phaser |
| 3D graphics | `Renderer` | Three.js, Babylon.js |
| Interfaces and text | `Renderer` | HTML, React, Svelte, Vue, a terminal |
| Another game engine | An adapter in your application | Rive, Unity, Unreal Engine, Godot |
| JavaScript inside a game engine | A runtime that loads your compiled rules | [PuerTS for Unity](https://puerts.github.io/en/docs/puerts/unity/knowjs/typescript/), [GodotJS for Godot](https://github.com/godotjs/GodotJS) |
| Local saves | `Store` and `Codec` | In-memory map, `localStorage`, IndexedDB, files, SQLite |
| Remote saves | `Store` and `Codec` through your server | PostgreSQL, Supabase, Firebase, DynamoDB, Amazon S3, Cloudflare R2 |
| Browser or desktop sessions | The host calls the session methods | Browser event loop, Web Workers, Electron, Tauri |
| Server sessions | The host calls the session methods | Node.js, Bun, Deno, Cloudflare Durable Objects, Colyseus |

For Node.js streams, import `lineController` from [`game-stack/agent/lines`](packages/agent/lines.ts). This built-in adapter exchanges one JSON message per line. If a tool uses a different protocol, translate the messages in your adapter. Keep credentials on the server.

### Reuse rules across engines

If Game Stack owns the simulation, compile your TypeScript rules to JavaScript. Run them inside a compatible host or on a server. Each engine needs an adapter to turn input into actions and state into updates for its scene. The build produces no C# or GDScript.

If another engine owns the world, connect its events to your TypeScript code. Cancel outdated requests and send each proposal back for a final check. An action log alone cannot reproduce an external engine's physics, timing, or other inputs. See the [checks for external engines](SPEC.md#external-engines).

See the [engine vision](VISION.md), [behavior checks](SPEC.md), and [contribution guide](AGENTS.md).
