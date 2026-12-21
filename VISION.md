# Game Stack

A player races an agent's recorded lap and passes its ghost at the second bend. At the first gate, the agent chose to brake early. Open the recording at that gate to see what the driver knew. Race the same ghost tomorrow, even if the agent is offline.

The time trial gives an agent a choice at the start and at each gate. A local driver steers and brakes between choices. People, scripts, and agents use the same driving rules. The recording captures the controls the game applied.

## What to keep when the game changes

- Make the first run playable without accounts, API keys, or online services.
- Give each decision one owner. A different camera or sound pack must never change who won.
- Separate a character from its controller. A person, a script, or an agent can choose what the character attempts. The game decides what happens.
- Show each controller only what its character can know at that moment. A developer inspecting the recording can see more.
- Give people and tools the same actions. Record what happened in terms the game understands.
- Replay the actions the game applied, including any fallback. Asking an agent to choose again starts a new attempt.
- Give a change a check that can catch a real mistake. Leave choices about feel to a player.
- Keep optional features small enough to remove. Prove what still works and what disappears.

A turn-based game might record moves instead of clock ticks. A puzzle might compare board positions instead of lap times. Keep the ability to play and inspect the same moment.

This project takes its approach from [Rat Stack's vision](https://ratstack.sh/VISION.md) and [specification](https://github.com/joelhooks/rat-stack/blob/main/SPEC.md). Replace this vision with the experience your own game promises.
