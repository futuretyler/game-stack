import { Cause, Effect, FiberSet, type Scope } from "effect";
import { decideFor, type Controller, type Decision, type DecisionRequest } from "./decide.ts";

/**
 * Bind an Effect controller to the services in the current scope.
 * A turn has its own scope. Cancelling it leaves shared services available for other turns.
 * @template O The actor's observation.
 * @template A An offered action name.
 * @template R Services the controller needs from the surrounding scope.
 */
export const createEffectRuntime = <O, A extends string, R = never>(
  choose: (request: DecisionRequest<O, A>) => Effect.Effect<unknown, unknown, R | Scope.Scope>,
) => Effect.gen(function* () {
  const scope = yield* Effect.scope;
  const closed = () => scope.state._tag === "Closed";
  const run = yield* FiberSet.makeRuntimePromise<R>();
  const lifetime = new AbortController();
  // Finalizers run in reverse order. Cancel the decision before interruption can produce a fallback.
  yield* Effect.addFinalizer(() => Effect.sync(() => lifetime.abort()));
  const controller: Controller<O, A> = (request, turn) => {
    // A controller can stop without a reply while the game still needs an action.
    const reply = Effect.catchCauseIf(Effect.scoped(choose(request)), Cause.hasInterruptsOnly, () => Effect.void);
    return run(reply, turn);
  };
  return {
    /** Use the same checks as decideFor. Pending and new calls return null once shutdown starts. */
    async decide(options: Parameters<typeof decideFor<O, A>>[1]): Promise<Decision<A> | null> {
      if (closed()) return null;
      const { actor, offer, fallback, timeoutMs, signal: parent } = options;
      const signal = parent ? AbortSignal.any([parent, lifetime.signal]) : lifetime.signal;
      const decision = await decideFor(controller, { actor, offer, fallback, timeoutMs, signal });
      return closed() || signal.aborted ? null : decision;
    },
  };
});
