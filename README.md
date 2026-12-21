# Game Stack

Start a browser game with a playable time trial. Finish a lap, race the ghost of your best run, then inspect the same recording from a terminal.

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

Press P to pause, R to retry, G to show or hide the ghost, and M to toggle sound. The first ghost drives the example lap. Once you finish, it drives your best lap. The browser saves that lap on this device when storage is available. Select **Export best** to keep a copy.

## Inspect a lap

Run the [recorded lap](scenarios/apex-01-lap.json) without a browser.

```sh
pnpm inspect
pnpm inspect scenarios/apex-01-lap.json --tick 127
```

The first command reports the lap time and checkpoint times. The second shows the car just as it passes the first checkpoint. The next gate is 2. A tick is one simulation step, or 1/60 of a second.

To inspect your own run, export your best lap in the game and pass the downloaded file to `pnpm inspect`. The tool recomputes the finish from the controls you used. It rejects incomplete laps and recordings for a different track or simulation version.

## Where the rules live

| To change | Start here |
| --- | --- |
| Acceleration, steering, and scoring | [Simulation step](packages/sim/sim.ts) |
| Circuit shape, starting position, and timing lines | [Track](packages/sim/track.ts) |
| Controls recorded at each tick | [Input values](packages/sim/input.ts) |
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

To try a game without sound, remove [the sound folder](apps/game/sound-cartridge/) and run `pnpm check`. Play the build and confirm the sound button is gone. Your replay should still give the same time and checkpoint results.

When you change the driving rules, inspect the new behavior before replacing the example lap. Run `node apps/tools/record-lap.ts` to drive the course again with the scripted driver. Review the new times against [the expected splits](tests/inspect.test.ts).

[Agent instructions](AGENTS.md) explain what to check before handing off a change. The template borrows its design principles from [Rat Stack](https://ratstack.sh/).
