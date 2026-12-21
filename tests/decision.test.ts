import assert from "node:assert/strict";
import { test } from "node:test";
import { decideFor, type Controller, type DecisionRequest } from "../packages/agent/decide.ts";

type View = { level: number };

const offer = { observation: { level: 2 }, choices: ["right", "left"] } as const;

const recordingController = (action: string) => {
  const requests: Array<DecisionRequest<View, string>> = [];
  const controller: Controller<View, string> = (request) => {
    requests.push(request);
    return { id: request.id, action };
  };
  return { controller, requests };
};

test("a matching reply is the decision, and the controller sees only the actor, choices and observation", async () => {
  const { controller, requests } = recordingController("left");
  const offerWithExtraField = { ...offer, secret: "hidden" };
  const decision = await decideFor(controller, { actor: "a", offer: offerWithExtraField, fallback: "right", timeoutMs: 1000 });
  assert.ok(decision);
  assert.deepEqual([decision.action, decision.fallback], ["left", null]);
  const [request] = requests;
  assert.ok(request);
  assert.deepEqual(Object.keys(request).sort(), ["actor", "choices", "id", "observation"]);
  assert.deepEqual([request.actor, request.choices, request.observation], ["a", ["right", "left"], { level: 2 }]);
  assert.equal(request.id, decision.id);
});

test("a null, empty or already cancelled offer gives null without a call", async () => {
  const { controller, requests } = recordingController("left");
  const stopped = AbortSignal.abort();
  assert.equal(await decideFor(controller, { actor: "a", offer: null, fallback: "right", timeoutMs: 1000 }), null);
  assert.equal(await decideFor(controller, { actor: "a", offer: { observation: { level: 2 }, choices: [] }, fallback: "right", timeoutMs: 1000 }), null);
  assert.equal(await decideFor(controller, { actor: "a", offer, fallback: "right", timeoutMs: 1000, signal: stopped }), null);
  assert.equal(requests.length, 0);
});

test("a bad reply or a timeout gives the named fallback, as the decider does", async () => {
  const run = (controller: Controller<View, string>) => decideFor(controller, { actor: "a", offer, fallback: "right", timeoutMs: 30 });
  const unknown = await run((request) => ({ id: request.id, action: "up" }));
  assert.deepEqual([unknown?.action, unknown?.fallback], ["right", "unavailable"]);
  const invalid = await run(() => "left");
  assert.deepEqual([invalid?.action, invalid?.fallback], ["right", "invalid"]);
  const late = await run(() => new Promise(() => {}));
  assert.deepEqual([late?.action, late?.fallback], ["right", "timeout"]);
});

test("a fallback outside the offer is a programming error", async () => {
  const { controller } = recordingController("left");
  await assert.rejects(decideFor(controller, { actor: "a", offer, fallback: "up", timeoutMs: 1000 }));
});

test("cancellation while waiting gives null and tells the controller to stop", async () => {
  const stop = new AbortController();
  let signal: AbortSignal | undefined;
  const pending = decideFor<View, string>(
    (_request, options) => {
      signal = options.signal;
      return new Promise(() => {});
    },
    { actor: "a", offer, fallback: "right", timeoutMs: 60_000, signal: stop.signal },
  );
  stop.abort();
  assert.equal(await pending, null);
  assert.equal(signal?.aborted, true);
});

test("cancellation that lands as a valid reply settles still gives null", async () => {
  const stop = new AbortController();
  const { controller, requests } = recordingController("left");
  const pending = decideFor(controller, { actor: "a", offer, fallback: "right", timeoutMs: 1000, signal: stop.signal });
  queueMicrotask(() => stop.abort());
  assert.equal(await pending, null);
  assert.equal(requests.length, 1);
});
