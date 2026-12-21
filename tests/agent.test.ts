import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { createDecider, type Controller, type DecisionRequest } from "../packages/agent/decide.ts";
import { MAX_LINE, lineController, type Ignored } from "../packages/agent/lines.ts";

const ask = { actor: "a", choices: ["safe", "bold"], fallback: "safe", observation: 0 } as const;

const reply = (id: string, action: string): string => `${JSON.stringify({ id, action })}\n`;

const idOf = (line: string): string => {
  const message: unknown = JSON.parse(line);
  assert.ok(message && typeof message === "object" && "id" in message && typeof message.id === "string");
  return message.id;
};

test("a controller sees a deep-frozen copy of the request, never the caller's object", async () => {
  const observation = { value: 1, entries: [[0, 1]] };
  const seen: Array<DecisionRequest<typeof observation, string>> = [];
  const decide = createDecider<typeof observation, string>(
    (request) => {
      seen.push(request);
      return { id: request.id, action: "bold" };
    },
    { timeoutMs: 1000 },
  );
  await decide({ ...ask, observation });
  const [request] = seen;
  assert.ok(request);
  assert.deepEqual(Object.keys(request).sort(), ["actor", "choices", "id", "observation"]);
  assert.deepEqual(request.observation, observation);
  assert.throws(() => Object.assign(request.choices, { 0: "other" }));
  assert.throws(() => request.observation.entries[0]?.push(9));
  observation.value = 2;
  assert.equal(request.observation.value, 1, "the caller's later change must not reach the controller");
});

test("request IDs differ between runs, so an old reply cannot match a new run", async () => {
  const first = createDecider<number, string>(() => undefined, { timeoutMs: 10 });
  const second = createDecider<number, string>(() => undefined, { timeoutMs: 10 });
  const [a, b] = await Promise.all([first(ask), second(ask)]);
  assert.notEqual(a.id, b.id);
});

test("every bad reply falls back to the named safe action with a fixed reason", async () => {
  const reasonFor = async (controller: Controller<number, string>, timeoutMs = 50) =>
    (await createDecider<number, string>(controller, { timeoutMs })(ask)).fallback;

  assert.equal(await reasonFor((r) => ({ id: r.id, action: "bold" })), null);
  assert.equal(await reasonFor(() => new Promise(() => {})), "timeout");
  const blocking = (r: DecisionRequest<number, string>) => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    return { id: r.id, action: "bold" };
  };
  assert.equal(await reasonFor(blocking, 1), "timeout", "a reply that arrives after the deadline must not win");
  assert.equal(await reasonFor(() => ({ id: "someone-else:1", action: "bold" })), "stale");
  assert.equal(await reasonFor((r) => ({ id: r.id, action: "other" })), "unavailable");
  assert.equal(await reasonFor(() => Promise.reject(new Error("secret detail"))), "rejected");
  assert.equal(
    await reasonFor(() => {
      throw new Error("sync");
    }),
    "rejected",
  );
  for (const bad of [null, "bold", 7, [], { action: "bold" }, { id: 1, action: "bold" }]) {
    assert.equal(await reasonFor(() => bad), "invalid", JSON.stringify(bad));
  }
  const trap = (r: DecisionRequest<number, string>) => ({
    id: r.id,
    get action(): string {
      throw new Error("getter");
    },
  });
  assert.equal(await reasonFor(trap), "invalid");

  const decision = await createDecider<number, string>((r) => ({ id: r.id, action: "other" }), { timeoutMs: 50 })(ask);
  assert.deepEqual(Object.keys(decision).sort(), ["action", "fallback", "id"]);
  assert.equal(decision.action, "safe");
});

test("a timed-out controller is told to stop, and its late rejection is harmless", async () => {
  let signal: AbortSignal | undefined;
  let rejectLate: (e: Error) => void = () => {};
  const decide = createDecider<number, string>(
    (_r, options) => {
      signal = options.signal;
      return new Promise((_resolve, reject) => (rejectLate = reject));
    },
    { timeoutMs: 20 },
  );
  const decision = await decide(ask);
  assert.equal(decision.fallback, "timeout");
  assert.equal(signal?.aborted, true);
  rejectLate(new Error("late"));
  await new Promise((r) => setTimeout(r, 10));
});

