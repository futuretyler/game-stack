/**
 * A copy of the starting state and accepted actions in replay order.
 * @template State The state the run started from.
 * @template Action One accepted input.
 */
export type Recording<State, Action> = Readonly<{ initial: State; actions: readonly Action[] }>;

/**
 * Copy plain data on entry and on snapshot. Reset discards the current action list.
 * @template State The starting state.
 * @template Action One accepted input.
 * @throws {DOMException} If structured cloning fails for the initial state or an appended action.
 */
export const createRecorder = <State, Action>(initial: State) => {
  const start = structuredClone(initial);
  const actions: Action[] = [];
  return {
    append(action: Action): undefined {
      actions.push(structuredClone(action));
    },
    reset(): undefined {
      actions.length = 0;
    },
    snapshot(): Recording<State, Action> {
      return structuredClone({ initial: start, actions });
    },
  };
};
