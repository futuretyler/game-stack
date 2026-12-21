import type { Readable } from "node:stream";
import type { Controller } from "./decide.ts";

/** Longest reply line read, in UTF-16 units; longer lines are dropped unread. */
export const MAX_LINE = 4096;

/** Counts rejected input without recording its contents. */
export type Ignored = "oversize" | "not-json" | "other-id" | "idle";

type Open = Readonly<{ id: string; settle: (reply: unknown) => void }>;

/**
 * Send each request as one JSON line. Only the first line with the open request ID can answer it.
 * Closing the input releases the current wait and makes later requests unavailable.
 * @template O The observation to serialize.
 * @template A The action names the caller accepts.
 */
export const lineController = <O, A extends string>(
  input: Readable,
  write: (line: string) => void,
  onIgnored: (why: Ignored) => void,
) => {
  let open: Open | null = null;
  let partial = "";
  let dropping = false;
  let ended = input.destroyed || input.readableEnded;

  const onLine = (line: string) => {
    if (open === null) return onIgnored("idle");
    let reply: unknown;
    try {
      reply = JSON.parse(line);
    } catch {
      return onIgnored("not-json");
    }
    if (typeof reply !== "object" || reply === null || !("id" in reply) || reply.id !== open.id) return onIgnored("other-id");
    open.settle(reply);
  };
  const onData = (chunk: string) => {
    const parts = chunk.split("\n");
    const tail = parts.pop() ?? "";
    for (const part of parts) {
      if (dropping || partial.length + part.length > MAX_LINE) onIgnored("oversize");
      else onLine(partial + part);
      partial = "";
      dropping = false;
    }
    if (dropping) return;
    partial += tail;
    if (partial.length > MAX_LINE) {
      partial = "";
      dropping = true;
    }
  };
  const onEnd = () => {
    ended = true;
    open?.settle(undefined);
  };
  input.setEncoding("utf8");
  input.on("data", onData).on("end", onEnd).on("close", onEnd).on("error", onEnd);

  const controller: Controller<O, A> = (request, { signal }) =>
    new Promise<unknown>((resolve) => {
      if (ended || signal.aborted || open !== null) return resolve(undefined);
      const abort = () => settle(undefined);
      const settle = (reply: unknown) => {
        signal.removeEventListener("abort", abort);
        open = null;
        resolve(reply);
      };
      open = { id: request.id, settle };
      signal.addEventListener("abort", abort, { once: true });
      write(`${JSON.stringify(request)}\n`);
    });

  /** Stop reading so an input left open cannot keep the process alive. */
  const close = () => {
    onEnd();
    input.off("data", onData).off("end", onEnd).off("close", onEnd).off("error", onEnd);
    input.destroy();
  };

  return { controller, close };
};
