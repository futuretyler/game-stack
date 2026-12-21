import { simulate } from "game-stack";
import type WorldService from "./worker.ts";
import { step, type Action } from "./step.ts";

/** Start scheduled turns through the server's typed service binding. */
export async function startWorld(service: Service<typeof WorldService>, owner: string, world: string) {
  const first = await service.open(owner, world);
  if ("status" in first) throw new Error(first.status);
  const result = await service.apply(owner, world, first.revision, "start");
  if (result.status !== "accepted") throw new Error(result.status);
  return { first, snapshot: result.snapshot };
}

/** Check that replay receives the same state and action types as the live step. */
export async function replayPage(service: Service<typeof WorldService>, owner: string, world: string, page: number) {
  const record = await service.recording(owner, world, page);
  if (!record || "status" in record) throw new Error("Missing recording");
  return simulate<number, Action>(step, record.initial, record.actions);
}
