# What Bloodrush promises

`blood test --list` prints each behavior of the engine as a sentence, and each sentence is a test. This page has the promises behind them, what the engine asks of you, and its limits.

## The promises

1. **Every way to a moment leads to the same state.** Live play, a replay, a jump to an earlier moment, and a copy in another process all go through one function. Each line of a recording ends in a digest, a checksum of the line and of the state it leads to. A machine that computes something else notices at the first line that differs.
2. **What a player is told depends only on their view and on what they did.** That holds for the choices, a refusal, and the end of a wait. Change a hidden fact, and they stay the same. An agent is also told how long the game has gone on, in whole seconds.
3. **An answer counts once, and only while its turn stands.** A turn stands if its player has not acted since and their view is still the same. With `also_stands`, a game can let an answer count although the view has changed.
4. **A confirmed act is never lost.** A world confirms an act when `answer` returns without an error. The act is on the disk by then, and no crash, kill, or power cut takes it back. If two processes answer the same turn, only the first answer counts. An act that was cut off before that may or may not have happened, so look again before you repeat it.
5. **A file that these rules would not have written is refused, and left alone.** The error names the first line that is wrong. There are two exceptions. An unfinished last line, or one with a zero byte in it, looks like an act that a crash cut short. A world drops it, and the next act replaces it. The second exception is the start, which is the first state of the game. No rule checks it, and anybody can write a false start with a digest that matches. If you don't trust a file, check its start yourself with `run.at(bloodrush.Time {})`.
6. **The rules are given no clock, file, network, or random number.** In Blood, the signature of a function names what it needs from the host, and the signatures of `step` and `tick` name nothing. But a few of Blood's functions read a clock without naming it, such as `std.perf.now_ns()`. `bloodrush.check` makes every change twice and compares the two states. It finds a rule that uses such a clock if the states differ.

## What it asks of you

- **Put everything that affects the result into the state.** That includes the seed for chance. If a player's time can run out, it includes the moment when their turn began.
- **Say in the view whose turn it is and whether the game is over.** `choices` and `over` have nothing else to go by.
- **End a game in the rules.** `over` only tells the player. A game has ended when nobody has a choice and nothing is due.
- **Offer at least one action to a player who may act.** `also_allows` permits actions that are not on the list, such as a sentence. But a player without a choice counts as one who can only watch.
- **Let `tick` move `due` past the moment it is given, or to `.None`.** The program stops if more than ten thousand ticks fall on one moment. Overdue ticks all fall on one moment too, so don't let `due` begin far in the past.
- **Use a start, players, and actions that JSON can carry.** It has no NaN, no infinity, and no option inside an option, and Blood reads at most 128 levels of nesting. A world refuses an action that can't be read back. A run finds out when `decode` refuses its recording. But `.Some(.None)`, and `.Some` of a NaN or an infinity, come back as `.None`, often without an error.
- **Prefer whole numbers.** Two machines, or two versions of Blood, may not agree on the last digit of a sine. The digest shows that they differ, but it can't correct them.
- **Keep old rules for old recordings.** After a change to the rules, a recording is refused at the first line that comes out differently. Earlier recordings lack the `after` checksum on the first line, so that line cannot detect a change to the result at time zero. What has happened in a world since its last act has no line yet, so new rules change that without an error. Put a version of the rules into the start if you plan to change them.

## Engines that keep their own state

Such an engine implements `Players` and asks with `bloodrush.look`. These rules are for its side.

1. Show the turn, and nothing else, to whoever decides. It holds the player, their view, and their choices.
2. An answer changes nothing until your engine carries it out.
3. Ask `turn.judge` right before that, with the state as it is by then. It refuses an answer that came too late, and an action that is no longer open.
4. Use a turn once, and drop it on a restart. `judge` compares views, so it can't tell a second answer from the first if the player sees no difference.
5. Set your own time limit, and decide what happens without an answer.

## Limits

- **How long a reply takes is not a secret.** The more happens out of a player's sight, the longer the next reply can take. If you seat strangers and that matters, make your program take the same time for every reply.
- **A recording holds every hidden fact.** When a world opens, it checks the file's permission bits. It refuses group or other read or write access. Keep the file private after opening it and check any separate access control lists yourself. An agent that runs under the owner's account can read the file too. A web page that keeps a recording shows it to whoever opens the page.
- **A world lives on one machine.** Processes share it through file locks, and the engine needs a hard link to begin a new world. So keep the file on a local disk. A world lets any process that opens it act for any player. To seat somebody elsewhere, run a program next to the file that checks who they are and sends them only their own turn.
- **Nobody plays for a player who is away.** Let `due` end their turn if the others should not have to wait.
- **A world trusts the system clock.** If somebody acts while the clock is ahead, or looks then and acts later, the game keeps that time until the clock has caught up.
- **Opening a world plays it from the start.** A world that ticks sixty times a second also has to make up for every tick that nobody saw.
- **Nothing else may write to the file.** A process that has it open notices when a new line is wrong. It also notices when the file gets shorter, but it can't say which line is missing. It doesn't read old lines again, and it can't tell that another file has taken the name.
- **A process killed while it begins a world can leave a draft in the same folder.** The name looks like `.table.jsonl.blood-tmp-123-1`. You can delete it.
- **A world needs a file it can write.** Read a finished one with `bloodrush.Run.decode`. A recording can become a world only if you set `run.born` before you encode it.
- **A turn doesn't know which game it came from.** Drop old turns when you begin a new game or call `run.rewind`. After that, an old answer can count, or be refused, for no reason that its player can see.
- **A mistake in your rules stops the program.** If `step` or `tick` fails, such as on an overflow, the file of a world stays as it was. Correct the rule, and the world goes on.
- **An agent's seat does one thing at a time.** While it waits, for up to 50 seconds, it hears nothing else from the client.
- **`bloodrush.check` is for small games.** It keeps each state in memory and gives up at a million. It doesn't try what only `also_allows` permits, and acts take no time in it.
- **Blood decides where this runs.** That is macOS 15 or later on Apple Silicon, and Linux on x86-64 and arm64. The core, `bloodrush`, also runs as WebAssembly.
