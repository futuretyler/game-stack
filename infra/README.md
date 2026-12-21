# Host recordings and persistent worlds

Use this package when a game needs a save slot across devices or a world that can advance while everyone is offline. A local game can omit the entire directory. The engine has no Cloudflare or Alchemy dependency.

[Alchemy](alchemy.run.ts) defines a private Cloudflare Worker and an R2 bucket for recordings. To run worlds, supply your game rules and enable a second Worker. It routes each owner and world name to a Durable Object that stores state, accepted actions and the next turn.

## Check the host locally

Run these commands from the repository root with the [project's Node.js version](../.nvmrc). The host links to the built engine.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir infra install --frozen-lockfile --ignore-scripts
pnpm --dir infra check
```

The checks inspect both Alchemy configurations and run the Workers in Miniflare, Cloudflare's local runtime. They need no account or credentials. They cover private save slots, offline turns, competing actions, failed writes, replay and recovery after eviction.

## Connect a game server

Give your server Worker a private [service binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/) named `SAVES` that targets the stack's `worker` output. The services trust their caller. Authenticate the player, choose the owner on the server and check access to each slot or world. Return only the views and actions that player may see.

Use stable identifiers of 1 to 128 ASCII letters, digits, underscores or hyphens. Never let a client pick another owner's identifier. Limit request sizes on the server.

```ts
import { createPersistence } from "game-stack/persistence"
import { recordingStore } from "./store.ts"

const saves = createPersistence(recordingStore(env.SAVES, owner, slot), codec)
```

Supply a codec that checks the recording's format, rules version and contents. Each save replaces one [R2 object](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/). If `save` returns `unconfirmed`, read the slot before retrying. Separate clients can overwrite each other's saves. For concurrent play, submit actions to the world instead.

## Enable persistent worlds

Define [`WorldRules<State, Action>`](cloudflare/world.ts) in `infra/rules.ts`. Create `infra/worker.ts` with these exports.

```ts
import { persistentWorld } from "./cloudflare/world.ts"
import { rules } from "./rules.ts"

const { World, WorldService } = persistentWorld(rules)
export { World, WorldService as default }
```

Change the last argument of `Alchemy.Stack` in [alchemy.run.ts](alchemy.run.ts) from `resources()` to `resources("./worker.ts")`. Keep the class name `World` stable across deployments.

- Set `initial` to immutable, serializable state. Use the same pure `step` for live play and replay. Change `version` when those rules become incompatible. Existing worlds refuse to resume under a different version. Migrate them or start a new world.
- Check stored state and action formats with the type guards `isState` and `isAction`. In `accepts`, check whether the action is legal for the current state and its source, `player` or `alarm`. The server must also check who can act.
- Return a positive whole number of milliseconds from `delayMs` to schedule one turn, or `null` to sleep. Each accepted action sets a new schedule. A late wake takes one turn.
- Use `propose(state, revision)` to return an action or a promise. For an agent, pass only its observation and legal choices to [`decideFor`](../README.md#ask-an-actor-for-a-decision) and set a timeout. An invalid proposal schedules another attempt without advancing the revision.

Bind the server's `WORLD_HOST` to the stack's `worldHost` output. Import the entry points as types to keep the rules and Cloudflare runtime out of the calling code.

```ts
import type Recordings from "./cloudflare/recordings.ts"
import type WorldService from "./worker.ts"

type Env = {
	SAVES: Service<Recordings>
	WORLD_HOST: Service<typeof WorldService>
}
```

Call these methods through `env.WORLD_HOST`.

| Method | Result |
| --- | --- |
| `open(owner, world)` | Starts or resumes the world. Returns `version`, `state`, `revision` and `nextAt`. The next turn is a Unix timestamp in milliseconds. An idle world has `nextAt: null`. |
| `apply(owner, world, revision, input)` | Returns `accepted` with a new `snapshot`, `invalid` for an illegal action or `stale` for a missing world or outdated revision. Reopen before choosing another action after a conflict. |
| `recording(owner, world, page)` | Returns `{ initial, actions }`, `null` for a missing page or `{ status: "invalid" }` for an invalid index. Pages start at zero and hold up to 64 actions. |

All three methods return `{ status: "incompatible" }` for a different rules version. Invalid identifiers, storage errors and corrupt records reject the call. If the result of a write is uncertain, reopen the world and check the revision and history before acting again.

The world commits the snapshot, recording page and alarm in one [storage transaction](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). Keep each snapshot and each full page within [storage limits](https://developers.cloudflare.com/durable-objects/platform/limits/). Replay a page with `simulate(step, initial, actions)`. Exporting a page to R2 is a separate save. The host retains all history, so budget for storage as the world grows.

Cloudflare can [deliver an alarm more than once](https://developers.cloudflare.com/durable-objects/api/alarms/). The world checks the revision and due time again after the controller replies. Keep irreversible work out of `propose` because it can run more than once. If the controller throws and retries run out, the next `open` restores the missing alarm.

## Plan a deployment

Configure an Alchemy profile for your Cloudflare account. From `infra/`, run `pnpm exec alchemy plan --stage dev` and review the account and resources. To create them, run `pnpm exec alchemy deploy --stage dev`. Cloudflare usage can incur charges. Keep the local deployment state in `.alchemy/` private and backed up.

Both Workers disable public URLs. Alchemy blocks removal of either Worker and the bucket. Switching back to `resources()` after enabling worlds will fail the plan. Keep that protection in place. [Deleting the World class](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/) permanently erases its worlds and recordings.

## When to add other Cloudflare services

Use [Dynamic Workers](https://developers.cloudflare.com/dynamic-workers/) if players or agents supply executable rules at runtime. Restrict [network access](https://developers.cloudflare.com/dynamic-workers/usage/egress-control/) and expose only the operations that code needs. An agent that returns an action needs no code execution.

Use [Artifacts](https://developers.cloudflare.com/artifacts/) when creators need Git history or forks of a game project. The stack uses R2 for recording files and Durable Objects for live state. It provisions neither Dynamic Workers nor Artifacts.
