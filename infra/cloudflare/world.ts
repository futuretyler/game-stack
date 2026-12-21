import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import type { Step } from "game-stack";
import type { Recording } from "game-stack/recording";
import { key } from "./recordings.ts";

type Snapshot<State> = Readonly<{
  version: string;
  revision: number;
  state: State;
  nextAt: number | null;
}>;

/**
 * Trusted game code. Project the state before asking an external controller.
 * @template State Immutable data sufficient to resume the game.
 * @template Action An input accepted by the same step used for replay.
 */
export type WorldRules<State, Action> = Readonly<{
  version: string;
  initial: State;
  isState: (value: unknown) => value is State;
  isAction: (value: unknown) => value is Action;
  step: Step<State, Action>;
  accepts: (state: Readonly<State>, action: Action, source: "player" | "alarm") => boolean;
  delayMs: (state: Readonly<State>) => number | null;
  propose: (state: Readonly<State>, revision: number) => unknown;
}>;

const pageSize = 64;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isIndex = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/**
 * Export World as a SQLite-backed Durable Object and WorldService as the default Worker.
 * @template State State stored at each revision.
 * @template Action An accepted player or background action.
 */
export const persistentWorld = <State, Action>(rules: WorldRules<State, Action>) => {
  const current = async (tx: DurableObjectTransaction) => {
    const snapshot = await tx.get("current");
    if (snapshot === undefined) return;
    if (!isObject(snapshot) || typeof snapshot.version !== "string") throw new Error("Corrupt world snapshot");
    const { version, state, revision, nextAt } = snapshot;
    if (version !== rules.version) return { status: "incompatible" } as const;
    if (!rules.isState(state) || !isIndex(revision) || (nextAt !== null && !isIndex(nextAt))) {
      throw new Error("Corrupt world snapshot");
    }
    return { version, state, revision, nextAt } satisfies Snapshot<State>;
  };

  const readPage = async (tx: DurableObjectTransaction, page: number, revision: number): Promise<Recording<State, Action>> => {
    const record = await tx.get(`page:${page}`);
    const count = Math.min(pageSize, revision - page * pageSize);
    if (!isObject(record) || !rules.isState(record.initial) || !Array.isArray(record.actions)) {
      throw new Error("Corrupt world recording");
    }
    const actions: unknown[] = [...record.actions];
    if (actions.length !== count || !actions.every(rules.isAction)) throw new Error("Corrupt world recording");
    return { initial: record.initial, actions };
  };

  const schedule = async (tx: DurableObjectTransaction, state: State, revision: number) => {
    if (!rules.isState(state) || !isIndex(revision)) throw new Error("Invalid world snapshot");
    const delay = rules.delayMs(state);
    const nextAt = delay === null ? null : Date.now() + delay;
    if (delay !== null && (!isIndex(delay) || delay === 0 || !isIndex(nextAt))) throw new RangeError("Invalid turn delay");
    const snapshot = { version: rules.version, state, revision, nextAt };
    await tx.put("current", snapshot);
    if (nextAt === null) await tx.deleteAlarm();
    else await tx.setAlarm(nextAt);
    return snapshot;
  };

  class World extends DurableObject {
    /** Initialize once. Reopening a world never resets its state or postpones its next turn. */
    open() {
      return this.ctx.storage.transaction(async (tx) => {
        const snapshot = await current(tx);
        if (!snapshot) return schedule(tx, rules.initial, 0);
        if (snapshot.status) return snapshot;
        if (snapshot.nextAt !== null && await tx.getAlarm() === null) await tx.setAlarm(snapshot.nextAt);
        return snapshot;
      });
    }

    /** Return one replayable page. The last page can grow until it contains 64 actions. */
    async recording(page: number) {
      if (!isIndex(page)) return { status: "invalid" } as const;
      return this.ctx.storage.transaction(async (tx) => {
        const snapshot = await current(tx);
        if (snapshot?.status) return snapshot;
        if (!snapshot || page * pageSize >= snapshot.revision) return null;
        return readPage(tx, page, snapshot.revision);
      });
    }

    /** Accept an input only at the revision the player saw. */
    apply(revision: number, input: unknown) {
      return this.#commit(revision, input, null);
    }

    /** Ask outside the transaction. A player can advance the world while the controller decides. */
    async alarm() {
      const snapshot = await this.ctx.storage.transaction(current);
      if (snapshot?.nextAt == null || snapshot.nextAt > Date.now()) return;
      const input = await rules.propose(snapshot.state, snapshot.revision);
      await this.#commit(snapshot.revision, input, snapshot.nextAt);
    }

    #commit(revision: number, input: unknown, due: number | null) {
      return this.ctx.storage.transaction(async (tx) => {
        const before = await current(tx);
        if (before?.status) return before;
        if (!before || before.revision !== revision || (due !== null && before.nextAt !== due)) {
          return { status: "stale" } as const;
        }
        if (!rules.isAction(input) || !rules.accepts(before.state, input, due === null ? "player" : "alarm")) {
          if (due !== null) await schedule(tx, before.state, revision);
          return { status: "invalid" } as const;
        }
        const state = rules.step(before.state, input);
        const page = Math.floor(revision / pageSize);
        const record = revision % pageSize === 0
          ? { initial: before.state, actions: [] }
          : await readPage(tx, page, revision);
        await tx.put(`page:${page}`, { initial: record.initial, actions: [...record.actions, input] });
        const snapshot = await schedule(tx, state, revision + 1);
        return { status: "accepted", snapshot } as const;
      });
    }
  }

  // Forward the data contract without exposing the Durable Object stub's disposal methods.
  type Worlds = { getByName(name: string): Pick<World, "open" | "apply" | "recording"> };

  /** Private RPC service for game servers that have authenticated the owner. */
  class WorldService extends WorkerEntrypoint<{ WORLDS: Worlds }> {
    #world(owner: string, world: string) {
      return this.env.WORLDS.getByName(key(owner, world));
    }

    /** Start or resume a world for one owner. */
    open(owner: string, world: string) {
      return this.#world(owner, world).open();
    }

    /** Submit a player action at the observed revision. */
    apply(owner: string, world: string, revision: number, input: unknown) {
      return this.#world(owner, world).apply(revision, input);
    }

    /** Read the initial state and accepted actions for one page of history. */
    recording(owner: string, world: string, page: number) {
      return this.#world(owner, world).recording(page);
    }
  }

  return { World, WorldService };
};
