# Game Stack behavior

## Simulation

For a fixed initial state and ordered actions, `simulate` must reach the same state as repeated live calls to `step`. Check intermediate states as well as the final state. Change an action that matters and verify the first difference.

- A count of zero returns the initial state without calling `step`. An empty sequence has the same effect.
- A count of `n` applies exactly the first `n` actions in order. Omitting the count applies all actions.
- A fractional, nonfinite, negative, or oversized count throws `RangeError` before any step runs.
- A gap in the requested sequence throws `TypeError` at the missing index. Later actions have no effect on an earlier checkpoint.
- The caller supplies a deterministic step that leaves its inputs unchanged. Replay must work without a clock, display, controller, or storage device.

Applications validate external files, rule versions, and actions before simulation. They decide whether a result qualifies for a reward or a save. Inspection must work on an incomplete sequence.

## Controllers

A controller receives a request ID, an actor, a list of legal action names, and an observation. The application selects the observation and a fallback action. The controller must not receive the fallback, future actions, or private information about other actors.

A matching reply can select one offered action. A late, stale, invalid, or unavailable reply must produce the fallback and a reason. Cancellation stops the wait. The application must discard the result of a cancelled attempt.

For a stream connection, send duplicate, malformed, oversized, and unrelated lines before a valid reply. Only the first matching reply can answer an open request. Closing the input must release a pending request.

## Rendering

A renderer receives a read-only view that the application prepares. Draw it twice, skip a draw, and run with no renderer. The same accepted actions must produce the same states in every case.

## Isolation

Build and run the simulation without the optional modules. Check that the package entry point needs no host library. A forbidden import or clock read in simulation code must fail the [boundary test](tests/fence.test.ts).

When removing an optional feature, verify both outcomes. The remaining entry points still work, and the removed feature can no longer run. Disabling it at runtime does not prove removal.
