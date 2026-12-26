# Working on Bloodrush

Before changing the engine, read the [vision](VISION.md) and [specification](SPEC.md). Bloodrush uses [Blood](https://github.com/anomalyco/blood/tree/v0.0.23/docs/guide) and follows [Blood's house style](https://github.com/anomalyco/blood/blob/v0.0.23/docs/style.md).

## Choose the right package

| Directory | Purpose |
|---|---|
| [`bloodrush`](bloodrush) | Rules, turns, runs, recordings, the checker |
| [`bloodrush/world`](bloodrush/world) | A run in a file that processes share |
| [`bloodrush/mcp`](bloodrush/mcp) | A Model Context Protocol server for one player |
| [`examples`](examples) | Playable games and sample rules |
| [`tests/toys`](tests/toys) | Neutral games for the engine's tests |
| [`tests/race`](tests/race) | A crash test that stops writers and checks for lost acts |

- Keep application rules, assets, and file formats outside the engine. Use the neutral games in tests.
- Before you move simulation code from a game into Bloodrush, check [all three conditions](VISION.md#what-belongs-in-bloodrush).
- Route every state change through `change` in [`bloodrush/run.blood`](bloodrush/run.blood). Live play and replay share that function.
- Keep clocks, files, and processes out of `bloodrush`. The manifest still allows calls to `std.perf.now_ns()`.
- Check external data where it enters. Give a player only their view and the choices that follow from it.
- Put an optional interface in a package of its own.

## Check a change

[Install Blood](https://github.com/anomalyco/blood#get-started). It selects the compiler version in [`workspace.blood`](workspace.blood). If Blood needs to download that version without an interactive prompt, set `BLOOD_TOOLCHAIN_AUTO=1`.

```sh
blood pkg fetch
blood check
blood lint
blood test
```

- Name each test with a sentence that describes the expected behavior. Break the code it guards, confirm the test fails, and restore the code.
- If you change how the engine updates game state, follow [Change a mechanic](.agents/skills/change-mechanic/SKILL.md).
- If you change code that runs for every act, run `blood bench bloodrush` before and after. Report both, and what limits the speed.
- For changes to `bloodrush/world`, run `blood build tests/race --release -o out/race && out/race "$(mktemp -d)/race.jsonl"`.
- If you change `examples/web`, build [the page](README.md#put-it-in-a-web-page) and play a game. CI only checks that it opens.
- If you change a public name, use it from a package outside this workspace. Commit first. Then add the engine to that package, with a `file://` URL that points to your clone. Blood permits that with `BLOOD_PKG_ALLOW_LOCAL=1`.
- If you remove a feature, check that the rest still works and that the feature is gone.

## Update Blood

Search for the old version with `git grep`. Check links and comments too. Open each updated link, then run `blood pkg update`.

The [Monday check](.github/workflows/newest-blood.yml) tests two cases.

- If **A newcomer can build it** fails because Blood rejects the pinned version, update the pin immediately. A fresh installation cannot build the engine.
- If only **It works with the newest Blood** fails, the pinned version still builds. Resolve the incompatibility before upgrading.

After 60 days of repository inactivity, GitHub disables scheduled runs. Reenable the workflow when you return.
