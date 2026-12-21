# Game Stack

A player misses a turn by a wheel. A developer opens the run at that turn, adjusts the steering, and drives the same course again. An agent replays the original inputs and reports where the two runs diverge. All three use the same rules.

That is the reason this template ships with a game. In the time trial, the player can race a ghost of their best lap. The input recording that drives the ghost also gives a developer a way to reproduce a problem.

## What to keep when the game changes

- Make the first run playable without accounts, API keys, or online services.
- Give each decision one owner. A different camera or sound pack must never change who won.
- Give people and tools the same actions. Record what happened in terms the game understands.
- Give a change a check that can catch a real mistake. Leave choices about feel to a player.
- Keep optional features small enough to remove. Prove what still works and what disappears.

A turn-based game might record moves instead of clock ticks. A puzzle might compare board positions instead of lap times. Keep the ability to play and inspect the same moment.

This project takes its approach from [Rat Stack's vision](https://ratstack.sh/VISION.md) and [specification](https://github.com/joelhooks/rat-stack/blob/main/SPEC.md). Replace this vision with the experience your own game promises.
