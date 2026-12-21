# Game Stack behavior

## Composition

A game can use any primitive through its public entry point. The application chooses which system owns game state. Only that system may apply an action.

### Game Stack as the engine

Run a session with a deterministic `step` and an attached recorder. Apply an action directly, then apply one selected by a controller. Replay the recording without a controller, renderer, or store. The intermediate and final states must match the live run.

If several hosts run the same rules, replay the same recording in each host. Compare the state after every action. A matching final state alone can hide an earlier difference.

### External engines

When Game Stack acts as an agent harness, the application supplies an adapter. Check the adapter against the engine that owns the world.

1. Request a decision for one actor. Verify that the controller receives only the request ID, actor, visible facts, and offered action names.
2. Return an offered action. Verify that the proposal has no effect until the external engine accepts and applies it. If recording is enabled, record the confirmed action exactly once.
3. Change the world while a request is pending so that an offered action becomes illegal. Return that action. The game must discard it without applying or recording it.
4. Cancel a pending decision on restart. Deliver its reply after the new run begins. Neither the reply nor a fallback may affect the new run.

The recording documents accepted actions. To claim deterministic replay of an external world, capture all inputs that affect it and verify replay in that engine.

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

A matching reply can select one offered action. For an active request, a timeout, mismatched ID, invalid action, or controller failure produces the fallback and a reason. Reject a fallback outside the offered choices. The caller must discard a decision if its turn has ended.

`decideFor` skips the controller when the offer is missing, empty, or already cancelled. Cancellation during a request stops the wait. The lower-level `createDecider` returns a fallback marked `cancelled`. `decideFor` discards that result and returns `null`, even if cancellation coincides with a valid reply.

For a stream connection, send duplicate, malformed, oversized, and unrelated lines before a valid reply. Only the first matching reply can answer an open request. Closing the input must release a pending request.

### Optional Effect runtime

Provide one service to [`createEffectRuntime`](packages/agent/effect.ts) for two turns. Check that both requests use the same service and each releases its own resources. A failed controller or a stale reply must produce the same fallback reason as `decideFor`.

If the controller interrupts itself while the turn is active, use the fallback with reason `unavailable`. A timeout interrupts the request and returns the fallback with reason `timeout`.

Cancel a pending turn and verify that the runtime still accepts a new request. Close the scope during a request. The pending decision and later calls must return `null`, even while another resource is closing. Release the shared service once.

Load the built package without Effect. All other entry points must load, and replay must still work. Only `game-stack/agent/effect` needs Effect.

## Recording

A recording contains the initial state and the ordered actions that took effect, including any fallback the application applied. Copy values on entry and on snapshot. Mutating the inputs or a snapshot must leave later snapshots intact. For a deterministic `step`, replay each prefix and compare it with the corresponding live state.

## Lifecycle

A session starts running. Pause blocks actions until resume. Finish blocks them until reset. Reset starts a fresh run at the initial state and clears the attached recorder. Earlier snapshots must survive.

Capture the session signal before each asynchronous decision. An accepted action, pause, finish, or reset cancels that signal. Reject an action with an old or foreign signal without calling the step. A failed step or failed copy into the recorder must leave state, history, and the current signal unchanged.

Block nested transitions while updating the recording and state. Notify cancellation listeners after both updates succeed. If a listener applies another action, replay must preserve that order.

## Presentation

A renderer receives a copy of the view the application prepares. Change a nested value in the renderer, draw twice, skip a draw, and run with no renderer. The same accepted actions must produce the same states in every case. Return the draw result so the caller can handle an asynchronous failure.

## Persistence

Capture the value when `save` is called. Check the encoded text with the application's decoder before writing. Invalid data must leave the store untouched. A failed write has an unknown outcome. Report it as `unconfirmed` and never retry automatically.

Within one instance, run store operations in call order, including after a failure. Loading must distinguish a missing value, an unavailable store, invalid data, and a checked value. Only the application may replace live state after a successful load.

## Optional hosting

Run the [hosting checks](infra/README.md#check-the-host-locally) with no cloud credentials. Only the recordings Worker may access R2. Enabling worlds must add a separate Worker with a SQLite-backed Durable Object. Protect both Workers and the bucket from removal. Neither configuration exposes a public URL.

Save a recording for one owner and load it from a second client. Replay an intermediate state and the final state. A different owner with the same slot name must see an empty slot. Invalid data must leave the previous recording intact.

Open a world, disconnect all clients, and allow scheduled actions to advance it. Once the game returns no further delay, evict the world from memory and reopen it. Verify its state, revision, and recording. Reopening must repair a missing alarm without delaying an existing turn.

Submit two actions for one revision while a controller is waiting. Exactly one action may commit. Discard the late proposal. A failed transaction must leave the state, recording, and schedule unchanged. Each new recording page starts at the previous page's final state.

Reject incompatible rules versions on open, action submission and replay. Detect malformed stored state and actions before using them. Never replace corrupt data with a fresh world.

## Adapter checks

The [suggested integrations](README.md#suggested-integrations) are candidates for application adapters. Apply these checks to each adapter the application adopts.

- Swap controllers for the same actor and state. Each must receive the same visible facts and ordered choices. If both select the same action, the same rules must apply.
- Replace the renderer or remove it. With the same inputs, the accepted actions and simulation states must match.
- Switch stores while keeping the same codec. Save and load the same recording through each store. The decoded values must match.

## Isolation

Build and run the simulation without the optional modules. Check that the package entry point needs no host library. The [boundary test](tests/fence.test.ts) must reject imports between modules and clock reads in simulation or observation.

When removing an optional feature, verify both outcomes. The remaining entry points still work, and the removed feature can no longer run. Disabling it at runtime does not prove removal.
