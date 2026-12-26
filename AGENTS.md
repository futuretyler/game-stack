# Working on Bloodrush

Read the [vision](VISION.md) and [what the engine promises](SPEC.md) before you change the engine. It is written in [Blood](https://github.com/anomalyco/blood/tree/v0.0.23/docs/guide) and follows [Blood's house style](https://github.com/anomalyco/blood/blob/v0.0.23/docs/style.md).

## Know where things go

| Package | What it holds |
|---|---|
| [`bloodrush`](bloodrush) | Rules, turns, runs, recordings, the checker |
| [`bloodrush/world`](bloodrush/world) | A run in a file that processes share |
| [`bloodrush/mcp`](bloodrush/mcp) | An agent's seat at a world |
| [`examples`](examples) | Games to copy from |
| [`tests/toys`](tests/toys) | Neutral games for the engine's tests |
| [`tests/race`](tests/race) | A program that kills writers at work |

- Keep application rules, assets, and file formats outside the engine. Use the neutral games in tests.
- Before you move simulation code from a game into Bloodrush, check [all three conditions](VISION.md#what-belongs-in-bloodrush).
- Change a state in one place only: `change` in [`bloodrush/run.blood`](bloodrush/run.blood). Live play and replay both go through it.
- Keep clocks, files, and processes out of `bloodrush`. Its manifest allows none, but nothing stops a call to `std.perf.now_ns()`.
- Check external data where it enters. Give a player only their view and the choices that follow from it.
- Put an optional interface in a package of its own.

## Check a change

Install Blood. It fetches the compiler version that [`workspace.blood`](workspace.blood) names. A newer Blood asks first, or refuses and says how to go on. Where it can't ask, set `BLOOD_TOOLCHAIN_AUTO=1`.

```sh
blood pkg fetch
blood check
blood lint
blood test
```

- Name a test with a sentence that a user can rely on. Then break the line it guards, and watch it fail.
- If you change how a state changes, follow [Change a mechanic](.agents/skills/change-mechanic/SKILL.md).
- If you change code that runs for every act, run `blood bench bloodrush` before and after. Report both, and what limits the speed.
- If you change `bloodrush/world`, run the race too: `blood build tests/race --release -o out/race && out/race "$(mktemp -d)/race.jsonl"`.
- If you change `examples/web`, build [the page](README.md#put-it-in-a-web-page) and play a game. CI only checks that it opens.
- If you change a public name, use it from a package outside this workspace. Commit first. Then add the engine to that package, with a `file://` URL that points to your clone. Blood permits that with `BLOOD_PKG_ALLOW_LOCAL=1`.
- If you remove a feature, check that the rest still works and that the feature is gone.
- If you change the version of Blood, search for the old number with `git grep`, because links and comments name it too. Open each link, because Blood moves its pages. Then run `blood pkg update`.
- Every Monday, [a check](.github/workflows/newest-blood.yml) tries the newest Blood. If `A newcomer can build it` fails because Blood refuses the version, nobody new can build the engine, so change the version at once. If only `It works with the newest Blood` fails, the engine still builds, but the next change of version needs more than a new number. After 60 days without activity here, GitHub turns the check off. Turn it on again when you come back.
