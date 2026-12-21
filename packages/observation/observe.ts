/**
 * What one actor may see and do in a state, or null when the actor has nothing to see.
 *
 * @template State The full state. It is read, never kept or changed.
 * @template Actor Who is asking.
 * @template View The plain, structured-cloneable data the actor may see.
 * @template Action One allowed action.
 */
export type Observe<State, Actor, View, Action> = (
  state: Readonly<State>,
  actor: Actor,
) => { readonly observation: View; readonly choices: readonly Action[] } | null;

/**
 * Project the facts visible to an actor, then list actions from a separate copy of those facts.
 * Use pure callbacks and plain data that supports structured cloning.
 *
 * @template State The full state. It is read, never kept or changed.
 * @template Actor Who is asking.
 * @template View The plain, structured-cloneable data the actor may see.
 * @template Action One allowed action.
 */
export const createObserver =
  <State, Actor, View, Action>(
    project: (state: State, actor: Actor) => View | null,
    choices: (view: Readonly<NoInfer<View>>) => readonly Action[],
  ): Observe<State, Actor, View, Action> =>
  (state, actor) => {
    const view = project(state, actor);
    if (view === null) return null;
    const allowed = choices(structuredClone(view));
    return structuredClone({ observation: view, choices: allowed });
  };
