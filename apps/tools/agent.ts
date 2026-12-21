import { Result } from "effect";
import type { Controller } from "../../packages/agent/decide.ts";
import { MAX_LINE, lineController, type Ignored } from "../../packages/agent/lines.ts";
import { makeReplay, parseReplay, toReplayJson } from "../../packages/replay/replay.ts";
import { PACES, SAFE_PACE, driveLap, type Pace } from "./agent-lap.ts";
import type { Telemetry } from "./pilot.ts";

const HELP = `Drive one lap of the time trial with a decision maker, and print the lap as a replay.

usage: pnpm agent > lap.json
       pnpm agent --stdio [--timeout-ms N]

Before the start and after each gate (8 decisions), the driver picks a pace for the next section:
  ${Object.entries(PACES)
    .map(([pace, brakeAhead]) => `${pace} (brakeAhead ${brakeAhead})`)
    .join(", ")}.
The scripted pilot steers every tick. With no options, every pace is ${SAFE_PACE}, which reproduces
scenarios/apex-01-lap.json exactly.

--stdio        Ask an external driver. Each request is one JSON line on stdout:
                 {"id":"<request id>","actor":"driver","choices":["steady","cautious","push"],
                  "observation":{"tick":127,"nextGate":2,"speed":330,"onTrack":true}}
               Reply with one JSON line on stdin:
                 {"id":"<the request id>","action":"push"}
               Lines for other IDs are ignored. The last stdout line is the replay (it has no "id").
--timeout-ms N Wait at most N ms for each reply (1 to 60000, default 5000).
               Reply lines over ${MAX_LINE} characters are dropped.

A late, invalid, unavailable or missing reply applies ${SAFE_PACE}. stderr lists each decision.
Check the result with: pnpm inspect lap.json
`;

type Args = Readonly<{ stdio: boolean; timeoutMs: number }>;

const parseArgs = (argv: readonly string[]): Args | "help" | string => {
  let stdio = false;
  let timeoutMs = 5000;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--stdio") stdio = true;
    else if (arg === "--timeout-ms") {
      const value = argv[i + 1] ?? "";
      if (!/^\d{1,5}$/.test(value) || Number(value) < 1 || Number(value) > 60_000) return "--timeout-ms needs 1 to 60000";
      timeoutMs = Number(value);
      i += 1;
    } else return "unknown option";
  }
  return { stdio, timeoutMs };
};

const args = parseArgs(process.argv.slice(2));
if (args === "help") {
  process.stdout.write(HELP);
} else if (typeof args === "string") {
  process.stderr.write(`agent: ${args}\nRun pnpm agent --help for usage.\n`);
  process.exitCode = 1;
} else {
  await run(args);
}

async function run({ stdio, timeoutMs }: Args): Promise<void> {
  const ignored = new Map<Ignored, number>();
  const pipe = stdio
    ? lineController<Telemetry, Pace>(
        process.stdin,
        (line) => process.stdout.write(line),
        (why) => ignored.set(why, (ignored.get(why) ?? 0) + 1),
      )
    : null;
  const steady: Controller<Telemetry, Pace> = (request) => ({ id: request.id, action: SAFE_PACE });

  const lap = await driveLap(pipe?.controller ?? steady, { timeoutMs }).finally(() => pipe?.close());

  lap.decisions.forEach((decision, i) => {
    const note = decision.fallback === null ? "" : ` (fallback: ${decision.fallback})`;
    process.stderr.write(`agent: decision ${i + 1}/${lap.decisions.length} ${decision.action}${note}\n`);
  });
  for (const [why, count] of ignored) process.stderr.write(`agent: ignored ${count} input line(s): ${why}\n`);

  const parsed = parseReplay(makeReplay(lap.masks));
  if (Result.isFailure(parsed)) {
    process.stderr.write(`agent: no replay, the lap did not finish: ${parsed.failure.message}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(toReplayJson(parsed.success.replay));
}
