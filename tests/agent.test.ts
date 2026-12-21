import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { Result } from "effect";
import { createDecider, type Controller, type DecisionRequest } from "../packages/agent/decide.ts";
import { lineController } from "../packages/agent/lines.ts";
import { PACES, driveLap } from "../apps/tools/agent-lap.ts";
import type { Telemetry } from "../apps/tools/pilot.ts";
import { parseReplayJson } from "../packages/replay/replay.ts";
import { simulate } from "../packages/sim/sim.ts";

const lapText = readFileSync(new URL("../scenarios/apex-01-lap.json", import.meta.url), "utf8");
const reference = Result.getOrThrow(parseReplayJson(lapText)).replay.masks;
const REFERENCE_SPLITS = [127, 224, 332, 454, 570, 674, 774];

type Request = DecisionRequest<Telemetry, string>;
const answer = (pick: (index: number) => string): Controller<Telemetry, string> => {
  let index = 0;
  return (request) => ({ id: request.id, action: pick(index++) });
};

test("choosing steady at every gate drives exactly the recorded reference lap", async () => {
  const lap = await driveLap(answer(() => "steady"), { timeoutMs: 1000 });
  assert.deepEqual(lap.masks, reference);
  assert.equal(lap.decisions.length, 8);
  assert.ok(lap.decisions.every((d) => d.action === "steady" && d.fallback === null));
});

test("a different decision after gate 1 changes the next section and nothing before it", async () => {
  const lap = await driveLap(answer((i) => (i === 1 ? "cautious" : "steady")), { timeoutMs: 1000 });
  const end = simulate(lap.masks);
  assert.equal(end.splits[0], 127);
  assert.equal(end.splits[1], 247);
  assert.equal(end.finishTick, 917);
  assert.deepEqual(end, lap.state);
  assert.deepEqual(lap.masks.slice(0, 127), reference.slice(0, 127));
  assert.deepEqual(Object.keys(PACES), ["steady", "cautious", "push"]);
});

test("a controller sees only a frozen projected view, never the state or the future", async () => {
  const seen: Request[] = [];
  const lap = await driveLap(
    (request) => {
      seen.push(request);
      return { id: request.id, action: "steady" };
    },
    { timeoutMs: 1000 },
  );
  assert.deepEqual(lap.masks, reference);
  assert.equal(seen.length, 8);
  for (const request of seen) {
    assert.throws(() => Object.assign(request.choices, { 0: "teleport" }));
    assert.throws(() => Object.assign(request.observation, { nextGate: 5 }));
    assert.deepEqual(Object.keys(request).sort(), ["actor", "choices", "id", "observation"]);
    assert.deepEqual(Object.keys(request.observation).sort(), ["nextGate", "onTrack", "speed", "tick"]);
    assert.deepEqual(request.choices, ["steady", "cautious", "push"]);
    assert.equal(request.actor, "driver");
  }
  assert.deepEqual(seen.map((r) => r.observation.tick), [0, ...REFERENCE_SPLITS]);
  assert.deepEqual(seen.map((r) => r.observation.nextGate), [1, 2, 3, 4, 5, 6, 7, 0]);
  assert.equal(new Set(seen.map((r) => r.id)).size, 8);
});

test("request IDs differ between runs, so an old reply cannot match a new run", async () => {
  const first = createDecider<number, string>(() => undefined, { timeoutMs: 10 });
  const second = createDecider<number, string>(() => undefined, { timeoutMs: 10 });
  const ask = { actor: "a", choices: ["x"], fallback: "x", observation: 0 };
  const [a, b] = await Promise.all([first(ask), second(ask)]);
  assert.notEqual(a.id, b.id);
});

