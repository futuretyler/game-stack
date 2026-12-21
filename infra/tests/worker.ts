import { decideFor } from "game-stack/agent";
import { persistentWorld } from "../cloudflare/world.ts";
import { step, type Action } from "./step.ts";

const { World: Base, WorldService } = persistentWorld<number, Action>({
  version: "v1",
  initial: 10,
  step,
  isState: (input): input is number => Number.isSafeInteger(input),
  isAction: (input): input is Action =>
    input === "start" || input === "plus" || input === "minus" || input === "bad-delay",
  accepts: (state, action, source) => state > 0 && (action !== "start" || source === "player"),
  delayMs(state) {
    if (state === -1) return -1;
    if (state === 10 || state === 202) return 86_400_000;
    return [8, 12, 15].includes(state) ? 50 : null;
  },
  async propose(state) {
    if (state === 8) return (await fetch("https://agent.invalid/choice")).text();
    const decision = await decideFor(
      ({ id, observation }) => ({ id, action: observation === 12 ? "plus" : "minus" }),
      { actor: "a", offer: { observation: state, choices: ["plus", "minus"] }, fallback: "minus", timeoutMs: 1000 },
    );
    return decision?.action;
  },
});

export default WorldService;

/** Expose alarm controls only in the local test Worker. */
export class World extends Base {
  /** Notify the local test harness after the turn commits or is discarded. */
  override async alarm() {
    await super.alarm();
    const snapshot = await this.ctx.storage.get("current");
    await fetch("https://agent.invalid/finished", { method: "POST", body: JSON.stringify(snapshot) });
  }

  /** Simulate an exhausted retry budget. */
  async cancelAlarm() {
    await this.ctx.storage.deleteAlarm();
  }

  /** Check the scheduler independently from the saved due time. */
  alarmTime() {
    return this.ctx.storage.getAlarm();
  }

  /** Simulate early or repeated delivery. */
  deliver() {
    return super.alarm();
  }

  /** Seed a prior schema or malformed stored data. */
  seed(key: string, value: unknown) {
    return this.ctx.storage.put(key, value);
  }
}
