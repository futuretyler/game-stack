# Bloodrush

Bloodrush is a game engine for people, scripts, and AI agents that play the same game. You write the rules once. The engine plays them live, records every act, and takes you back to any moment. If you leave a game and come back, it works out what happened by itself since then. An agent gets a seat of its own, and the engine shows it only what its player may know.

It has no graphics, no sound, and no input. Your program draws the state and passes on what the players do.

It is written in [Blood](https://github.com/anomalyco/blood), a young language that compiles to native code. Blood is early pre-alpha and changes a lot, so this workspace pins version 0.0.23. Bloodrush was called Game Stack until December 2026, and it began as a TypeScript library. That library ends at commit [605363e](https://github.com/futuretyler/bloodrush/tree/605363e), and its recordings don't play here.

## Try it

[Install Blood](https://github.com/anomalyco/blood#get-started) and clone this repository. Then build [liar's dice](examples/dice) in the root folder.

```sh
blood pkg fetch
blood build dice.main --release -o out/dice
out/dice table.jsonl left person
```

Each side hides one die. A bid names a number, and claims that at least one of the two dice shows it, or that both do. Raise the bid, or call the other side a liar. Whoever calls wins if the bid is false, and loses if it is true. A side that takes ten minutes for its turn loses.

Take the other seat in a second terminal, or let a script take it.

```sh
out/dice table.jsonl right script
```

The two processes share the file `table.jsonl` and nothing else. The game stays in that file, so use a new name for the next one. An [AI agent](#give-an-agent-a-seat) can sit at the same table.

## Write a game

This is all of [Nim](examples/nim/nim.blood). A player takes one to three sticks, and whoever takes the last one wins.

```rust
@derive(Copy, Eq, Hash, Show, std.Json) pub enum Side { Left, Right }

/// Everything there is.
@derive(Copy, Eq, Hash, Show, std.Json) pub struct Pile { pub sticks: u64, pub turn: Side = .Left }

/// What one side sees.
@derive(Copy, Eq, Show, std.Json) pub struct Seen { pub sticks: u64, pub your_turn: bool }

impl bloodrush.Players<Side, Seen, u64> for Pile {
    fn view(pile: Pile, you: Side) -> Option<Seen> { .Some(Seen { sticks: pile.sticks, your_turn: pile.turn == you }) }
    fn choices(seen: Seen, offer: (u64) -> ()) {
        if seen.your_turn { for n in 1..=std.num.min(3, seen.sticks) { offer(n) } }
    }
    fn over(seen: Seen) -> bool { seen.sticks == 0 }
}

impl bloodrush.Rules<Side, u64> for Pile {
    fn step(mut pile: Pile, act: bloodrush.Act<Side, u64>) {
        pile.sticks -= act.action
        pile.turn = if act.by is .Left { .Right } else { .Left }
    }
}
```

`Players` says what each player sees and may do. `Rules` says what happens then. The angle brackets hold the types of a player, a view, and an action.

`choices` offers each action that is open to a player. It receives the view and never the state, so a list of choices can't give away a hidden fact. Some actions fit no list, such as a sentence. Permit those with `also_allows`.

An act is an action that a player has taken, with the player and the time. `step` doesn't check it, because the engine has already refused any action that was not open to its player.

To write a game of your own, [add Bloodrush to your project](#add-it-to-your-project).

## Play it

A run is one game in progress, with every act so far. `look` returns a `Turn`, even when it is not that player's turn to act. It holds the player, their view, and their choices. The list of choices is empty for a player who can only watch.

```rust
let run: bloodrush.Run<Pile, Side, u64> = bloodrush.Run.new(Pile { sticks: 6 })
run.act(.Left, 2)?                              // Left takes two sticks.

let turn = run.look(.Right) ?? { return }       // What Right sees and may do.
run.answer(turn, 3)?                            // Right takes three, if they still see the same.

let before = run.at(bloodrush.Time { ns: 1 })   // The state after Left's act. Each act takes a nanosecond.
let text = run.encode()                         // A recording: the start, then a line for each act.
let copy: bloodrush.Run<Pile, Side, u64> = bloodrush.Run.decode(text)?
```

Show a turn to whoever needs time to decide, and pass it back with their answer. `answer` takes one answer to a turn, and refuses it if the player sees something else by then. With `also_stands`, your game can permit some differences. `act` is for a player who acts at once, such as one who presses a key.

`at` also takes a time to come. It returns the state as it will be if nobody acts. `rewind` goes back to a moment, so that the game can go on from there in another way. `encode_since` and `extend` bring a copy in another process up to date.

New recordings include `after` on the first line. It checks the state after everything due at time zero has happened. Bloodrush still reads earlier Blood recordings. Update every player that shares a world before you create a new one, because older versions cannot read the new first line.

This plays on for as long as somebody has a choice. Here `decide` is a function of your own.

```rust
while run.next([Side.Left, .Right]) is .Some(turn) {
    run.answer(turn, decide(turn))?
}
```

## Let things happen by themselves

`due` says when the game next changes by itself, and `tick` makes that change. The next frame, a ripe field, and the end of a player's time all work this way. This ship flies at sixty frames a second.

```rust
impl bloodrush.Rules<Pilot, Stick> for Ship {
    fn step(mut ship: Ship, act: bloodrush.Act<Pilot, Stick>) { ship.stick = act.action }

    fn due(ship: Ship) -> Option<bloodrush.Time> { .Some(bloodrush.Time { ns: (ship.frame + 1) * 1_000_000_000 / 60 }) }

    fn tick(mut ship: Ship, _at: bloodrush.Time) {
        ship.frame += 1
        ship.x += ship.stick.push()
    }
}
```

Your program decides how time passes. For a screen, let it follow the clock. Here `finished`, `moved`, and `draw` are functions of your own.

```rust
let clock = std.time.Timer.start()
while !finished() {
    run.advance(bloodrush.Time { ns: clock.elapsed_ns() })
    if moved() is .Some(stick) { run.act(.You, stick)? }
    draw(run.state())
    std.time.sleep(std.time.millis(5))
}
```

Every frame happens at its own moment, however seldom you call `advance`. To pause, stop the calls to `advance` and stop your clock. If the clock runs on, the next call plays all the missed frames at once. A recording holds only what the pilot did, and a replay works out the frames again.

For a time limit, keep the moment when a turn began. `act.at` says when an act happened, and `due` says when the time is up. [Liar's dice](examples/dice/dice.blood) does that.

For chance, keep a seed in the state and draw the next seed from it. A replay then rolls the same dice. Keep the seed out of every view.

```rust
let dice = std.rand.seeded(table.seed)
let roll = dice.below(6) + 1
table.seed = dice.next()
```

## Check it

`bloodrush.check` plays a small game through every choice it offers. You give it the states that a game can start from, the players, and a promise. The promise is a function of your own. It receives each state and whether the game has ended there, and returns `false` if something is wrong.

```rust
test "every game of nim ends with the last stick" {
    assert bloodrush.check([Pile { sticks: 6 }], [Side.Left, .Right]) { pile, over => over == (pile.sticks == 0) } == 12
}
```

It returns how many states it met. At the first state that breaks the promise, it stops and prints the shortest way there.

```text
The promise is broken after Side.Left 2, Side.Right 3.
```

It also finds a rule that turns one state into two different ones, a game that ends without telling every player, and a `tick` that leaves the same moment due for ever.

## Share a world

A world is a run in a file. Any number of processes on a machine can play in it at once. This program plays Left until the game is over.

```rust
pub fn main() needs { std.sys.Clock, std.sys.Fs } fails { std.sys.IoError, bloodrush.Damaged, bloodrush.Refusal } {
    let world: bloodrush.world.World<Pile, Side, u64> = bloodrush.world.World.open("nim.jsonl", Pile { sticks: 21 })?
    defer world.close()
    while world.run()?.look(.Left) is .Some(turn) && !turn.over {
        if turn.choices.is_empty() {
            let _ = world.wait(.Left, .Some(move turn), std.time.seconds(60))?
            continue
        }
        world.answer(turn, turn.choices[0]) catch { bloodrush.Refusal.Stale => continue, e => fail e }
    }
}
```

`wait` returns when Left sees something new, or after a minute. `answer` returns when the act is safe on the disk. It fails with `Stale` if Left has acted since or now sees something else. The loop then looks again.

Keep the file private. If the group or other accounts have read or write permission, `World.open` returns `Denied` and leaves the file alone. For a recording you own, `chmod 600 nim.jsonl` gives only the owner read and write permission.

If the file is damaged or out of reach, the program ends with an error. To say which line or file it is, catch `bloodrush.Damaged` and `std.sys.IoError`, as [liar's dice](examples/dice/main.blood) does.

There is no server to run. The file holds when the game began and what the players did. Whoever opens it next works out what happened by itself since then. Leave a game for a week, and a week has passed in it.

## Give an agent a seat

A seat is one player's place in a world. `bloodrush.mcp.serve` turns it into an [MCP](https://modelcontextprotocol.io) server with two tools, `look` and `act`.

```rust
let world = bloodrush.world.World.open("nim.jsonl", Pile { sticks: 21 })?
defer world.close()
let config = mcp.Session.Config.new("nim", "0.1.0")
config.instructions = .Some("Take one to three sticks. Whoever takes the last one wins.")
bloodrush.mcp.serve(mut world, Side.Right, move config)?
```

The server gives an agent the instructions, its view, and its choices. It also says whether the game is over and how long it has gone on. Use the latest `turn` number. If another client acts for the same player, the old number expires even if the view stays the same.

If the server refuses an action, `refused` says why. If the server saves the action but cannot refresh the view, `act` succeeds with a `warning`. Call `look` again. Do not repeat the action.

Liar's dice has such a seat built in. This gives Claude Code the right side of a new table, and you the left.

```sh
claude mcp add dice -- "$PWD/out/dice" "$PWD/duel.jsonl" right agent
out/dice duel.jsonl left person
```

Then start Claude Code in the same folder in a second terminal, and ask it to play dice.

The seat doesn't show your die until the game is over. But the file holds both dice, and an agent that can run commands can read any file that your account can. Claude Code is such an agent. If the game must stay secret, use an agent that can't read files.

## Put it in a web page

Blood also compiles to WebAssembly, so a web page can run the same rules. These commands build [a page that plays Nim](examples/web/index.html) and serve it at http://localhost:8000. The build needs `wasm-ld`, which comes with LLVM's `lld`.

```sh
blood build web --release --cdylib --target wasm32 -o examples/web/nim.wasm
python3 -m http.server --bind localhost --directory examples/web
```

[One function](examples/web/web.blood) connects the page to the engine. The page sends the game so far and an action, both as text. It gets back the longer game, and what the player now sees and may do. The recording is all that the page keeps. After a reload the game goes on, and Undo cuts the last lines off the recording.

Whoever opens the page can read the whole recording. If your game has hidden facts, keep it on a server and send the page only its player's turn.

## Keep your own engine

If another engine keeps the state of the game, implement `Players` and leave out `Rules`. Get a player's turn with `bloodrush.look`. Before you carry out an answer, check it with `turn.judge` against the state as it is by then. Here `scene` is the state of the other engine, and `ask` and `carry_out` are functions of your own.

```rust
let turn = bloodrush.look(scene, Side.Right) ?? { return }
let action = ask(turn)
turn.judge(scene, action)?   // Fails if Right sees something else by now, or if the action is not open.
scene.carry_out(action)
```

[The rules for such an engine](SPEC.md#engines-that-keep-their-own-state) are short.

## Add it to your project

Pin the compiler first, with `toolchain: "0.0.23"` in your `package.blood`. Then run these in the folder of your package.

```sh
blood pkg add github:futuretyler/bloodrush --branch=main --path=bloodrush
blood pkg add github:futuretyler/bloodrush --branch=main --path=bloodrush/world --name=bloodrush.world --caps=Clock,Fs
```

`bloodrush.mcp` first needs a line in your `package.blood`, because its own dependency uses standard input and output.

```rust
grants: [Grant { via: ["bloodrush.mcp", "mcp.stdio"], caps: [.Stdio] }]
```

```sh
blood pkg add github:futuretyler/bloodrush --branch=main --path=bloodrush/mcp --name=bloodrush.mcp --caps=Clock,Fs,Stdio
```

| Package | What it adds | What it needs |
|---|---|---|
| `bloodrush` | Rules, runs, recordings, `check` | Nothing |
| `bloodrush.world` | A run in a file that processes share | `bloodrush` |
| `bloodrush.mcp` | An agent's seat at a world | `bloodrush` and `bloodrush.world` |

`caps` lists what a package may reach on your machine. `bloodrush` may reach nothing.

In a workspace, put `grants` and `toolchain` into `workspace.blood` instead. To take a newer engine later, set `toolchain` to the version that this page names by then, and run `blood pkg update`.

Blood builds C libraries too, so an engine in another language can use your game. Export a function like [`nim_play`](examples/web/web.blood). `blood guide ffi` has the details.

You may use, change, and sell Bloodrush under the [MIT license](LICENSE).

## Speed

`blood bench bloodrush` measures the engine with [sixteen units on a grid](tests/toys/grid.blood). These are medians of five runs on an Apple M4 Pro in Low Power Mode.

| What | Time |
|---|---|
| Replay an act | 0.9 ns |
| Check an action, carry it out, and add it to the run | 25 ns |
| Work out a turn | 29 ns |
| Work out a turn and answer it | 62 ns |
| Jump to any moment in a run of 100,000 acts | 3.9 µs |
| Write an act to a recording | 0.6 µs |
| Read an act from a recording, check it, and play it | 0.8 µs |

An act in a world also waits for the disk, about 4 ms on this machine.

## Read on

- `blood map --sig 'bloodrush.*'` lists every public name, and `blood show bloodrush.Run --docs` explains one. Run them here or in your project.
- [SPEC.md](SPEC.md) has what the engine promises, what it asks of you, and its limits.
- [VISION.md](VISION.md) has the ideas behind it.
- [AGENTS.md](AGENTS.md) says how to work on it.
