import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { Effect } from "effect";

/** Pass a Worker entry file that exports World to host persistent worlds alongside recordings. */
export const resources = (worldWorker?: string) => Effect.gen(function* () {
  const recordings = yield* Cloudflare.R2.Bucket("Recordings").pipe(Alchemy.RemovalPolicy.protect());
  const config = { compatibility: { date: "2026-12-01" }, workersDev: false };
  const game = yield* Cloudflare.Worker("Game", {
    ...config,
    main: "./cloudflare/recordings.ts",
    env: { RECORDINGS: recordings },
  }).pipe(Alchemy.RemovalPolicy.protect());
  const outputs = { worker: game.workerName, bucket: recordings.bucketName };
  if (worldWorker === undefined) return outputs;
  // Removing a class from a surviving Worker would bypass Alchemy's resource protection.
  const host = yield* Cloudflare.Worker("WorldHost", {
    ...config,
    main: worldWorker,
    env: { WORLDS: Cloudflare.DurableObject("World", { storage: "sqlite" }) },
  }).pipe(Alchemy.RemovalPolicy.protect());
  return { ...outputs, worldHost: host.workerName };
});

export default Alchemy.Stack(
  "GameStack",
  { providers: Cloudflare.providers(), state: Alchemy.localState() },
  resources(),
);
