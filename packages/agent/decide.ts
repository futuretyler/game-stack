/** What a controller is shown: who acts, the allowed choices, and a projected observation. Never the full state. */
export type DecisionRequest<O, A extends string> = Readonly<{
  id: string;
  actor: string;
  choices: readonly A[];
  observation: O;
}>;

/** Any code that answers a request: a script, a model, or a process at the end of a pipe. Its reply is untrusted. */
export type Controller<O, A extends string> = (request: DecisionRequest<O, A>, options: { readonly signal: AbortSignal }) => unknown;

type FallbackReason = "timeout" | "rejected" | "invalid" | "stale" | "unavailable" | "cancelled";

/** The action to apply. `fallback` names why the safe action replaced the controller's reply, or is null. */
export type Decision<A extends string> = Readonly<{ id: string; action: A; fallback: FallbackReason | null }>;

type Ask<O, A extends string> = Readonly<{ actor: string; choices: readonly A[]; fallback: A; observation: O }>;

const deepFreeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
};

type Outcome<A extends string> = Readonly<{ action: A }> | Readonly<{ reason: FallbackReason }>;

/** Check an unknown reply against the request without trusting or keeping any of it. */
const check = <A extends string>(reply: unknown, id: string, choices: readonly A[]): Outcome<A> => {
  try {
    if (reply === undefined) return { reason: "unavailable" };
    if (typeof reply !== "object" || reply === null || Array.isArray(reply) || !("id" in reply) || !("action" in reply)) return { reason: "invalid" };
    const { id: replyId, action } = reply;
    if (typeof replyId !== "string" || typeof action !== "string") return { reason: "invalid" };
    if (replyId !== id) return { reason: "stale" };
    const chosen = choices.find((choice) => choice === action);
    return chosen === undefined ? { reason: "unavailable" } : { action: chosen };
  } catch {
    return { reason: "invalid" }; // a throwing getter or proxy
  }
};

/**
 * Ask a controller for one decision at a time. Every failure becomes the request's named fallback,
 * so the caller always gets an action to apply and only the caller changes state.
 */
export const createDecider = <O, A extends string>(
  controller: Controller<O, A>,
  options: Readonly<{ timeoutMs: number; signal?: AbortSignal }>,
) => {
  return async ({ actor, choices, fallback, observation }: Ask<O, A>): Promise<Decision<A>> => {
    if (!choices.includes(fallback)) throw new Error("the fallback must be one of the choices");
    const id = globalThis.crypto.randomUUID();
    const outer = options.signal;
    if (outer?.aborted) return { id, action: fallback, fallback: "cancelled" };
    const request = deepFreeze({ id, actor, choices: [...choices], observation: structuredClone(observation) });

    const started = performance.now();
    const done = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort = () => {};
    const stopped = new Promise<Outcome<A>>((resolve) => {
      timer = setTimeout(() => resolve({ reason: "timeout" }), options.timeoutMs);
      onAbort = () => resolve({ reason: "cancelled" });
      outer?.addEventListener("abort", onAbort, { once: true });
    });
    let answered: Promise<Outcome<A>>;
    try {
      answered = Promise.resolve(controller(request, { signal: done.signal })).then(
        (reply) => check(reply, id, request.choices),
        (): Outcome<A> => ({ reason: "rejected" }),
      );
    } catch {
      answered = Promise.resolve({ reason: "rejected" });
    }

    let outcome: Outcome<A>;
    try {
      const raced = await Promise.race([answered, stopped]);
      // A controller that blocks the thread can beat the timer; the clock still says it was late.
      outcome = "action" in raced && performance.now() - started > options.timeoutMs ? { reason: "timeout" } : raced;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener("abort", onAbort);
      done.abort();
    }
    if (outer?.aborted) return { id, action: fallback, fallback: "cancelled" };
    return "action" in outcome ? { id, action: outcome.action, fallback: null } : { id, action: fallback, fallback: outcome.reason };
  };
};

/**
 * What one actor may see and do: the same shape an observer returns, or null when there is nothing to decide.
 *
 * @template O The observation the controller may see.
 * @template A One allowed action name.
 */
export type Offer<O, A extends string> = Readonly<{ observation: O; choices: readonly A[] }> | null;

/**
 * Skip missing or empty offers and discard cancelled decisions. For an active offer,
 * {@link createDecider} checks the response and requires a fallback from the choices.
 *
 * @template O The observation the controller may see.
 * @template A One allowed action name.
 */
export const decideFor = async <O, A extends string>(
  controller: Controller<O, A>,
  options: Readonly<{ actor: string; offer: Offer<O, A>; fallback: A; timeoutMs: number; signal?: AbortSignal }>,
): Promise<Decision<A> | null> => {
  const { actor, offer, fallback, timeoutMs, signal } = options;
  if (offer === null || offer.choices.length === 0 || signal?.aborted) return null;
  const decision = await createDecider(controller, { timeoutMs, signal })({ actor, choices: offer.choices, fallback, observation: offer.observation });
  return decision.fallback === "cancelled" || signal?.aborted ? null : decision;
};
