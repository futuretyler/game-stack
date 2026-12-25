# Game Stack vision

Game Stack is a composable, agent-native game engine. A person, a script, and an AI agent can play in the same game. The rules don't know which of them is playing. A game can run without AI, and without a display.

## One owner of the state

A game defines its state and its rules. One system checks each action against the state as it is now, and carries it out if the action is open to that player.

With Game Stack as the engine, live play and replay use the same function. You can stop at any moment, look at the state, and try another action from there. The start and the acts hold everything that affects the result.

An engine that keeps its own state can use Game Stack to ask a player. Game Stack shows the player their view and judges the answer. The other engine makes the final check and applies the action.

## Everyone sees only their own view

Each player gets the facts their view shows, and choices worked out from that view alone. The function that lists the choices never receives the state, so a list can't give away a hidden fact. A refusal and the end of a wait give nothing away either.

## Worlds that go on without you

A player can leave a world and come back to find that time has passed and others have acted. Nobody has to keep the world running. It is a file that holds what the players did. Whoever opens it next works out from the rules what happened by itself since then.

Any number of processes can share a world. Each action is checked against what every other process has done. An act is confirmed only once it is safe on the disk.

## Independent parts

The core has no dependencies and is granted no access to the host. The shared world and the agent's seat are packages of their own. The core works without them, and a world works without the seat.

- A recording needs only the rules to play again.
- A display reads the state and can't change it.
- An application chooses where its files go, how time passes in a run, and who plays.

Game Stack borrows [Rat Stack's removal test](https://github.com/joelhooks/rat-stack/blob/main/SPEC.md). Remove a part and verify that the remaining parts still work and the removed behavior is gone.

See [what the engine promises](SPEC.md) and [how to use it](README.md).
