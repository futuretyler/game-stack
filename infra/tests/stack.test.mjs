import assert from "node:assert/strict";
import { test } from "node:test";
import * as Alchemy from "alchemy";
import { Effect, Layer } from "effect";
import { resources } from "../alchemy.run.ts";

test("the Alchemy stack keeps both configurations private and protects stored data", async () => {
  for (const main of [undefined, "./tests/worker.ts"]) {
    const stack = Alchemy.Stack("Local", { providers: Layer.empty, state: Alchemy.inMemoryState() }, resources(main));
    const spec = await Effect.runPromise(stack.pipe(Effect.provideService(Alchemy.Stage, "test"), Effect.scoped));
    assert.equal(spec.resources.Game.Props.workersDev, false);
    assert.equal(spec.resources.Game.Props.main, "./cloudflare/recordings.ts");
    assert.equal(spec.resources.Game.RemovalPolicy, "protect");
    assert.equal(spec.resources.Recordings.RemovalPolicy, "protect");
    const bindings = spec.bindings.Game.flatMap((b) => b.data.bindings);
    assert.ok(bindings.some((b) => b.type === "r2_bucket" && b.name === "RECORDINGS"));
    assert.equal(bindings.some((b) => b.type === "durable_object_namespace"), false);
    if (main) {
      const host = spec.resources.WorldHost;
      assert.equal(host.RemovalPolicy, "protect");
      assert.equal(host.Props.main, main);
      assert.equal(host.Props.workersDev, false);
      const bindings = spec.bindings.WorldHost.flatMap((b) => b.data.bindings);
      const worlds = bindings.find((b) => b.name === "WORLDS");
      assert.equal(worlds.type, "durable_object_namespace");
      assert.equal(worlds.className, "World");
      assert.equal(worlds.storage, "sqlite");
      assert.equal(bindings.some((b) => b.type === "r2_bucket"), false);
    } else {
      assert.equal(spec.resources.WorldHost, undefined);
    }
  }
});
