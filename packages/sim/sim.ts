/**
 * Return the next state without mutating either input or reading external state.
 * @template State All data needed to continue the simulation.
 * @template Action One accepted input.
 */
export type Step<State, Action> = (state: Readonly<State>, action: Readonly<Action>) => State;

/**
 * Replay the first `count` actions with the same step used for live updates.
 * @template State The initial and resulting state type.
 * @template Action The input type accepted by the step.
 * @param count Defaults to all actions. Zero returns the initial state.
 * @throws {RangeError} If the count is not an integer in the range 0 to actions.length.
 * @throws {TypeError} If an action is missing from the requested sequence.
 */
export const simulate = <State, Action>(
  step: Step<State, Action>,
  initial: State,
  actions: readonly Action[],
  count = actions.length,
): State => {
  if (!Number.isInteger(count) || count < 0 || count > actions.length) {
    throw new RangeError(`count must be an integer from 0 to ${actions.length}, got ${count}`);
  }

  let state = initial;
  for (let i = 0; i < count; i++) {
    if (!Object.hasOwn(actions, i)) throw new TypeError(`Missing action at index ${i}`);
    // SAFETY: The index names an existing element of the typed action array.
    state = step(state, actions[i] as Action);
  }
  return state;
};