test("cancellation stops the wait at once, and an aborted decision never starts the controller", async () => {
  const stop = new AbortController();
  const decide = createDecider<number, string>(() => new Promise(() => {}), { timeoutMs: 60_000, signal: stop.signal });
  const pending = decide(ask);
  stop.abort();
  assert.equal((await pending).fallback, "cancelled");

  let calls = 0;
  const skipped = await createDecider<number, string>(() => calls++, { timeoutMs: 1000, signal: stop.signal })(ask);
  assert.deepEqual([calls, skipped.fallback], [0, "cancelled"]);
});

test("a fallback that is not one of the choices is a programming error", async () => {
  const decide = createDecider<number, string>(() => undefined, { timeoutMs: 10 });
  await assert.rejects(decide({ ...ask, fallback: "y" }));
});

test("cancellation wins when an answer is already queued", async () => {
  const stop = new AbortController();
  const decide = createDecider<number, string>(({ id }) => ({ id, action: "bold" }), { timeoutMs: 1000, signal: stop.signal });
  const pending = decide(ask);
  queueMicrotask(() => stop.abort());
  const result = await pending;
  assert.deepEqual([result.action, result.fallback], ["safe", "cancelled"]);
});

test("over a pipe, the first matching reply wins and a flood of duplicates cannot displace it", async () => {
  const input = new PassThrough();
  const pipe = lineController<number, string>(
    input,
    (line) => {
      const id = idOf(line);
      input.write(reply(id, "bold") + reply(id, "safe").repeat(64));
    },
    () => {},
  );
  const decision = await createDecider(pipe.controller, { timeoutMs: 1000 })(ask);
  pipe.close();
  assert.deepEqual([decision.action, decision.fallback], ["bold", null]);
});

test("over a pipe, idle, malformed, oversized and stale lines are dropped and counted, never answered", async () => {
  const input = new PassThrough();
  const ignored: Ignored[] = [];
  const ids: string[] = [];
  const script: ReadonlyArray<(id: string) => readonly string[]> = [
    (id) => ["not json at all\n", `${"x".repeat(MAX_LINE + 1)}\n`, "z".repeat(MAX_LINE + 1), "zz\n", reply(id, "bold")],
    (id) => [reply(ids[0] ?? "", "bold"), `${JSON.stringify({ action: "bold" })}\n`, reply(id, "other")],
    (id) => [`${JSON.stringify({ id })}\n`],
  ];
  const pipe = lineController<number, string>(
    input,
    (line) => {
      const id = idOf(line);
      const respond = script[ids.length];
      ids.push(id);
      assert.ok(respond);
      for (const text of respond(id)) input.write(text);
    },
    (why) => ignored.push(why),
  );
  const decide = createDecider(pipe.controller, { timeoutMs: 1000 });

  input.write(reply("early", "bold"));
  const decisions = [];
  for (let i = 0; i < script.length; i++) decisions.push(await decide(ask));
  input.write(reply(ids[2] ?? "", "bold"));
  await new Promise((r) => setImmediate(r));
  pipe.close();

  assert.deepEqual(
    decisions.map((d) => [d.action, d.fallback]),
    [
      ["bold", null],
      ["safe", "unavailable"],
      ["safe", "invalid"],
    ],
  );
  assert.deepEqual(ignored, ["idle", "not-json", "oversize", "oversize", "other-id", "other-id", "idle"]);
});

for (const method of ["end", "destroy"] as const) {
  test(`input.${method}() releases pending and future decisions without a timeout`, async () => {
    const input = new PassThrough();
    const pipe = lineController<number, string>(input, () => {}, () => {});
    const decide = createDecider(pipe.controller, { timeoutMs: 500 });
    const pending = decide(ask);
    input[method]();
    assert.equal((await pending).fallback, "unavailable");
    assert.equal((await decide(ask)).fallback, "unavailable");
    pipe.close();
  });
}

test("a silent pipe that stays open times out, and its next request can still be answered", async () => {
  const input = new PassThrough();
  let sent = 0;
  const pipe = lineController<number, string>(
    input,
    (line) => {
      if (sent++ > 0) input.write(reply(idOf(line), "bold"));
    },
    () => {},
  );
  const decide = createDecider(pipe.controller, { timeoutMs: 40 });
  assert.equal((await decide(ask)).fallback, "timeout");
  const next = await decide(ask);
  pipe.close();
  assert.deepEqual([next.action, next.fallback], ["bold", null]);
});
