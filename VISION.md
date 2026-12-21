# Game Stack vision

A player makes a choice and sees its consequences. A developer can return to that moment, see what the player knew, and try a different choice. Both use the same game rules.

Game Stack is a starting point for browser games. A turn can last as long as a player needs to think. A real-time game can resolve many actions in a second. Each game chooses its pace, its controls, and how it tells the player what changed.

## What to keep when the game changes

- **Make the first move playable locally.** A new player can try the game without an account, credentials, or a running agent.
- **Let each game choose where decisions run.** A script, a model on the player's device, and a cloud service can all answer the same request. Playing locally keeps the character's observations on the device.
- **Give the rules the final say.** A person, a script, or an agent can propose an action. The game decides whether it is legal and what changes.
- **Respect what each character knows.** Give a controller the choices and facts available to that character at that moment. Keep the full recording available for debugging.
- **Let the presentation change.** A renderer draws the visible world. Changing the art, animation, camera, or sound preserves the outcome of the same moves.
- **Make a run reproducible.** Record what the game applied, including any fallback. Replay works even when the original controller is gone. Asking a controller to choose again starts a new attempt.
- **Keep optional parts removable.** A game can ship with human controls alone. A new renderer or agent provider belongs outside the rules.

## Write the vision for your game

Replace the opening with a moment you want a player to experience. What can they see? What choice do they face? How will they know their choice mattered? Turn those answers into [behavior checks](SPEC.md). Leave questions about feel to playtesting.

Game Stack draws on [Rat Stack's vision](https://ratstack.sh/VISION.md) and [specification](https://github.com/joelhooks/rat-stack/blob/main/SPEC.md).
