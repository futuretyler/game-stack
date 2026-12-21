---
name: change-mechanic
description: Checks that a change to simulation behavior preserves agreement between live transitions and replay.
---

# Change a mechanic

1. Choose an initial state and a short sequence of actions. Use neutral test data. Identify an intermediate state that would expose an error.
2. Call the transition function once per action. Save the expected state at the chosen point and at the end.
3. Replay the same sequence with `simulate`. Compare both states. Change one action and verify that the check catches the first difference.
4. Add a failing regression test before changing the engine. Keep application rules in the caller.
5. Run `node --test --test-concurrency=1 tests/sim.test.ts`, then `pnpm check`. Report the inputs, observed results, and any change to existing behavior.
