# Working on Game Stack

Read the [vision](VISION.md) and [behavior checks](SPEC.md) before changing the engine.

## Keep the simulation portable

- Keep application rules, assets, and file formats outside the engine. Use neutral data in tests.
- Use the same pure step for live updates and replay. Pass in everything that affects the result.
- Keep clocks, storage, rendering, and controller calls outside [the simulation](packages/sim/sim.ts).
- Validate external data where it enters the application. Give controllers only the observations and actions available to their actor.
- Keep optional interfaces in separate package entry points. A simulation consumer must need no browser or Node.js types.

## Check a change

Use the Node.js version in [`.nvmrc`](.nvmrc) and the pnpm version in [`package.json`](package.json). Run `pnpm install --frozen-lockfile`, then `pnpm check`.

For a change to state transitions or replay, follow [Change a mechanic](.agents/skills/change-mechanic/SKILL.md). When changing a public export, import it from the built package and check the result. When removing a feature, check that remaining behavior still works and that the removed behavior is absent.
