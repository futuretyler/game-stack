import { Result } from "effect";
import { createActor } from "xstate";
import { makeReplay, parseReplay, parseReplayJson, toReplayJson, type FinishedReplay } from "../../packages/replay/replay.ts";
import { Input } from "../../packages/sim/input.ts";
import { MAX_TICKS, TICK_RATE, TOP_SPEED, initialState, simulate, step, type SimState } from "../../packages/sim/sim.ts";
import { formatDelta, formatTicks } from "../../packages/sim/time.ts";
import { TRACK } from "../../packages/sim/track.ts";
import referenceLapText from "../../scenarios/apex-01-lap.json?raw";
import { loadBest, openBrowserStore, saveBest } from "./best-store.ts";
import { createInput } from "./input.ts";
import { raceMachine } from "./lifecycle.ts";
import { createRenderer } from "./render.ts";
import { createSound, silentSound } from "./sound.ts";

const TICK_MS = 1000 / TICK_RATE;
const MAX_STEPS_PER_FRAME = 8;

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`missing #${id}`);
  return el;
};
const button = (id: string): HTMLButtonElement => {
  const el = $(id);
  if (!(el instanceof HTMLButtonElement)) throw new Error(`#${id} is not a button`);
  return el;
};

const hud = {
  time: $("time"),
  best: $("best"),
  ref: $("ref"),
  gate: $("gate"),
  split: $("split"),
  status: $("status"),
  note: $("note"),
  retry: button("retry"),
  pause: button("pause"),
  pauseLabel: $("pause-label"),
  ghost: button("ghost"),
  mute: button("mute"),
  exportBest: button("export"),
  loadGhost: button("load-ghost"),
  clearGhost: button("clear-ghost"),
  ghostInfo: $("ghost-info"),
};
const ghostFile = $("ghost-file");
if (!(ghostFile instanceof HTMLInputElement)) throw new Error("#ghost-file is not an input");

const store = openBrowserStore();
const loaded = loadBest(store);
let best: FinishedReplay | null = loaded.best;
const reference = parseReplayJson(referenceLapText);
const referenceLap = Result.isSuccess(reference) ? reference.success : null;

const showNote = (text: string | null) => {
  hud.note.hidden = text === null;
  hud.note.textContent = text ?? "";
};
showNote(loaded.problem);

let sound = createSound();
hud.mute.hidden = !sound.available;
const input = createInput($("touch"), () => {
  try {
    sound.unlock();
  } catch {
    sound = silentSound;
    hud.mute.hidden = true;
  }
});
const renderer = await createRenderer($("stage"));
const race = createActor(raceMachine).start();

// The ghost is a lap file you loaded, else your best lap, else the reference lap.
// A loaded lap is only raced against: it never becomes the best or gets saved.
let loadedGhost: Readonly<{ lap: FinishedReplay; name: string }> | null = null;
const ghostLap = (): FinishedReplay | null => loadedGhost?.lap ?? best ?? referenceLap;
const splitsOf = (lap: FinishedReplay | null): readonly number[] => (lap === null ? [] : simulate(lap.replay.masks).splits);

type Run = { now: SimState; before: SimState; masks: number[]; ghostNow: SimState; ghostBefore: SimState };
const freshRun = (): Run => ({ now: initialState(), before: initialState(), masks: [], ghostNow: initialState(), ghostBefore: initialState() });

let run = freshRun();
let ghostOn = true;
let ghostSplits = splitsOf(ghostLap());
let accumulator = 0;
// Retry, Clear and GO bump this, so a file still being read cannot apply afterwards.
let ghostRead = 0;
let lastFrame = performance.now();

const setStatus = (text: string) => {
  if (hud.status.textContent !== text) hud.status.textContent = text;
};

const showBest = () => {
  hud.best.textContent = best === null ? "—" : formatTicks(best.lapTicks);
  hud.ref.textContent = referenceLap === null ? "—" : formatTicks(referenceLap.lapTicks);
  hud.exportBest.disabled = best === null;
};

const showDelta = (ticks: number | null) => {
  hud.split.textContent = ticks === null ? "—" : formatDelta(ticks);
  hud.split.className = ticks === null ? "" : ticks <= 0 ? "ahead" : "behind";
};

