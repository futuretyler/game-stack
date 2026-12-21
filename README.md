# Game Stack

Game Stack is a TypeScript template for building browser games. You write the rules once. The browser, tests, and replay tools all use those rules.

Build for human players, add scripted characters, or let an agent choose a move. Your game decides which actions are legal and what happens next. The template runs locally without a model or account.

## Start a project

On GitHub, select **Use this template** and **Create a new repository**. Clone your copy and open its root directory. Use the Node.js version in [`.nvmrc`](.nvmrc) and the pnpm version in [`package.json`](package.json).

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the address Vite prints. The included time trial shows how the parts fit together.

## Build your first mechanic

Start with one action a player can take. Describe what the player should experience in [VISION.md](VISION.md). In [SPEC.md](SPEC.md), write down when the action succeeds, when it fails, and how to tell the difference.

Choose how time advances. A puzzle can advance one move at a time. An action game can advance at a fixed rate and record the controls at each step. Keep the clock, drawing, and network calls outside the rules.

## Adapt the template

The sample game defines its own world, actions, and replay format. Change these together so you can play and inspect the same move.

| Part | How it works | What to change for your game |
| --- | --- | --- |
| [Rules](packages/sim/sim.ts) | The same state and action always produce the same next state. | Define the world, [actions](packages/sim/input.ts), and win or loss conditions. |
| [Browser game](apps/game/main.ts) | [Keyboard and touch input](apps/game/input.ts) become actions. [PixiJS](apps/game/render.ts) draws the result. | Replace the controls, scenes, and [optional sound effects](apps/game/sound-cartridge/). |
| [Game phases](apps/game/lifecycle.ts) | XState controls when play can start, pause, or end. | Choose the phases and transitions your game needs. |
| [Replay](packages/replay/replay.ts) | Effect validates recordings before the game uses them. | Define the starting conditions, recorded actions, and format version. |
| [Inspector](apps/tools/inspect.ts) | A terminal command runs the same rules without a browser. | Report the state and outcomes that matter to your players. |

Give your game its own [package name](package.json) and [page title](apps/game/index.html). If two games share a browser origin, use a different [storage key](apps/game/best-store.ts) for each game to keep their saves separate.

## Choose a renderer

The game builds a [frame](apps/game/frame.ts) with only the values needed to draw the scene. A [renderer](apps/game/renderer.ts) attaches to a page element and draws each frame. The game owns the clock and advances the rules.

The sample selects [PixiJS](apps/game/render.ts) with one import in [the browser entry point](apps/game/main.ts). To use Rive, write an adapter that loads your artwork and maps frame values to animation inputs. Select that adapter at the same import. The template includes no Rive runtime or artwork.

## Let an agent play (optional)

A controller chooses an action for a character. You choose when to ask. An agent can pick a destination while the game handles each step of the walk.

Choose where decisions run at the start of a game. Your game supplies the setting and the functions that implement [`Controller`](packages/agent/decide.ts).

- **Local** runs a script or calls a model on the player's device. Start here to keep play offline.
- **Cloud** sends the request to your game server. Keep provider credentials on the server. Pass the controller's `signal` to `fetch` so a timeout or cancellation stops the request.

Create an `AbortController` for each attempt and set a deadline in milliseconds. For each decision, identify the character (`actor`) and share only what it knows (`observation`). List the legal actions in `choices` and pick one of them as the `fallback`.

```ts
const controller = useCloud ? serverController : localController
const attempt = new AbortController()
const decide = createDecider(controller, { timeoutMs, signal: attempt.signal })

const decision = await decide({ actor, observation, choices, fallback })
if (!attempt.signal.aborted) applyAction(decision.action)
```

The controller replies with the request `id` and one `action`. If the reply is late or invalid, `decision.action` holds the safe choice and `decision.fallback` explains why. The game stays with the selected controller.

Call `attempt.abort()` before restarting. The guard discards the old result, including any fallback. If play continues while the controller thinks, check that the move is still legal. Record only the action that took effect so replay works with the controller disconnected.

An external process can handle either option. [`lineController`](packages/agent/lines.ts) exchanges one JSON message per line over standard input and output. To use T3 Code, supply a process that sends each request to a thread and returns its matching reply. The template includes a scripted controller and the message format. You supply any model, server, or T3 integration.

## Check your changes

Save a short run in [`scenarios/`](scenarios/). Write a [test](tests/replay.test.ts) that checks the result after replay. Change one input and confirm the test catches the difference.

Run `pnpm check` for type checks, lint, tests, and a production build. Then run `pnpm exec vite preview` and play the build to check how the controls feel.

Follow [Change a mechanic](.agents/skills/change-mechanic/SKILL.md) to compare recordings before and after a change. [AGENTS.md](AGENTS.md) gives coding agents the same workflow.

<details>
<summary>Try the included time trial</summary>

Hold ↑ or W to start. Steer with ← and → or A and D. Brake or reverse with ↓ or S. On touch screens, use the arrows and pedals. Pass all seven gates in order and cross the finish within three minutes.

Use P to pause, R to retry, G to show or hide the ghost, and M to toggle sound. **Export best** saves your fastest lap to a file.

In a second terminal, compare the full report with the driver's view at the first gate.

```sh
pnpm inspect --tick 127
pnpm inspect --observe --tick 127
```

The driver sees the current step, speed, track status, and next gate. Only the full report shows later checkpoint times.

`pnpm agent > rival.json` reproduces the [reference lap](scenarios/apex-01-lap.json) with a scripted driver. To change its pace, adapt the [controller example](tests/agent.test.ts) or connect a process with `pnpm agent --stdio`.

Run `pnpm agent --help` for the message format. In `--stdio` mode, save only the final output line as the replay after a successful exit.

Before a race or after the finish, select **Load ghost** to race a recording. It leaves your personal best intact. **Clear ghost** restores your usual opponent.

</details>

Game Stack draws on [Rat Stack](https://ratstack.sh/).
