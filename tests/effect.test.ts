import assert from "node:assert/strict";
import { test } from "node:test";
import { Context, Effect, Exit, Layer, Scope } from "effect";
import type { DecisionRequest } from "../packages/agent/decide.ts";
import { createEffectRuntime } from "../packages/agent/effect.ts";

type Action = "plus" | "hold";
type Request = DecisionRequest<number, Action>;
const turn = {
  actor: "a", offer: { observation: 10, choices: ["plus", "hold"] }, fallback: "hold", timeoutMs: 1000,
} as const;

test("one provider serves multiple turns and releases its resource when the game exits", async () => {
  class Provider extends Context.Service<Provider, (request: Request) => unknown>()("Provider") {}
  const events: Array<"open" | "close" | Request> = [];
  const provider = Layer.effect(Provider)(Effect.acquireRelease(
    Effect.sync(() => {
      events.push("open");
      return (request: Request) => {
        events.push(request);
        return { id: request.id, action: "plus" };
      };
    }),
    () => Effect.sync(() => { events.push("close"); }),
  ));
  const play = Effect.gen(function* () {
    const runtime = yield* createEffectRuntime((request: Request) =>
      Effect.map(Provider, (choose) => choose(request)));
    const first = yield* Effect.promise(() => runtime.decide(turn));
    class NextTurn {
      actor = turn.actor;
      get offer() { return turn.offer; }
      fallback = turn.fallback;
      timeoutMs = turn.timeoutMs;
    }
    const second = yield* Effect.promise(() => runtime.decide(new NextTurn()));
    assert.equal(first?.action, "plus");
    assert.equal(second?.action, "plus");
    assert.notEqual(first?.id, second?.id);
    return [first.id, second.id] as const;
  });
  const [first, second] = await Effect.runPromise(play.pipe(Effect.scoped, Effect.provide(provider)));
  assert.deepEqual(events, [
    "open",
    { id: first, actor: "a", ...turn.offer },
    { id: second, actor: "a", ...turn.offer },
    "close",
  ]);
});

test("closing the runtime discards pending decisions and prevents new ones", async () => {
  const started = Promise.withResolvers<void>();
  let interrupted = false;
  const { pending, runtime } = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* createEffectRuntime((_request: Request) =>
      Effect.promise<void>((signal) => new Promise(() => {
        signal.addEventListener("abort", () => { interrupted = true; }, { once: true });
        started.resolve();
      })));
    const pending = runtime.decide(turn);
    yield* Effect.promise(() => started.promise);
    return { pending, runtime };
  })));
  assert.equal(interrupted, true);
  assert.equal(await pending, null);
  assert.equal(await runtime.decide(turn), null);
});

test("each turn releases its own resources, including on cancellation and timeout", async () => {
  const started = Promise.withResolvers<void>();
  let active = 0;
  let turns = 0;
  const play = Effect.gen(function* () {
    const runtime = yield* createEffectRuntime<number, Action>((request) => Effect.gen(function* () {
      yield* Effect.acquireRelease(
        Effect.sync(() => { active++; turns++; }),
        () => Effect.sync(() => { active--; }),
      );
      if (request.actor === "a") return { id: request.id, action: "plus" };
      started.resolve();
      return yield* Effect.never;
    }));
    const first = yield* Effect.promise(() => runtime.decide(turn));
    assert.equal(first?.action, "plus");
    assert.equal(active, 0);

    const stop = new AbortController();
    const pending = runtime.decide({ ...turn, actor: "b", signal: stop.signal });
    yield* Effect.promise(() => started.promise);
    stop.abort();
    assert.equal(yield* Effect.promise(() => pending), null);
    const resumed = yield* Effect.promise(() => runtime.decide(turn));
    assert.equal(resumed?.action, "plus");
    const late = yield* Effect.promise(() => runtime.decide({ ...turn, actor: "b", timeoutMs: 10 }));
    assert.equal(late?.fallback, "timeout");
    assert.equal(late?.action, "hold");
    assert.equal(turns, 4);
    assert.equal(active, 0);
  });
  await Effect.runPromise(Effect.scoped(play));
});

test("the game cannot get a move while another resource is still shutting down", async () => {
  const scope = Effect.runSync(Scope.make());
  const release = Promise.withResolvers<void>();
  const reply = Promise.withResolvers<void>();
  let calls = 0;
  const runtime = Effect.runSync(Scope.provide(createEffectRuntime(({ id }: Request) => {
    calls++;
    return Effect.promise(async () => {
      await reply.promise;
      return { id, action: "plus" };
    });
  }), scope));
  Effect.runSync(Scope.addFinalizer(scope, Effect.promise(() => release.promise)));
  const pending = runtime.decide(turn);
  const closing = Effect.runPromise(Scope.close(scope, Exit.void));
  try {
    reply.resolve();
    assert.equal(await pending, null);
    assert.equal(await runtime.decide(turn), null);
    assert.equal(calls, 1);
  } finally {
    release.resolve();
    await closing;
  }
});
