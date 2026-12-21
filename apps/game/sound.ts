/**
 * The sound wiring point. The game talks only to this interface.
 * The cartridge in ./sound-cartridge/ is optional: delete that folder and the
 * game builds and plays silently, with no sound button and no AudioContext.
 */
export type SoundEvent = "go" | "gate" | "finish" | "best";

export type Sound = Readonly<{
  /** False for the silent fallback; the game hides its sound button then. */
  available: boolean;
  /** Call from a key or pointer handler: browsers only start audio from a user gesture. */
  unlock: () => void;
  play: (event: SoundEvent) => void;
  /** 0 is idle, 1 is top speed; a negative value stops the engine. */
  engine: (level: number) => void;
  setMuted: (muted: boolean) => void;
}>;

export const silentSound: Sound = {
  available: false,
  unlock: () => {},
  play: () => {},
  engine: () => {},
  setMuted: () => {},
};

const cartridges = import.meta.glob<{ createSound: () => Sound }>("./sound-cartridge/index.ts", { eager: true });

export const createSound = (): Sound => {
  for (const cartridge of Object.values(cartridges)) {
    try {
      return cartridge.createSound();
    } catch {
      return silentSound;
    }
  }
  return silentSound;
};
