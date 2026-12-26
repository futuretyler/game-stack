# Bloodrush vision

A person, a script, and an AI agent can play the same game under the same rules. In [liar's dice](examples/dice), each player sees one die and the current bid. A bid by Left is legal or illegal regardless of who controls Left.

## One owner of the state

Each game defines its state and rules. One engine checks actions and changes the state.

When Bloodrush runs the game, live play and replay use the same function. The starting state, the timed actions, and the rules determine the state at any moment. You can return to an earlier turn and try a different move.

When another engine runs the game, Bloodrush can still show a player their choices and check their answer. That engine decides when to accept the answer and applies the action.

## What belongs in Bloodrush

Build a new simulation in the game first. Move a part into Bloodrush only if you can answer yes to all three questions.

- Would that part help another game with a completely different setting?
- Can you explain its purpose without referring to the original game or its rules?
- Can you test it with a small, unrelated game in [`tests/toys`](tests/toys)?

Bloodrush calls `tick` when a change is due. The [garden game](tests/toys/garden.blood) decides when the garden grows and how much water it uses.

## Each player gets a separate view

In liar's dice, suppose you could bid only on numbers that appear on the table. If you rolled a two and could bid on a five, you would know the other die was a five.

Bloodrush gives `choices` only the player's view. The same view must yield the same choices, even when the hidden die changes.

A hidden move by another player must also leave your turn valid and let you keep waiting for a visible change.

## A shared game can run without a server

A world stores the start time, the initial state, and the players' actions in a file. When a process reads the world, it applies the changes due since the last action. A turn can expire even if every player has closed the game.

Processes take turns writing to the file. Each writer checks the answer against the latest state and saves the action before it confirms success.

## Independent parts

The core has no package dependencies and needs no access to the host. A game can run without a display. The application controls the clock, input, and display.

The `bloodrush.world` package adds the shared file. The `bloodrush.mcp` package lets an agent play one seat in a world. A local game needs neither package.

Bloodrush uses [Rat Stack's removal test](https://github.com/joelhooks/rat-stack/blob/main/SPEC.md#l6-cartridge-isolation-and-two-part-removal). When you remove a part, verify that the remaining parts work and that the removed behavior is gone.

See [how to use Bloodrush](README.md) and [what the engine promises](SPEC.md).