const retry = () => {
  ghostRead += 1;
  run = freshRun();
  accumulator = 0;
  showDelta(null);
  race.send({ type: "RETRY" });
};

const togglePause = () => {
  race.send({ type: race.getSnapshot().matches("paused") ? "RESUME" : "PAUSE" });
  accumulator = 0;
};

const toggleGhost = () => {
  ghostOn = !ghostOn;
  hud.ghost.setAttribute("aria-pressed", String(ghostOn));
};

let muted = false;
const toggleMute = () => {
  muted = !muted;
  sound.setMuted(muted);
  hud.mute.setAttribute("aria-pressed", String(!muted));
};

const exportBest = () => {
  if (best === null) return;
  const url = URL.createObjectURL(new Blob([toReplayJson(best.replay)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${TRACK.id}-best-${formatTicks(best.lapTicks).replace(/[:.]/g, "-")}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

const MAX_GHOST_BYTES = 256 * 1024; // a pretty-printed 3-minute lap is under 100 KB

const showGhostInfo = (problem: string | null = null) => {
  const active = loadedGhost === null ? null : `Ghost: ${loadedGhost.name} · ${formatTicks(loadedGhost.lap.lapTicks)}`;
  const text = [problem, active].filter((part) => part !== null).join(" ");
  hud.ghostInfo.textContent = text;
  hud.clearGhost.hidden = loadedGhost === null;
};

// Changing the ghost mid-race would splice two laps into one comparison.
const canSwapGhost = () => race.getSnapshot().matches("ready") || race.getSnapshot().matches("finished");

const setGhost = (next: typeof loadedGhost) => {
  loadedGhost = next;
  ghostSplits = splitsOf(ghostLap());
  retry();
  showGhostInfo();
};

const loadGhostFile = async (file: File) => {
  const read = ++ghostRead;
  // Keep the pedals in reach on small screens, even with long file names.
  const name = file.name.length > 28 ? `${file.name.slice(0, 15)}…${file.name.slice(-12)}` : file.name;
  // Only the newest file choice reports or applies; failures keep the current ghost.
  const refuse = (why: string) => {
    if (read === ghostRead) showGhostInfo(`${name} not loaded: ${why}.`);
  };
  if (file.size > MAX_GHOST_BYTES) return refuse("file too large");
  let text: string;
  try {
    text = await file.text();
  } catch {
    return refuse("file could not be read");
  }
  if (read !== ghostRead) return;
  if (!canSwapGhost()) return refuse("finish or retry the race first");
  const lap = parseReplayJson(text);
  if (Result.isFailure(lap)) return refuse(lap.failure.message);
  setGhost({ lap: lap.success, name });
};

const finish = () => {
  race.send({ type: "FINISH" });
  const lap = parseReplay(makeReplay(run.masks));
  if (Result.isFailure(lap)) {
    setStatus(`Lap not counted: ${lap.failure.message}`);
    return;
  }
  const time = lap.success.lapTicks;
  const previous = best;
  const delta = previous === null ? null : time - previous.lapTicks;
  // A loaded ghost is the lap being raced, so the finish split compares to it.
  const ghostDelta = loadedGhost === null ? null : time - loadedGhost.lap.lapTicks;
  const versus = ghostDelta === null ? "" : ` · Ghost ${formatDelta(ghostDelta)}`;
  showDelta(ghostDelta ?? delta);
  if (previous === null || time < previous.lapTicks) {
    best = lap.success;
    ghostSplits = splitsOf(ghostLap());
    showNote(saveBest(store, best.replay) ? null : "Lap kept for this visit only. The saved best did not change.");
    sound.play("best");
    const beatRef = referenceLap !== null && time < referenceLap.lapTicks ? " · Ref beaten" : "";
    setStatus(`New best ${formatTicks(time)}${delta === null ? "" : ` (${formatDelta(delta)})`}${beatRef}${versus}. Select Retry to go again.`);
  } else {
    sound.play("finish");
    setStatus(`Lap ${formatTicks(time)} (${formatDelta(delta ?? 0)})${versus}. Select Retry to go again.`);
  }
  showBest();
};

const tick = () => {
  const mask = input.mask();
  run.masks.push(mask);
  run.before = run.now;
  run.now = step(run.now, mask);
  const ghost = ghostLap();
  run.ghostBefore = run.ghostNow;
  run.ghostNow = ghost === null ? run.ghostNow : step(run.ghostNow, ghost.replay.masks[run.ghostNow.tick] ?? 0);

  if (run.now.splits.length > run.before.splits.length) {
    const gateIndex = run.now.splits.length - 1;
    const theirs = ghostSplits[gateIndex];
    showDelta(theirs === undefined ? null : (run.now.splits[gateIndex] ?? 0) - theirs);
    sound.play("gate");
  }
  if (run.now.finishTick !== null) finish();
  else if (run.now.tick === MAX_TICKS) {
    race.send({ type: "FINISH" });
    setStatus("Time limit reached. Select Retry to start again.");
  }
};

window.addEventListener("keydown", (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
  const action = { KeyR: retry, KeyP: togglePause, Escape: togglePause, KeyG: toggleGhost, KeyM: toggleMute }[event.code];
  if (action === undefined) return;
  if (event.code === "KeyM" && !sound.available) return;
  event.preventDefault();
  action();
});
hud.retry.addEventListener("click", retry);
hud.pause.addEventListener("click", togglePause);
hud.ghost.addEventListener("click", toggleGhost);
hud.mute.addEventListener("click", toggleMute);
hud.exportBest.addEventListener("click", exportBest);
hud.loadGhost.addEventListener("click", () => ghostFile.click());
hud.clearGhost.addEventListener("click", () => {
  if (!canSwapGhost()) return;
  setGhost(null);
  hud.loadGhost.focus(); // Clear ghost hides itself; keep keyboard focus nearby.
});
ghostFile.addEventListener("change", async () => {
  const file = ghostFile.files?.[0];
  ghostFile.value = ""; // so choosing the same file again still fires "change"
  if (file !== undefined) await loadGhostFile(file);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && race.getSnapshot().matches("racing")) togglePause();
});

const STATUS = {
  ready: "Hold ↑ or GAS to start. Follow the arrows through the orange gate.",
  racing: "Cross the orange gates in order, then the finish line.",
  paused: "Paused. Select Resume to continue.",
} as const;

const frame = (now: number) => {
  const elapsed = Math.min(now - lastFrame, 250);
  lastFrame = now;
  const snapshot = race.getSnapshot();

  if (snapshot.matches("ready") && (input.mask() & Input.throttle) !== 0) {
    race.send({ type: "GO" });
    ghostRead += 1;
    accumulator = 0;
    sound.play("go");
  }
  if (race.getSnapshot().matches("racing")) {
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= TICK_MS && steps < MAX_STEPS_PER_FRAME && race.getSnapshot().matches("racing")) {
      tick();
      accumulator -= TICK_MS;
      steps += 1;
    }
    // A long stall drops time instead of fast-forwarding the race.
    if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;
  }

  const phase = race.getSnapshot();
  const moving = phase.matches("racing");
  if (!phase.matches("finished")) setStatus(STATUS[phase.matches("ready") ? "ready" : moving ? "racing" : "paused"]);
  hud.pauseLabel.textContent = phase.matches("paused") ? "Resume" : "Pause";
  hud.pause.disabled = !(moving || phase.matches("paused"));
  hud.loadGhost.disabled = hud.clearGhost.disabled = !canSwapGhost();
  hud.time.textContent = formatTicks(run.now.tick);
  hud.gate.textContent = run.now.finishTick !== null ? "Done" : run.now.nextGate === 0 ? "Finish" : `${run.now.nextGate}/${TRACK.gates.length - 1}`;
  sound.engine(moving ? Math.max(0, run.now.speed) / TOP_SPEED : -1);

  const showGhost = ghostOn && ghostLap() !== null;
  renderer.draw({
    car: run.now,
    carBefore: run.before,
    ghost: showGhost ? run.ghostNow : null,
    ghostBefore: showGhost ? run.ghostBefore : null,
    blend: moving ? Math.min(1, accumulator / TICK_MS) : 1,
    follow: renderer.needsFollow() && !phase.matches("ready") && !phase.matches("finished"),
  });
  requestAnimationFrame(frame);
};

showBest();
requestAnimationFrame(frame);
