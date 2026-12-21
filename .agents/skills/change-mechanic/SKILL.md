---
name: change-mechanic
description: Changes or tunes a gameplay rule and compares a recorded run before and after the change. Use for handling, timing, scoring, and replay regressions.
---

# Change a mechanic

1. Pick a player action and an observable result. For a steering change, compare the car's position at the exit of the first bend. Name what must stay the same.
2. Run `pnpm inspect` and save the result outside the source tree. For a reported bug, use the player's exported run when available. Keep personal recordings out of version control.
3. Reproduce the behavior through the game's normal input path. Add one focused check that fails for the intended reason. Check the inputs first if the failure occurs before the mechanic runs.
4. Change the rule in the simulation. Run the same input again. Compare the first meaningful difference and check the behavior that must stay the same. Never replace an expected result just to make the check pass.
5. If old recordings no longer mean the same thing, change the replay version or add a tested migration. Keep an example of the old format for the compatibility check.
6. Run `pnpm check`. Play the changed mechanic in the browser and retry the run. Record the result, the check that caught the old behavior, and any judgment that needs a player.

Example request: Make the car turn tighter at low speed while keeping its top speed. Compare a slow bend and a straight with the same inputs before and after.
