# Game Stack vision

Game Stack is a composable, agent-native game engine. A developer can give control of an actor to a person, a script, or an AI agent without rewriting the rules. The game can run without AI, and the simulation can run without a display.

## One owner of game state

The game defines its state, actions, and rules. One system checks each proposed action against the current state and applies it if it is legal.

With Game Stack as the engine, the same pure `step` function drives live play and replay. A developer can stop at any action, reconstruct the state, and try another action. The starting state and accepted actions must capture every input that affects the result.

An existing game can use Game Stack as an agent harness. Its engine keeps control of the world and the game loop. Game Stack can prepare an actor's view, ask for a decision, and check the reply against the offered choices. The game makes the final check because the world can change while a controller decides.

## Worlds that keep running

A player can leave a world and return to find that other actors have taken turns. The game decides when another turn is due. The host stores the current state and wakes the world at that time. A world with no scheduled work can stay idle.

Each world has one owner. It checks player and agent proposals against the same revision and commits the next state and accepted action together. A late proposal cannot change a newer world. The same rules and recorded actions let a developer reconstruct what happened offline.

[Optional hosting](infra/README.md) connects these responsibilities to Cloudflare through Alchemy. A game can use another host, save recordings without running a server simulation, or stay entirely local.

## Independent parts

Each primitive has its own job and public entry point. A game can use one, combine several, or replace any of them. Adapters keep provider code in the application.

The [optional Effect runtime](README.md#run-a-controller-with-effect) lets a game keep an agent connection open across turns and cancel a single request. A replay needs only the rules and recorded inputs. It can run on a host that has never loaded Effect.

The same rules apply across integrations.

- A controller sees only the facts and choices available to its actor. Local and remote controllers follow the same rules.
- A recording preserves actions that took effect. Replaying a deterministic simulation requires no connection to the original controller.
- A renderer can draw twice or skip a frame without changing the outcome.
- The application chooses its storage location and file format. The simulation runs without a clock, input device, or external service.

Game Stack borrows [Rat Stack's removal test](https://github.com/joelhooks/rat-stack/blob/main/SPEC.md). Remove a part and verify that the remaining parts still work and the removed behavior is gone.

See the [behavior checks](SPEC.md) and [suggested integrations](README.md#suggested-integrations).
