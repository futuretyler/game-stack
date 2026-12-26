# Bloodrush

Bloodrush is a game engine written in [Blood](https://github.com/anomalyco/blood). People, scripts, and AI agents play by the same rules. Bloodrush records each move so you can replay a game or try a different ending. Your program handles input, graphics, and sound.

A game can run [in memory](#play-and-replay-a-game), [in a file shared by several processes](#share-a-world), or [in a web page](#put-it-in-a-web-page). If you already have a game engine, you can [keep your own state](#keep-your-own-engine).

## Try liar's dice

[Install Blood](https://github.com/anomalyco/blood#get-started) and clone this repository. The [workspace](workspace.blood) selects Blood 0.0.23. From the repository root, build [liar's dice](examples/dice) and take the left seat.

```sh
blood pkg fetch
blood build dice.main --release -o out/dice
out/dice table.jsonl left person
```

The game shows your die and a numbered list of bids. Leave that terminal open. In a second terminal, run this command from the same folder to give the right seat to a script.

```sh
out/dice table.jsonl right script
```

Type a choice number in the first terminal. For example, `3` selects `1 or more showing 4` on the first turn. That bid claims at least one of the two hidden dice shows four.

To raise, increase the count or keep the count and increase the face value. Call **Liar!** to challenge a bid. You win the challenge if the bid is false. Each player has ten minutes per turn.

Both processes use `table.jsonl`. Reuse the file to resume the game. Choose a new filename for a new game. You can also [give a seat to an agent](#give-an-agent-a-seat).

## Write a game

In [Nim](examples/nim/nim.blood), two players take turns removing one to three sticks. Whoever takes the last stick wins.

`Pile` holds the full state. `Seen` holds one player's view. Implement `Players` to build the view and list legal actions. Implement `Rules` to apply an action after Bloodrush accepts it.

```blood
@derive(Copy, Eq, Hash, Show, std.Json) pub enum Side { Left, Right }

@derive(Copy, Eq, Hash, Show, std.Json) pub struct Pile { pub sticks: u64, pub turn: Side = .Left }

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

`choices` receives only the view. This matters in games like liar's dice, where a list of legal bids must never reveal a hidden die. For actions you cannot list, such as free text, use [`also_allows`](SPEC.md#player-views-and-turns).

## Play and replay a game

A `Run` holds the state and the history of accepted actions. Each accepted action becomes an `Act` with a player and a time.

Use `act` for immediate input. If a player needs time to decide, call `look` and keep the returned `Turn`. It contains the player's view and choices. Pass it to `answer` with the player's choice.

In this [test](examples/nim/nim_tests.blood), Left takes two sticks from a pile of six. Right sees four sticks and takes three. A second answer to the same turn fails with `Stale`.

```blood
test "a Nim turn accepts only one answer" {
    let run: bloodrush.Run<Pile, Side, u64> = bloodrush.Run.new(Pile { sticks: 6 })
    run.act(.Left, 2)?
    let turn = run.look(.Right) ?? { assert false }
    assert turn.view == Seen { sticks: 4, your_turn: true }
    assert turn.choices == [1, 2, 3]
    run.answer(turn, 3)?
    assert (try run.answer(turn, 3)) is .Err(.Stale)
    assert run.at(bloodrush.Time { ns: 1 }).sticks == 4
    let copy: bloodrush.Run<Pile, Side, u64> = bloodrush.Run.decode(run.encode())?
    assert copy.state() == run.state()
}
```

Each act advances game time by one nanosecond. Here, `at` reads the state just after Left's move without changing the run. Use `rewind` to discard later moves and play a different ending.

`encode` writes a recording and `Run.decode` replays it. The [recording format](SPEC.md#recordings) also supports updates between copies of a run.

### Check every choice

For a small game, `bloodrush.check` can try every listed choice for each player. Give it the starting states, the players, and a condition that must hold in every state.

```blood
test "every game of nim ends with the last stick" {
    assert bloodrush.check([Pile { sticks: 6 }], [Side.Left, .Right]) { pile, over => over == (pile.sticks == 0) } == 12
}
```

The checker finds 12 states. At six sticks, `turn` is always `Left`. At five, it is always `Right`. Each count from four down to zero can occur with either value of `turn`.

The test also checks that play ends exactly when the pile is empty. If the condition fails, the checker reports the shortest path to the failure. See [what the checker covers](SPEC.md#the-rule-checker).

Run `blood test nim` from the repository root to run both tests. To use these rules in a new package, [add Bloodrush to your project](#add-it-to-your-project).

## Schedule changes

Implement `due` to say when the next change must happen and `tick` to apply it. In [liar's dice](examples/dice/dice.blood), each move sets `table.since` to the time of the act. The next player loses if the deadline passes.

```blood
    fn due(table: Table) -> Option<bloodrush.Time> {
        if table.winner is .None { .Some(table.since.after(PATIENCE)) } else { .None }
    }

    fn tick(mut table: Table, _at: bloodrush.Time) { table.winner = .Some(table.turn.other()) }
```

In memory, your program advances game time. To follow a clock, start a timer once and call `advance` in your loop.

```blood
let clock = std.time.Timer.start()
while !finished() {
    run.advance(bloodrush.Time { ns: clock.elapsed_ns() })
    draw(run.state())
    std.time.sleep(std.time.millis(5))
}
```

Your program supplies `finished` and `draw`. Bloodrush processes every missed tick. To pause, stop counting elapsed time too. A [world](#share-a-world) follows the system clock for you.

For a random starting position, store the result in the initial state. Liar's dice [rolls both dice before play](examples/dice/main.blood). For chance during play, keep a seed in the state. Use `std.rand.seeded` to draw the result and the next seed so replay makes the same choices. Keep the seed out of player views.

## Share a world

A `World` is a run that several processes can share on one machine. The first process creates the file. Later processes load the same game and apply any missed ticks. No server needs to stay up between moves.

Keep the file private. It contains every player's hidden information. `World.open` returns `Denied` if the group or other accounts have read or write permissions. For a file you own, `chmod 600 nim.jsonl` restricts those permissions to the owner.

Add [`bloodrush.world`](#add-it-to-your-project) to the package with the Nim rules. This program plays Left. It takes the first listed choice and waits for Right to play.

```blood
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

The loop waits for a change in Left's view and checks again after a minute. If another process plays for Left, the wait ends too. On `Stale`, the loop gets a fresh turn.

A successful `answer` means the act is on disk. After a write error, check the world before retrying. See [answers and recovery](SPEC.md#answers-and-recovery).

## Give an agent a seat

The [`bloodrush.mcp` package](#add-it-to-your-project) uses the [Model Context Protocol (MCP)](https://modelcontextprotocol.io) to let an agent play one side of a world. Run one process per client. Build this second program with the Nim rules to give an agent the right seat.

```blood
pub fn main()
    needs { std.sys.Clock, std.sys.Fs, std.sys.Stdio }
    fails { std.sys.IoError, bloodrush.Damaged, mcp.Error, mcp.stdio.Error } {
    let world = bloodrush.world.World.open("nim.jsonl", Pile { sticks: 21 })?
    defer world.close()
    let config = mcp.Session.Config.new("nim", "0.1.0")
    config.instructions = .Some("Take one to three sticks. Whoever takes the last one wins.")
    bloodrush.mcp.serve(mut world, Side.Right, move config)?
}
```

The agent has two tools.

- `look` returns the player's view, listed choices, turn number, game time, and whether the game is over.
- `act` takes the latest `turn` number and an `action`. The `refused` field explains a refusal. A `warning` means the action counted but the view may be stale. In that case, call `look` again. Do not repeat the action.

Both tools accept a `wait` of up to 50 seconds. After a move, `act` waits only if play continues and the player has no listed choices.

### Play liar's dice with Claude Code

The dice example includes an agent seat. The tools hide your die until the game ends, but an agent with file access can read both dice. For a private game, use a client that cannot read the file.

After you [build the example](#try-liars-dice), run these commands in the repository root.

```sh
claude mcp add dice -- "$PWD/out/dice" "$PWD/duel.jsonl" right agent
out/dice duel.jsonl left person
```

Start Claude Code in a second terminal in the same folder and ask it to play dice.

## Put it in a web page

The [Nim page](examples/web/index.html) runs the same rules as WebAssembly. The build needs `wasm-ld` from LLVM's `lld`. If the linker is outside your command path, set `BLOOD_WASM_LD` to its full path.

```sh
blood build web --release --cdylib --target wasm32 -o examples/web/nim.wasm
python3 -m http.server --bind localhost --directory examples/web
```

Open [Nim](http://localhost:8000) and choose how many sticks to take. The page sends the recording and your move to [`nim_play`](examples/web/web.blood). It saves the updated recording in the browser so you can reload the page. **Undo** removes your last move and the script's reply.

Anyone who can open the page can read the recording. For games with secrets, keep the state on a server and send each player only their turn.

## Keep your own engine

If your engine owns the state, implement `Players` and skip `Rules`. Get a turn with `bloodrush.look(state, player)`. Call `turn.judge(state, action)` with the latest state immediately before applying the action.

Your engine must [prevent duplicate answers and handle timeouts](SPEC.md#engines-that-keep-their-own-state). For a game written in another language, see `blood guide ffi` and the [`nim_play` export](examples/web/web.blood).

## Add it to your project

In your Blood package, select the compiler version and add the core. The core needs no access to the host.

```sh
blood toolchain use 0.0.23
blood pkg add github:futuretyler/bloodrush --branch=main --path=bloodrush
```

For shared files, add `bloodrush.world`. The `--caps` flag grants access to the clock and file system.

```sh
blood pkg add github:futuretyler/bloodrush --branch=main --path=bloodrush/world --name=bloodrush.world --caps=Clock,Fs
```

For agent seats, add both packages above. Then grant `mcp.stdio` access to standard input and output. Put the grant in `package.blood`, or in `workspace.blood` if you use a workspace.

```blood
grants: [Grant { via: ["bloodrush.mcp", "mcp.stdio"], caps: [.Stdio] }]
```

Now add `bloodrush.mcp`.

```sh
blood pkg add github:futuretyler/bloodrush --branch=main --path=bloodrush/mcp --name=bloodrush.mcp --caps=Clock,Fs,Stdio
```

To update later, select the compiler version in [`workspace.blood`](workspace.blood) and run `blood pkg update`.

## Reference

- Run `blood map --sig 'bloodrush.*'` to list public names. Use `blood show bloodrush.Run --docs` to read the documentation for one type.
- Run `blood bench bloodrush` to [measure the engine](bloodrush/bench_tests.blood) with [16 units on a grid](tests/toys/grid.blood). Each `act_n` and `replay_n` iteration covers 100,000 acts. Encoding and decoding each cover 1,000. These measurements exclude disk writes.
- [Specification](SPEC.md) covers game time, privacy, replay, and file recovery.
- [Vision](VISION.md) explains which parts belong in the engine.
- [Contributor guide](AGENTS.md) lists the checks for a change.

Bloodrush uses the [MIT license](LICENSE).