test("every bad reply falls back to the named safe action with a fixed reason", async () => {
  const ask = { actor: "a", choices: ["safe", "bold"], fallback: "safe", observation: 0 } as const;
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
  assert.equal(await reasonFor((r) => ({ id: r.id, action: "warp" })), "unavailable");
  assert.equal(await reasonFor(() => Promise.reject(new Error("secret detail"))), "rejected");
  assert.equal(
    await reasonFor(() => {
      throw new Error("sync");
    }),
    "rejected",
  );
  for (const reply of [null, "bold", 7, [], { action: "bold" }, { id: 1, action: "bold" }]) {
    assert.equal(await reasonFor(() => reply), "invalid", JSON.stringify(reply));
  }
  const trap = (r: DecisionRequest<number, string>) => ({
    id: r.id,
    get action(): string {
      throw new Error("getter");
    },
  });
  assert.equal(await reasonFor(trap), "invalid");

  const decision = await createDecider<number, string>((r) => ({ id: r.id, action: "warp" }), { timeoutMs: 50 })(ask);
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
  const decision = await decide({ actor: "a", choices: ["x"], fallback: "x", observation: 0 });
  assert.equal(decision.fallback, "timeout");
  assert.equal(signal?.aborted, true);
  rejectLate(new Error("late"));
  await new Promise((r) => setTimeout(r, 10));
});

test("cancellation stops the wait at once and stops the lap", async () => {
  const stop = new AbortController();
  const decide = createDecider<number, string>(() => new Promise(() => {}), { timeoutMs: 60_000, signal: stop.signal });
  const pending = decide({ actor: "a", choices: ["x"], fallback: "x", observation: 0 });
  stop.abort();
  assert.equal((await pending).fallback, "cancelled");

  let calls = 0;
  const early = new AbortController();
  early.abort();
  const skipped = await createDecider<number, string>(() => calls++, { timeoutMs: 1000, signal: early.signal })({
    actor: "a",
    choices: ["x"],
    fallback: "x",
    observation: 0,
  });
  assert.deepEqual([calls, skipped.fallback], [0, "cancelled"], "an aborted decision must not start the controller");

  const lap = new AbortController();
  lap.abort();
  await assert.rejects(driveLap(answer(() => "steady"), { timeoutMs: 1000, signal: lap.signal }));
});

test("a fallback that is not one of the choices is a programming error", async () => {
  const decide = createDecider<number, string>(() => undefined, { timeoutMs: 10 });
  await assert.rejects(decide({ actor: "a", choices: ["x"], fallback: "y", observation: 0 }));
});

test("over a pipe, the first matching reply wins and a flood of duplicates cannot displace it", async () => {
  const input = new PassThrough();
  const pipe = lineController<number, string>(
    input,
    (line) => {
      const message: unknown = JSON.parse(line);
      assert.ok(message && typeof message === "object" && "id" in message && typeof message.id === "string");
      const { id } = message;
      const say = (action: string) => `${JSON.stringify({ id, action })}\n`;
      input.write(say("play") + say("fold").repeat(64));
    },
    () => {},
  );
  const decision = await createDecider(pipe.controller, { timeoutMs: 1000 })({
    actor: "a",
    choices: ["play", "fold"],
    fallback: "fold",
    observation: 0,
  });
  pipe.close();
  assert.deepEqual([decision.action, decision.fallback], ["play", null]);
});

// --- the external interface: pnpm agent ---

const AGENT = "apps/tools/agent.ts";

test("pnpm agent with no arguments prints the bare reference replay", () => {
  const run = spawnSync(process.execPath, [AGENT], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout, lapText);
});

test("--help documents the request and reply shapes; bad options exit 1", () => {
  const help = spawnSync(process.execPath, [AGENT, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  for (const word of ["--stdio", "--timeout-ms", '"id"', '"action"', '"choices"', '"observation"', "steady"]) {
    assert.ok(help.stdout.includes(word), word);
  }
  for (const args of [["--fast"], ["--timeout-ms", "soon"], ["--timeout-ms", "0"], ["--timeout-ms", "999999"]]) {
    const bad = spawnSync(process.execPath, [AGENT, ...args], { encoding: "utf8" });
    assert.equal(bad.status, 1, args.join(" "));
    assert.equal(bad.stdout, "");
    assert.ok(!bad.stderr.includes("fast") && !bad.stderr.includes("soon"), "an argument may be a secret; do not echo it");
  }
});

type WireRequest = Readonly<{ id: string; observation: unknown }>;
type Driven = { status: number | null; requests: WireRequest[]; replay: string; stderr: string; ms: number };

/** Run `agent --stdio` as an external driver would: read request lines, write reply lines. */
const drive = (
  args: readonly string[],
  reply: (request: WireRequest, index: number) => readonly string[],
  stdin: "pipe" | "ignore" = "pipe",
): Promise<Driven> =>
  new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn(process.execPath, [AGENT, "--stdio", ...args], { stdio: [stdin, "pipe", "pipe"] });
    const hung = setTimeout(() => {
      child.kill();
      reject(new Error("agent did not exit"));
    }, 10_000);
    child.stdin?.on("error", () => {});
    const requests: WireRequest[] = [];
    let stderr = "";
    let replay = "";
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    assert.ok(child.stdout);
    createInterface({ input: child.stdout }).on("line", (line) => {
      const message: unknown = JSON.parse(line);
      assert.ok(message && typeof message === "object");
      if (!("choices" in message)) {
        replay = `${line}\n`;
        return;
      }
      assert.ok("id" in message && typeof message.id === "string" && "observation" in message);
      const request = { id: message.id, observation: message.observation };
      requests.push(request);
      for (const text of reply(request, requests.length - 1)) child.stdin?.write(`${text}\n`);
    });
    child.on("close", (status) => {
      clearTimeout(hung);
      resolve({ status, requests, replay, stderr, ms: Date.now() - started });
    });
  });

