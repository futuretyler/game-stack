# Game Stack

Drive a lap in the browser or let an agent set the pace. Race either recording as a ghost and inspect any moment from a terminal. The time trial runs locally without a model or an account.

## Start a game

1. On GitHub, choose **Use this template** and **Create a new repository**. Clone your new repository.
2. Use the Node.js version in [`.nvmrc`](.nvmrc). The [package manifest](package.json) pins pnpm. With Node.js 24 and Corepack installed, run `corepack enable pnpm` if you need the pnpm command.
3. Run the following commands from the root of your copy.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local address that Vite prints. No keys or cloud account are required.

## Drive a lap

Hold ↑ or W to start. Steer with ← and → or A and D. Use ↓ or S to brake and reverse. On a touch screen, use the pedals and arrows. Follow the orange gates from 1 to 7, then cross the finish line within three minutes.

Press P to pause, R to retry, G to show or hide the ghost, and M to toggle sound. By default the ghost drives the example lap until you set a best time. The browser saves your best lap on this device when storage is available. Select **Export best** to keep a copy.

## Race an agent

Generate a lap with the built-in driver and inspect it.

```sh
pnpm agent > rival.json
pnpm inspect rival.json
pnpm inspect rival.json --observe --tick 127
```

The steady driver matches the bundled ghost at 893 ticks (14.883 seconds). Before a race or after the finish, select **Load ghost** and choose `rival.json`. Your splits now compare against that lap. It cannot set your best time. **Clear ghost** restores your usual opponent.

## Write a controller

A controller chooses a pace at the start and after each gate. The local pilot steers and brakes until the next decision. The recording saves those controls, so the ghost can race without the controller.

Try braking earlier between gates 1 and 2. Run this example from the project root.

```sh
node --input-type=module > cautious.json <<'JS'
import { driveLap } from "./apps/tools/agent-lap.ts"
import { makeReplay, toReplayJson } from "./packages/replay/replay.ts"

const choose = ({ id, observation }) => ({
  id,
  action: observation.nextGate === 2 ? "cautious" : "steady"
})
const lap = await driveLap(choose, { timeoutMs: 1000 })
process.stdout.write(toReplayJson(makeReplay(lap.masks)))
JS
pnpm inspect cautious.json
```

Gate 1 stays at tick 127. Gate 2 moves from tick 224 to 247. The lap finishes at tick 917. Switch `cautious` to `push` to try braking later.

### Connect an external agent

Start `pnpm agent --stdio` from your controller. Read one line of JSON from standard output at a time. Each request gives the actor, the legal choices and the current observation. Speed is in pixels per second. Gate 0 means the finish line.

```json
{"id":"example:2","actor":"driver","choices":["steady","cautious","push"],"observation":{"tick":127,"nextGate":2,"speed":330,"onTrack":true}}
```

Write one reply line to standard input. Copy the exact request ID and choose one of the offered actions.

```json
{"id":"example:2","action":"cautious"}
```

The game clock stops while the controller decides. The default deadline is five seconds per choice. Use `--timeout-ms 15000` to allow 15 seconds. The first reply with the current ID counts. If its action is invalid or the deadline passes, the pilot uses `steady`. A late reply cannot answer the next request.

Save only the final output line as your replay. It contains the controls, with no request ID. Read the decisions and fallback reasons on standard error. Keep model calls and credentials in the external process. A controller running inside the game must yield control for a timer to interrupt its wait.

## Inspect a lap

Run the [recorded lap](scenarios/apex-01-lap.json) without a browser.

```sh
pnpm inspect
pnpm inspect scenarios/apex-01-lap.json --tick 127
```

The first command reports the lap time and checkpoint times. The second shows the car just as it passes the first checkpoint. The next gate is 2. A tick is one simulation step, or 1/60 of a second.

The full report includes later splits even when you select an earlier tick. Use `--observe` with `--tick` to see only the driver's view at that moment.

To inspect your own run, export your best lap in the game and pass the downloaded file to `pnpm inspect`. The tool recomputes the finish from the controls you used. It rejects incomplete laps and recordings for a different track or simulation version.

## Where the rules live

| To change | Start here |
| --- | --- |
| Acceleration, steering, and scoring | [Simulation step](packages/sim/sim.ts) |
| Circuit shape, starting position, and timing lines | [Track](packages/sim/track.ts) |
| Controls recorded at each tick | [Input values](packages/sim/input.ts) |
| Controller requests, reply checks and deadlines | [Decision function](packages/agent/decide.ts) |
| What the driver sees | [Pilot observation](apps/tools/pilot.ts) |
| When the driver can act and how its choices affect a lap | [Time trial controller](apps/tools/agent-lap.ts) |
| External controller protocol | [Command-line runner](apps/tools/agent.ts) |
| Accepted recordings and version checks | [Replay format](packages/replay/replay.ts) |
| Pause, resume, finish, and retry | [Race states](apps/game/lifecycle.ts) |
| Saved best lap | [Browser storage](apps/game/best-store.ts) |
| Command-line output | [Inspector](apps/tools/inspect.ts) |

## Make it yours

1. Replace [the vision](VISION.md) with the experience you want a player to have. Pick one action that makes the game worth playing.
2. Give that action a rule and a failure case in [the spec](SPEC.md). Save an input sequence that exercises it.
3. Change the game and the inspector together. Use [Change a mechanic](.agents/skills/change-mechanic/SKILL.md) to compare results.
4. Remove the racing example as you replace its behavior. Rename the package, page title, and storage key before starting another game on the same browser origin.
5. Run `pnpm check` for types, lint, tests, and a production build. Run `pnpm exec vite preview` to play the build in `dist/`.

For a game with several characters, call `createDecider` with a controller and a deadline. At each turn, pass the actor, its legal choices, a legal fallback and an observation built from plain data. For example, a card player can see their own hand and the cards on the table. If passing is legal, it can be the fallback. Apply the returned action through the game rules and record it for replay.

To try a game without sound, remove [the sound folder](apps/game/sound-cartridge/) and run `pnpm check`. Play the build and confirm the sound button is gone. Your replay should still give the same time and checkpoint results.

When you change the driving rules, inspect the new behavior before replacing the example lap. Run `node apps/tools/record-lap.ts` to drive the course again with the scripted driver. Review the new times against [the expected splits](tests/inspect.test.ts).

[Agent instructions](AGENTS.md) explain what to check before handing off a change. The template borrows its design principles from [Rat Stack](https://ratstack.sh/).
