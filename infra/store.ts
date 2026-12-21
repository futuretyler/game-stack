import type { Store } from "game-stack/persistence";

type Recordings = {
  read(owner: string, slot: string): Promise<string | null>;
  write(owner: string, slot: string, text: string): Promise<void>;
};

/** Bind one save slot to the owner authenticated by the calling server. */
export const recordingStore = (service: Recordings, owner: string, slot: string): Store => ({
  read: () => service.read(owner, slot),
  write: (text) => service.write(owner, slot, text),
});
