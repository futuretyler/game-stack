import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createPersistence } from "game-stack/persistence";
import { simulate } from "game-stack";
import { recordingStore } from "../store.ts";
import { step } from "./step.ts";
import { replayPage, startWorld } from "./server.ts";

async function start(t, entry, worlds = false, outbound) {
  const alarms = [];
  const handler = (request) => {
    if (request.url === "https://agent.invalid/finished") {
      alarms.shift()?.resolve(request.json());
      return new Response(null);
    }
    if (request.url === "https://agent.invalid/choice" && outbound) return outbound();
    throw new Error("Unexpected network call");
  };
  const bundle = await build({
    entryPoints: [entry], bundle: true, write: false, format: "esm", external: ["cloudflare:workers"],
  });
  const mf = new Miniflare({
    cf: false,
    workers: [{
      dev: { outboundService: { type: "fetcher", handler } },
      config: {
        name: "game",
        compatibilityDate: "2026-12-01",
        manifest: { mainModule: "worker.mjs", modules: {
          "worker.mjs": { type: "esm", contents: bundle.outputFiles[0].text },
        } },
        env: worlds
          ? { WORLDS: { type: "durable-object", worker: "game", exportName: "World" } }
          : { RECORDINGS: { type: "r2", name: "recordings" } },
        exports: worlds ? { World: { type: "durable-object", storage: "sqlite" } } : {},
      },
    }],
  });
  t.after(() => mf.dispose());
  const nextAlarm = () => {
    const signal = Promise.withResolvers();
    alarms.push(signal);
    return signal.promise;
  };
  return { service: await mf.getWorker(), mf, nextAlarm };
}

test("a recording saved through one client replays on another and stays private to its owner", async (t) => {
  const { service, mf } = await start(t, "cloudflare/recordings.ts");
  const codec = {
    encode: JSON.stringify,
    decode(text) {
      const data = JSON.parse(text);
      if (data.initial !== 10 || !Array.isArray(data.actions) || !data.actions.every(Number.isSafeInteger)) {
        throw new Error("Invalid recording");
      }
      return data;
    },
  };
  const client = (binding, owner) => createPersistence(recordingStore(binding, owner, "slot"), codec);
  const saves = client(service, "one");
  assert.equal((await saves.load()).status, "missing");
  assert.equal((await saves.save({ initial: 10, actions: [3, -2, 5] })).status, "saved");
  assert.equal((await saves.save({ initial: 10, actions: ["bad"] })).status, "invalid");
  const other = await mf.getWorker();
  assert.equal((await client(other, "two").load()).status, "missing");
  const { value } = await client(other, "one").load();
  const step = (state, delta) => state + delta;
  assert.equal(simulate(step, value.initial, value.actions, 2), 11);
  assert.equal(simulate(step, value.initial, value.actions), 16);
  await assert.rejects(async () => service.read("one/../two", "slot"), /Invalid identifier/);
});

test("a world advances without clients, stops on schedule and recovers after eviction", { timeout: 6000 }, async (t) => {
  const { service, mf, nextAlarm } = await start(t, "tests/worker.ts", true);
  const complete = Promise.all([nextAlarm(), nextAlarm()]);
  const { first, snapshot } = await startWorld(service, "one", "w");
  assert.equal(first.revision, 0);
  assert.equal(first.state, 10);
  assert.equal(typeof first.nextAt, "number");
  assert.equal(snapshot.state, 12);
  const [intermediate, final] = await complete;
  assert.equal(intermediate.state, 15);
  assert.equal(final.state, 13);
  await mf.unsafeEvictDurableObject("game", "World", { name: "one/w" });
  const last = await service.open("one", "w");
  assert.equal(last.revision, 3);
  assert.equal(last.state, final.state);
  assert.equal(last.nextAt, null);
  assert.equal(last.version, "v1");
  const recording = await service.recording("one", "w", 0);
  assert.equal(recording.initial, 10);
  assert.deepEqual(recording.actions, ["start", "plus", "minus"]);
  assert.equal(simulate(step, recording.initial, recording.actions, 2), intermediate.state);
  assert.notEqual(simulate(step, recording.initial, ["start", "minus"], 2), intermediate.state);
  assert.equal(await replayPage(service, "one", "w", 0), last.state);
  const recordings = await start(t, "cloudflare/recordings.ts");
  const archive = recordingStore(recordings.service, "one", "w-v1-3");
  await archive.write(JSON.stringify(recording));
  assert.equal(await archive.read(), JSON.stringify({ initial: 10, actions: ["start", "plus", "minus"] }));
  assert.equal((await service.open("two", "w")).revision, 0);
});

