import { WorkerEntrypoint } from "cloudflare:workers";

/** Keep owner and slot boundaries unambiguous in both R2 and Durable Object names. */
export const key = (owner: string, slot: string): string => {
  for (const part of [owner, slot]) {
    if (typeof part !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(part)) throw new Error("Invalid identifier");
  }
  return `${owner}/${slot}`;
};

/** Private service for trusted game servers. Only the server can select the owner. */
export default class Recordings extends WorkerEntrypoint<{ RECORDINGS: R2Bucket }> {
  /** Read one recording or return null for an empty slot. */
  async read(owner: string, slot: string): Promise<string | null> {
    const object = await this.env.RECORDINGS.get(key(owner, slot));
    return object === null ? null : object.text();
  }

  /** Replace one recording with text checked by the game's codec. */
  async write(owner: string, slot: string, text: string): Promise<void> {
    if (typeof text !== "string") throw new Error("Expected recording text");
    await this.env.RECORDINGS.put(key(owner, slot), text);
  }
}
