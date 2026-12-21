# Game Stack behavior

These checks apply to the included time trial. When you change the game, replace each example with a failure that matters to its players.

## One action has one meaning

At a fixed step, the same state and input must give the same next state. The game, the ghost, and the inspection tool use the same rule. A recording belongs to a specific track and simulation version.

Compare a saved lap with its expected checkpoint order and finish time. Change an input that matters. Confirm the comparison catches the difference. Compare game state, since identical physics can produce different pixels on different screens.

## A controller sees only the current decision

The pilot asks for a pace at the start and after each of the seven gates. Between decisions, the pilot uses the same controls as a player. Waiting for a reply costs no race time.

At tick 127 of the example lap, the driver has crossed gate 1. The next gate is 2. Compare the driver's observation with the one reconstructed from the recording. Neither can include the remaining inputs, later splits, or finish time. The developer report still shows the full lap times.

## One decision can affect a run only once

Accept a reply only for the open request and only for an offered action. Send a duplicate after the next gate and a late reply after a restart. Neither can choose the next pace. If the controller fails or misses its deadline, apply the steady pace and report the fallback.

Run the steady pilot without a service. The controls must match the example recording, which finishes at tick 893. Choose the cautious pace only between gates 1 and 2. Gate 1 must stay at tick 127 and gate 2 must move from tick 224 to 247. Replay the new recording with the controller disconnected. Every split and the finish must match the live run.

## A loaded ghost is a rival

Load another driver's lap and race it. The ghost follows its recorded controls. Loading a lap cannot set the player's best time or change the controls in an exported best lap. A corrupt or incompatible file must leave the previous ghost and best lap intact.

## A finish must be earned

A driver must reach each checkpoint in order before crossing the finish line. Driving back and forth across the line cannot set a record. Pausing must stop the race clock. Restarting must clear the current run without losing the best valid lap.

## Saved data can fail

A missing, invalid, or incompatible recording cannot count as a completed lap. A player can start a fresh run even when storage is unavailable. Derive the result by replaying the inputs. Never trust a claimed finish time from a file.

## Optional features must come out cleanly

When removing a feature, test two things. The rest of the game must still work. The removed feature must no longer be available or produce effects.

For sound, build without the audio code. Complete a lap and compare its result with the original. Check that the sound control and audio activity are gone. Muting a running copy tests a different behavior.

## Evidence has limits

Record the build, inputs, and observed result for each claim. Pair a working example with a known failure when adding a guard. A skipped check leaves the claim open. A passing simulation says nothing about keyboard focus, touch targets, audio playback, or the way steering feels. Check those in the game.
