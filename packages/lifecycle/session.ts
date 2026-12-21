/** A session accepts actions only while running. */
export type Phase = "running" | "paused" | "finished";

/**
 * One live run of a pure step. Only `apply` and the phase controls change it.
 * @template State The current state.
 * @template Action One input the step accepts.
 */
export type Session<State, Action> = Readonly<{
  state: Readonly<State>;
  phase: Phase;
  /**
   * Capture before asking for a decision. Each accepted action, phase change or reset invalidates it.
   * A paused or finished session returns an already aborted signal.
   */
  signal: AbortSignal;
  /**
   * Return false without a step if stopped, already committing a change, or given a stale signal.
   * A failed step or recording leaves the decision open and the state unchanged.
   */
  apply(action: Action, expectedSignal?: AbortSignal): boolean;
  pause(): void;
  resume(): void;
  finish(): void;
  reset(): void;
}>;

/**
 * Run a pure step with an optional synchronous recorder. Treat the initial and returned states as immutable.
 * @template State The initial and current state.
 * @template Action One input the step accepts.
 * @param recorder An empty recorder with the same starting state, reserved for this session.
 */
export const createSession = <State, Action>(
  step: (state: State, action: Action) => State,
  initial: State,
  recorder?: Readonly<{ append: (action: Action) => undefined; reset: () => undefined }>,
): Session<State, Action> => {
  let state = initial;
  let phase: Phase = "running";
  let decision: AbortController | undefined;
  let committing = false;

  const commit = (change: () => void): boolean => {
    if (committing) return false;
    committing = true;
    try {
      change();
    } finally {
      committing = false;
    }
    // Listeners can apply another action synchronously. Finish the current change before aborting.
    const ended = decision;
    decision = undefined;
    ended?.abort();
    return true;
  };

  return {
    get state() {
      return state;
    },
    get phase() {
      return phase;
    },
    get signal() {
      decision ??= new AbortController();
      if (phase !== "running") decision.abort();
      return decision.signal;
    },
    apply(action, expectedSignal) {
      if (phase !== "running") return false;
      if (expectedSignal !== undefined && expectedSignal !== decision?.signal) return false;
      return commit(() => {
        const next = step(state, action);
        recorder?.append(action);
        state = next;
      });
    },
    pause() {
      if (phase === "running") commit(() => { phase = "paused"; });
    },
    resume() {
      if (phase === "paused") commit(() => { phase = "running"; });
    },
    finish() {
      if (phase !== "finished") commit(() => { phase = "finished"; });
    },
    reset() {
      commit(() => {
        recorder?.reset();
        state = initial;
        phase = "running";
      });
    },
  };
};
