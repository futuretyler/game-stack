import type { Sound, SoundEvent } from "../sound.ts";

const TONES: Readonly<Record<SoundEvent, ReadonlyArray<readonly [hz: number, at: number]>>> = {
  go: [[660, 0], [990, 0.09]],
  gate: [[1320, 0]],
  finish: [[880, 0], [660, 0.12]],
  best: [[880, 0], [1100, 0.1], [1320, 0.2]],
};

export const createSound = (): Sound => {
  if (typeof AudioContext === "undefined") throw new Error("no Web Audio");
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let engine: { osc: OscillatorNode; gain: GainNode } | null = null;
  let muted = false;

  const ready = (): AudioContext | null => (context !== null && context.state === "running" ? context : null);

  return {
    available: true,
    unlock: () => {
      if (context === null) {
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = muted ? 0 : 0.5;
        master.connect(context.destination);
        const osc = context.createOscillator();
        const filter = context.createBiquadFilter();
        const gain = context.createGain();
        osc.type = "sawtooth";
        filter.type = "lowpass";
        filter.frequency.value = 700;
        gain.gain.value = 0;
        osc.connect(filter).connect(gain).connect(master);
        osc.start();
        engine = { osc, gain };
      }
      if (context.state === "suspended") {
        void context.resume().catch(() => { /* A later gesture can resume playback. */ });
      }
    },
    play: (event) => {
      const ctx = ready();
      if (ctx === null || master === null) return;
      for (const [hz, at] of TONES[event]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + at;
        osc.type = "square";
        osc.frequency.value = hz;
        gain.gain.setValueAtTime(0.12, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
        osc.connect(gain).connect(master);
        osc.start(start);
        osc.stop(start + 0.12);
      }
    },
    engine: (level) => {
      const ctx = ready();
      if (ctx === null || engine === null) return;
      const on = level >= 0;
      engine.gain.gain.setTargetAtTime(on ? 0.05 + level * 0.05 : 0, ctx.currentTime, 0.05);
      engine.osc.frequency.setTargetAtTime(48 + Math.max(0, level) * 120, ctx.currentTime, 0.04);
    },
    setMuted: (value) => {
      muted = value;
      if (master !== null) master.gain.value = muted ? 0 : 0.5;
    },
  };
};
