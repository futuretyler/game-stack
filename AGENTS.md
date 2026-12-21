# Working on Game Stack

Read [the game vision](VISION.md) and [the behavior checks](SPEC.md) before changing a rule. Keep this file specific to the game in this repository.

## Make a change

- Use the Node version in `.nvmrc` and the pnpm version in `package.json`. Install with `pnpm install --frozen-lockfile`.
- Start the game with `pnpm dev`. Run `pnpm inspect` for the recorded example.
- For a gameplay change, follow [Change a mechanic](.agents/skills/change-mechanic/SKILL.md).
- Keep clocks, rendering, storage, and browser input outside the simulation. Pass an action into the same simulation step used by replay.
- Parse files and saved data at the boundary. A corrupt recording must never prevent a new game.
- Before adding a shared package, identify the second caller or the failure it isolates.

## Check the result

Run `pnpm check`. For player-facing changes, also play the built game with the affected controls. Report the input, the observed result, and what still needs a human decision. A passing replay cannot tell you whether steering feels right.
