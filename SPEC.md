# Game Stack behavior

## Simulation

For a fixed initial state and ordered actions, `simulate` must reach the same state as repeated live calls to `step`. Check intermediate states as well as the final state. Change an action that matters and verify the first difference.

- A count of zero returns the initial state without calling `step`. An empty sequence has the same effect.
- A count of `n` applies exactly the first `n` actions in order. Omitting the count applies all actions.
- A fractional, nonfinite, negative, or oversized count throws `RangeError` before any step runs.
- A gap in the requested sequence throws `TypeError` at the missing index. Later actions have no effect on an earlier checkpoint.
- The caller supplies a deterministic step that leaves its inputs unchanged. Replay must work without a clock, display, controller, or storage device.

Applications validate external files, rule versions, and actions before simulation. They decide whether a result qualifies for a reward or a save. Inspection must work on an incomplete sequence.

## Observation

The application projects the state for one actor. A missing view returns `null` without listing actions. A visible actor with no legal action still receives a view and an empty list.

Give the function that lists choices only a copy of the projected view. Change a hidden fact and check that the entire result stays the same, including choice order. Change a visible fact and check the affected actor's result. Mutating a returned view or choice must leave the state and later observations intact.

## Decision

A controller receives a request ID, an actor, a list of legal action names, and an observation. The application selects the observation and a fallback action. The controller must not receive the fallback, future actions, or private information about other actors.

A matching reply can select one offered action. A late, stale, invalid, or unavailable reply must produce the fallback and a reason. Reject a fallback outside the offered choices.

`decideFor` skips the controller when the offer is missing, empty, or already cancelled. Cancellation during a request stops the wait. The lower-level `createDecider` returns a fallback marked `cancelled`. `decideFor` discards that result and returns `null`, even if cancellation coincides with a valid reply.

For a stream connection, send duplicate, malformed, oversized, and unrelated lines before a valid reply. Only the first matching reply can answer an open request. Closing the input must release a pending request.

## Recording

A recording contains the initial state and the ordered actions that took effect, including any fallback the application applied. Copy values on entry and on snapshot. Mutating the inputs or a snapshot must leave later snapshots intact. Replay each prefix and compare it with the corresponding live state.

## Lifecycle

A session starts running. Pause blocks actions until resume. Finish blocks them until reset. Reset starts a fresh run at the initial state and clears the attached recorder. Earlier snapshots must survive.

Capture the session signal before each asynchronous decision. An accepted action, pause, finish, or reset cancels that signal. Reject an action with an old or foreign signal without calling the step. A failed step or failed copy into the recorder must leave state, history, and the current signal unchanged.

Block nested transitions while updating the recording and state. Notify cancellation listeners after both updates succeed. If a listener applies another action, replay must preserve that order.

## Presentation

A renderer receives a copy of the view the application prepares. Change a nested value in the renderer, draw twice, skip a draw, and run with no renderer. The same accepted actions must produce the same states in every case. Return the draw result so the caller can handle an asynchronous failure.

## Persistence

Capture the value when `save` is called. Check the encoded text with the application's decoder before writing. Invalid data must leave the store untouched. A failed write has an unknown outcome. Report it as `unconfirmed` and never retry automatically.

Within one instance, run store operations in call order, including after a failure. Loading must distinguish a missing value, an unavailable store, invalid data, and a checked value. Only the application may replace live state after a successful load.

## Isolation

Build and run the simulation without the optional modules. Check that the package entry point needs no host library. The [boundary test](tests/fence.test.ts) must reject imports between modules and clock reads in simulation or observation.

When removing an optional feature, verify both outcomes. The remaining entry points still work, and the removed feature can no longer run. Disabling it at runtime does not prove removal.
