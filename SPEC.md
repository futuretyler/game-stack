# What Bloodrush promises

A `Run` holds one game in memory. A `Turn` contains the view and choices for one player. A `World` lets processes share a run through a file. The [guide](README.md) shows how to use each one. Run `blood test --list` to see the behaviors that the tests cover.

## Runs and game time

Live play, replay, and `run.at(time)` use the same rules. Given the same start and timed actions, deterministic rules produce the same state at the same game time. A tick is a scheduled change that happens without a player action.

- Game time starts at zero. `Run.new` applies any ticks due then. Each accepted action advances time by one nanosecond. The resulting `Act` records the player, action, and time.
- `advance(to)` processes each scheduled change at its due time. It never moves time backward. An overdue tick runs at the current time.
- If an act and a tick fall on the same nanosecond, the act goes first. For a timeout at 10 nanoseconds, an action taken at 9 can cancel the timeout. If you call `advance` to reach 10 first, the timeout has already run.
- `at` leaves the run unchanged. For a future time, it assumes nobody acts. `rewind` discards later acts. Discard outstanding turns after a rewind or restart. A turn has no game identifier.

### Requirements for replay

Keep everything that affects the result in the state, including the seed for chance and the start time of a timed turn. The rules receive no host services. Avoid functions such as `std.perf.now_ns()` that can still read a clock. Prefer whole numbers when machines must agree exactly.

After a tick, schedule the next change for a later time or return `.None` from `due`. A run stops if more than 10,000 ticks occur at one instant. Overdue ticks count together. An error in a rule, such as an overflow, can stop the program.

## Player views and turns

`view` returns the facts a player may see, or `.None` for an unknown player. The engine uses that view to list choices, check actions, and tell the player whether the game is over. A hidden move by another player cannot invalidate a turn or end a wait on its own.

| Operation | Behavior |
|---|---|
| `run.look(player)` | Returns a `Turn` even if the list of choices is empty. Returns `.None` if the player has no view. |
| `run.act(player, action)` | Applies the action if it is legal in the player's current view. |
| `run.answer(turn, action)` | Checks the turn and applies the action if it is still legal. |
| `run.next(players)` | Returns the `Turn` of the first player with a listed choice, or `.None`. |

`answer` returns `Stale` if the player has acted since the turn or no longer has a view. Otherwise, it compares the original view with the current one. A difference gives `Stale` unless `also_stands` allows it. Intermediate views do not matter.

An action that the current view does not allow gives `Illegal`. Neither refusal adds an act.

`also_allows` can permit an unlisted action, such as free text, even when the choice list is empty. Offer at least one choice if `next` must find the player. An empty list can also mean the player must wait for a tick.

`over` tells a player that the game has ended. To end play, stop offering choices, reject unlisted actions, and return `.None` from `due`.

## Recordings

`run.encode()` writes one JSON object per line. The first line holds the start. Each act adds one line. If time advanced after the last act, a final line records the time. A replay computes the ticks again.

Each line ends with a checksum called `digest`. It covers the line's data and the corresponding state. The first line covers the original start and has a separate `after` checksum for the state after all ticks at time zero.

- `Run.decode` checks the lines and replays the actions. `Damaged.line` identifies the first line that fails, starting at 1.
- `encode_since(n)` supplies the lines a copy needs after its first `n` acts. `extend` accepts the whole update or leaves the run unchanged. It counts error lines from the start of the update.

A checksum can detect a replay difference. It cannot prove who wrote the file or whether the starting state is legal. Validate an unfamiliar start yourself. `run.at(bloodrush.Time {})` shows the state **after** the initial ticks. Decoding runs the rules, so use a process you can stop for untrusted recordings.

### Format and compatibility

Use states, players, and actions that round-trip through JSON. Blood reads up to 128 levels of nesting. Avoid NaN, infinity, and nested options. For example, `.Some(.None)` can return as `.None` without an error. A world refuses an action if its recorded line fails replay.

Keep the rules that wrote each recording. No checksum covers ticks since the last recorded line. New rules can change the state those ticks produce without triggering an error. Store a rule version in the start if your rules will change.

Bloodrush reads earlier Blood recordings that lack `after`. Those files cannot detect a different result at time zero on the first line. Update all processes that share a world before creating a file with `after`. Older readers reject that field.

## Shared worlds

`World.open(path, start)` uses `start` only when it creates a file. Opening an existing world replays the file from the beginning. Each call to `world.run()` reads new acts and advances the game to the elapsed time on the system clock.

### Files and access

- Use a writable file on a local disk that supports locks and hard links. Only Bloodrush may write to it. To read a finished recording, use `Run.decode`. To create a world from a run, set `run.born` before encoding it.
- The file contains every player's secrets. `World.open` rejects group or other read or write permission bits. Keep the file private after opening it and check separate access control lists.
- Any process with access to the world can act for any player. For remote play, authenticate players on the machine that owns the file and send each player only their turn. Keep the recording away from browsers and agents that must not see hidden state.

### Answers and recovery

`world.answer` locks the file, reads other writers' acts, and checks the answer against the current state. Only one answer to a turn can succeed. Success means the act is on stable storage. If the process stops or a write fails before confirmation, check the world before retrying. The act may already be there.

A world ignores an unfinished last line or a last line that contains a zero byte. The next successful write replaces that line. A damaged first line prevents the world from opening. Other invalid lines cause an error and leave the file intact.

An open world detects a shorter file but cannot identify the missing line. It does not reread old lines or detect a replacement file at the same path. A crash during creation can leave a draft such as `.table.jsonl.blood-tmp-123-1`. Once the writer has stopped, you can remove its draft.

### Time and waiting

`world.wait` returns when the view changes, the player acts elsewhere, the game ends for that player, or the wait expires. Bloodrush does not act for absent players. Schedule a timeout if other players need to move on.

A world must process every missed tick. A clock that jumps ahead can advance the run too far. Turning the clock back cannot undo an act. The time a reply takes can reveal hidden activity.

## Agent seats

An agent sees its player's turn and elapsed game time. The `now` field is in nanoseconds, rounded down to a whole second. Use the latest `turn` number from the same session. An act by another client for the same player invalidates the old number even if the view stays the same.

A seat handles one call at a time. The requested wait is capped at 50 seconds. A file lock can delay the reply further. If `act` returns a `warning`, the action counted but the view may be stale. Call `look` before acting again.

## Engines that keep their own state

Implement `Players` and call `bloodrush.look` with the current state. Give the player only the resulting turn. Check the answer with `turn.judge` immediately before your engine applies it.

`judge` checks the view and the action. It has no act history. Your engine must enforce one answer per turn, discard old turns on restart, and handle timeouts.

## The rule checker

`bloodrush.check` visits distinct states reachable through listed choices and scheduled ticks. It checks each transition twice and reports a difference if the two results disagree. Only ticks advance time.

The checker treats a state as final when no supplied player has a listed choice and nothing is due. The test fails if `over` is false for any of those players who has a view in that state.

The checker stores each state in memory. It stops above one million states and reports a stuck tick at 10,000 ticks in one instant. Test unlisted actions and exact deadlines separately.

## Platforms

The native builds target macOS 15 or later on Apple Silicon and Linux on x86-64 or arm64. The core also runs as WebAssembly. See [Blood's build requirements](https://github.com/anomalyco/blood/tree/v0.0.23#get-started).