test("only one player commits a revision and a late controller cannot overwrite it", { timeout: 6000 }, async (t) => {
  const pending = Promise.withResolvers();
  const reply = Promise.withResolvers();
  const { service, nextAlarm } = await start(t, "tests/worker.ts", true, async () => {
    pending.resolve();
    return reply.promise;
  });
  const complete = nextAlarm();
  const open = () => service.open("a", "w");
  const apply = (revision, action) => service.apply("a", "w", revision, action);
  await open();
  assert.equal((await apply(0, "bad")).status, "invalid");
  assert.equal((await apply(0, "minus")).status, "accepted");
  await pending.promise;
  try {
    const responses = await Promise.all([apply(1, "plus"), apply(1, "plus")]);
    assert.deepEqual(responses.map((r) => r.status).sort(), ["accepted", "stale"]);
  } finally {
    reply.resolve(new Response("plus"));
  }
  await complete;
  assert.equal((await open()).state, 11);
  assert.deepEqual((await service.recording("a", "w", 0)).actions, ["minus", "plus"]);
});

test("a player-only action from an agent is rejected and the next alarm can proceed", { timeout: 6000 }, async (t) => {
  const replies = ["start", "plus"];
  const { service, nextAlarm } = await start(t, "tests/worker.ts", true, () => new Response(replies.shift()));
  const complete = Promise.all([nextAlarm(), nextAlarm()]);
  await service.open("one", "w");
  await service.apply("one", "w", 0, "minus");
  const [rejected, accepted] = await complete;
  assert.equal(rejected.revision, 1);
  assert.equal(rejected.state, 8);
  assert.equal(accepted.revision, 2);
  assert.equal(accepted.state, 11);
  assert.deepEqual((await service.recording("one", "w", 0)).actions, ["minus", "plus"]);
});

test("reopening a world repairs a lost alarm, and an early delivery cannot advance it", async (t) => {
  const { service, mf } = await start(t, "tests/worker.ts", true);
  const worlds = await mf.getDurableObjectNamespace("WORLDS");
  const stub = worlds.getByName("one/w");
  const { nextAt } = await service.open("one", "w");
  await stub.deliver();
  assert.equal(await service.recording("one", "w", 0), null);
  await stub.cancelAlarm();
  assert.equal(await stub.alarmTime(), null);
  const current = await service.open("one", "w");
  assert.equal(current.revision, 0);
  assert.equal(await stub.alarmTime(), nextAt);
});

test("a failed transaction leaves history intact and each new page starts at the previous state", async (t) => {
  const { service, mf } = await start(t, "tests/worker.ts", true);
  const worlds = await mf.getDurableObjectNamespace("WORLDS");
  const stub = worlds.getByName("one/w");
  await service.open("one", "w");
  for (let i = 0; i < 64; i++) {
    const result = await service.apply("one", "w", i, "plus");
    assert.equal(result.status, "accepted");
  }
  const scheduled = await stub.alarmTime();
  assert.equal(typeof scheduled, "number");
  await assert.rejects(async () => service.apply("one", "w", 64, "bad-delay"), /Invalid turn delay/);
  assert.equal(await stub.alarmTime(), scheduled);
  const snapshot = await service.open("one", "w");
  assert.equal(snapshot.nextAt, scheduled);
  assert.equal(snapshot.revision, 64);
  assert.equal(snapshot.state, 202);
  assert.equal(await service.recording("one", "w", 1), null);
  const accepted = await service.apply("one", "w", 64, "minus");
  assert.equal(accepted.snapshot.state, 200);
  const first = await service.recording("one", "w", 0);
  const second = await service.recording("one", "w", 1);
  assert.equal(first.actions.length, 64);
  assert.equal(second.initial, 202);
  assert.deepEqual(second.actions, ["minus"]);
});

test("old rules and corrupt data cannot enter live play or replay", async (t) => {
  const { service, mf } = await start(t, "tests/worker.ts", true);
  const worlds = await mf.getDurableObjectNamespace("WORLDS");
  const stub = worlds.getByName("one/w");
  const current = { state: 13, revision: 1, nextAt: null, version: "v1" };
  await stub.seed("current", { ...current, version: "v0" });
  await stub.seed("page:0", { initial: 10, actions: ["plus"] });
  assert.equal((await service.recording("one", "w", 0)).status, "incompatible");
  assert.equal((await service.open("one", "w")).status, "incompatible");
  assert.equal((await service.apply("one", "w", 1, "plus")).status, "incompatible");
  await stub.seed("current", { ...current, state: "bad" });
  await assert.rejects(async () => service.open("one", "w"), /Corrupt world snapshot/);
  await stub.seed("current", current);
  await stub.seed("page:0", { initial: 10, actions: ["bogus"] });
  await assert.rejects(async () => service.recording("one", "w", 0), /Corrupt world recording/);
  await assert.rejects(async () => service.apply("one", "w", 1, "plus"), /Corrupt world recording/);
  assert.equal((await service.open("one", "w")).revision, 1);
  assert.equal((await service.recording("one", "w", -1)).status, "invalid");
});