const reply = (request: WireRequest, action: string): string => JSON.stringify({ id: request.id, action });

test("--stdio: an external driver's choices drive the lap and the replay plays offline", async () => {
  let previous: WireRequest | undefined;
  const run = await drive([], (request, i) => {
    // A duplicate of the reply to request 1 arrives while request 2 is pending and must not steer it.
    const lines = i === 2 && previous ? [reply(previous, "push"), reply(request, "cautious")] : [reply(request, i === 1 ? "push" : "steady")];
    previous = request;
    return lines;
  });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.requests.length, 8);
  const parsed = Result.getOrThrow(parseReplayJson(run.replay));
  const splits = simulate(parsed.replay.masks).splits;
  assert.deepEqual(splits, [127, 209, 325, 446, 562, 667, 768]);
  const offline = await driveLap(answer((i) => (i === 1 ? "push" : i === 2 ? "cautious" : "steady")), { timeoutMs: 1000 });
  assert.deepEqual(parsed.replay.masks, offline.masks, "a duplicate reply hijacked a later choice");
  assert.match(run.stderr, /push/);
  assert.match(run.stderr, /cautious/);

  const inspect = spawnSync(process.execPath, ["apps/tools/inspect.ts", "--observe", "--tick", "127"], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(inspect.stdout), { ok: true, observation: run.requests[1]?.observation });
});

test("--stdio: late, foreign, unavailable, malformed and oversized replies fall back without leaking input", async () => {
  let first: WireRequest | undefined;
  const run = await drive(["--timeout-ms", "400"], (request, i) => {
    if (i === 0) {
      first = request;
      return []; // no reply in time
    }
    if (i === 1 && first) return [reply(first, "push"), JSON.stringify({ id: "old-run:1", action: "push" }), reply(request, "cautious")];
    if (i === 2) return [reply(request, "warp-drive")];
    if (i === 3) return ["not json at all", "x".repeat(20_000)];
    if (i === 4) return [JSON.stringify({ id: request.id })];
    return [reply(request, "steady")];
  });
  assert.equal(run.status, 0, run.stderr);
  const masks = Result.getOrThrow(parseReplayJson(run.replay)).replay.masks;
  const expected = await driveLap(answer((i) => (i === 1 ? "cautious" : "steady")), { timeoutMs: 1000 });
  assert.deepEqual(masks, expected.masks);
  for (const reason of ["timeout", "unavailable", "invalid"]) assert.match(run.stderr, new RegExp(reason));
  for (const raw of ["warp-drive", "not json", "xxxx", "old-run", "push"]) assert.ok(!run.stderr.includes(raw), raw);
  assert.ok(run.stderr.length < 2000);
});

test("--stdio: a closed stdin falls back at once instead of waiting", async () => {
  const run = await drive([], () => [], "ignore");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.replay, lapText);
  assert.match(run.stderr, /fallback: unavailable/);
  assert.ok(run.ms < 4000, `${run.ms} ms`);
});

test("--stdio: a silent driver that keeps stdin open cannot hang the run", async () => {
  const run = await drive(["--timeout-ms", "40"], () => []);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.replay, lapText);
  assert.equal(run.requests.length, 8);
});
