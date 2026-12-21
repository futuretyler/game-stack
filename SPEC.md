# Game Stack behavior

Use these checks when you adapt the template. For each mechanic, name the starting state, the action, the expected result, and a case where the action must fail. Keep a short recording that exercises the rule.

## The same move gives the same result

Start from the same state and apply the same actions in the browser and in a test without a browser. Compare the state at a meaningful decision and at the end. Change one input that matters. The check must catch the first difference even if both runs end the same way.

Define when the game advances, whether by turns or by fixed steps. If chance affects play, preserve enough information to reproduce the outcome. Keep clocks, browser input, and service calls outside the rules.

## The game enforces its own rules

Try an action before its requirements are met. It must not grant a reward or end the game early. Meet the requirements and try again. Confirm the effect happens once.

If the game supports pause, confirm that pausing stops play and resuming does not skip ahead. Restarting clears the current attempt and pending decisions while preserving valid progress.

## Changing the renderer preserves play

Give the renderer a read-only view of what to draw. Run the same actions with the usual renderer, a substitute, and no display. Drawing a frame twice or skipping a draw must leave the game state and recorded actions unchanged.

Check the visible result separately. Resize the display, try the supported controls, and confirm that a player can still see the effect of each action. Compare game outcomes across renderers even when the images differ.

## Controllers act on current information

For games with controllers, choose a moment when a character needs to act. Compare the observation sent during play with the one reconstructed at that point in replay. Neither may contain private facts belonging to another character, future actions, or later results.

Offer only legal choices and select a fallback from that list. Apply at most one reply for the open request. Try a duplicate, a late reply after a restart, and an action outside the list. None may take effect. If the controller fails or misses its deadline, use the fallback and report why.

If the game offers local and cloud play, run the same moves with both. Confirm that local play sends no observations off the device. Have the server return the same choices as the local controller and compare the outcomes. Disconnect the server and check that the game uses the fallback action without switching providers.

Define whether play continues during a decision. Record the action that took effect and when it took effect. Disconnect the controller and replay the recording. Check both the intermediate state and the final outcome.

## Recordings and saves can fail

Check the format version and game data before using a recording. Derive the result from the recorded actions. Reject corrupt, incompatible, or incomplete data without overwriting valid progress. Loading another player's recording cannot grant the current player its rewards.

Start a new game with storage unavailable. Play must still work. If progress cannot be saved, tell the player.

## Optional features can be removed

Build without an optional feature. Confirm that its controls and effects disappear and that the same recorded actions still give the same result. For example, remove sound and check that the build starts no audio and shows no sound control.

## What the checks prove

Record the build, inputs, and observed results. Pair a successful case with a failure that the check can catch. Verify keyboard focus, touch targets, animation, and sound in the running game. Use playtesting to judge how the game feels.
