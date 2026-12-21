import assert from "node:assert/strict";
import { test } from "node:test";
import { createPersistence, type Codec, type Store } from "../packages/persistence/persistence.ts";

type Value = { version: 1; items: string[] };

const codec: Codec<Value> = {
  encode: (value) => JSON.stringify(value),
  decode: (text) => {
    const data: unknown = JSON.parse(text);
    if (typeof data !== "object" || data === null || !("version" in data) || data.version !== 1) throw new Error("unknown version");
    if (!("items" in data) || !Array.isArray(data.items) || !data.items.every((item) => typeof item === "string")) throw new Error("bad items");
    return { version: 1, items: data.items };
  },
};

const memoryStore = (initial: string | null = null) => {
  const calls: string[] = [];
  const gates: Array<Promise<void>> = [];
  const started = Promise.withResolvers<void>();
  let text = initial;
  const store: Store = {
    read: async () => {
      calls.push("read");
      return text;
    },
    write: async (next) => {
      calls.push(`write ${next}`);
      started.resolve();
      await gates.shift();
      text = next;
    },
  };
  return { store, calls, started: started.promise, hold: (gate: Promise<void>) => gates.push(gate), current: () => text };
};

test("a value round-trips through a synchronous store", async () => {
  let text: string | null = null;
  const persistence = createPersistence({
    read: () => text,
    write: (next) => { text = next; },
  }, codec);
  assert.deepEqual(await persistence.load(), { status: "missing" });
  assert.deepEqual(await persistence.save({ version: 1, items: ["a"] }), { status: "saved" });
  assert.deepEqual(await persistence.load(), { status: "loaded", value: { version: 1, items: ["a"] } });
});

test("a value round-trips through an asynchronous store", async () => {
  const { store } = memoryStore();
  const persistence = createPersistence(store, codec);
  assert.deepEqual(await persistence.load(), { status: "missing" });
  assert.deepEqual(await persistence.save({ version: 1, items: ["b"] }), { status: "saved" });
  assert.deepEqual(await persistence.load(), { status: "loaded", value: { version: 1, items: ["b"] } });
});

test("stored text that fails decoding loads as invalid", async () => {
  for (const text of ["not json", '{"version":2,"items":[]}', '{"version":1,"items":[3]}']) {
    const result = await createPersistence(memoryStore(text).store, codec).load();
    assert.deepEqual(result, { status: "invalid" }, text);
  }
});

test("a read that throws or rejects loads as unavailable", async () => {
  const stores: Store[] = [
    { read: () => assert.fail("disk gone"), write: () => {} },
    { read: async () => Promise.reject(new Error("disk gone")), write: () => {} },
  ];
  for (const store of stores) {
    const result = await createPersistence(store, codec).load();
    assert.deepEqual(result, { status: "unavailable" });
  }
});

test("a value that cannot be encoded or decoded is rejected without touching the store", async () => {
  const { store, calls } = memoryStore();
  const cyclic: Value & { self?: unknown } = { version: 1, items: [] };
  cyclic.self = cyclic;
  const persistence = createPersistence(store, codec);
  assert.deepEqual(await persistence.save(cyclic), { status: "invalid" });
  const incompatible = createPersistence(store, { ...codec, encode: () => '{"version":2,"items":[]}' });
  assert.deepEqual(await incompatible.save({ version: 1, items: [] }), { status: "invalid" });
  assert.deepEqual(calls, []);
});

test("a failed write is unconfirmed and is not retried", async () => {
  let writes = 0;
  const failing: Store[] = [
    { read: () => null, write: () => { writes++; throw new Error("full"); } },
    { read: () => null, write: async () => { writes++; throw new Error("full"); } },
  ];
  for (const store of failing) {
    assert.deepEqual(await createPersistence(store, codec).save({ version: 1, items: [] }), { status: "unconfirmed" });
  }
  assert.equal(writes, 2);
});

test("a lost acknowledgment leaves the written value available for recovery", async () => {
  const { store, calls } = memoryStore();
  const saves = createPersistence({
    read: store.read,
    async write(text) {
      await store.write(text);
      throw new Error("acknowledgment lost");
    },
  }, codec);
  const value: Value = { version: 1, items: ["written"] };
  assert.deepEqual(await saves.save(value), { status: "unconfirmed" });
  assert.deepEqual(await saves.load(), { status: "loaded", value });
  assert.deepEqual(calls, ['write {"version":1,"items":["written"]}', "read"]);
});

test("save captures the value when called, not when the write runs", async () => {
  const { store, hold, current } = memoryStore();
  const gate = Promise.withResolvers<void>();
  hold(gate.promise);
  const persistence = createPersistence(store, codec);
  const first = persistence.save({ version: 1, items: ["first"] });
  const value: Value = { version: 1, items: ["second"] };
  const second = persistence.save(value);
  value.items.push("changed later");
  gate.resolve();
  assert.deepEqual([await first, await second], [{ status: "saved" }, { status: "saved" }]);
  assert.equal(current(), '{"version":1,"items":["second"]}');
});

test("overlapping operations run in call order, so an older write never overtakes a newer one or a read", async () => {
  const { store, calls, hold, started } = memoryStore();
  const gate = Promise.withResolvers<void>();
  hold(gate.promise);
  const persistence = createPersistence(store, codec);
  const older = persistence.save({ version: 1, items: ["older"] });
  const newer = persistence.save({ version: 1, items: ["newer"] });
  const loaded = persistence.load();
  await started;
  assert.deepEqual(calls, ['write {"version":1,"items":["older"]}']);
  gate.resolve();
  assert.deepEqual(await Promise.all([older, newer, loaded]), [
    { status: "saved" },
    { status: "saved" },
    { status: "loaded", value: { version: 1, items: ["newer"] } },
  ]);
  assert.deepEqual(calls, ['write {"version":1,"items":["older"]}', 'write {"version":1,"items":["newer"]}', "read"]);
});

test("later operations still run in order after an earlier one fails", async () => {
  const { store, calls, hold } = memoryStore();
  const gate = Promise.withResolvers<void>();
  hold(gate.promise);
  const persistence = createPersistence(store, codec);
  const failed = persistence.save({ version: 1, items: ["lost"] });
  const later = persistence.save({ version: 1, items: ["kept"] });
  const loaded = persistence.load();
  gate.reject(new Error("disk full"));
  assert.deepEqual(await Promise.all([failed, later, loaded]).then((results) => results.map((result) => result.status)), [
    "unconfirmed",
    "saved",
    "loaded",
  ]);
  assert.deepEqual(await loaded, { status: "loaded", value: { version: 1, items: ["kept"] } });
  assert.deepEqual(calls, ['write {"version":1,"items":["lost"]}', 'write {"version":1,"items":["kept"]}', "read"]);
});

test("a save requested during encoding cannot be overwritten by the earlier save", async () => {
  const { store, current } = memoryStore();
  const pending: Promise<unknown>[] = [];
  const saves = createPersistence<string>(store, {
    encode(value) {
      if (value === "first") pending.push(saves.save("second"));
      return value;
    },
    decode: (text) => text,
  });
  await saves.save("first");
  await Promise.all(pending);
  assert.equal(current(), "second");
});
