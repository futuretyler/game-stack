import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const packages = new URL("../packages/", import.meta.url);

const FORBIDDEN: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bDate\b/, "Date (clock)"],
  [/\bIntl\.DateTimeFormat\b/, "Intl.DateTimeFormat (clock)"],
  [/\bperformance\b/, "performance (clock)"],
  [/\bMath\.random\b/, "Math.random"],
  [/\b(setTimeout|setInterval|requestAnimationFrame|queueMicrotask)\b/, "timer"],
  [/\b(window|document|navigator|localStorage|sessionStorage|globalThis|process|fetch|crypto)\b/, "host global"],
];

const stripComments = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

const importSpecifiers = (source: string): string[] =>
  [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'`]([^"'`]+)["'`]/g)].map((m) => m[1] ?? "");

const fenceViolations = (file: string, source: string): string[] => {
  const code = stripComments(source);
  const imports = importSpecifiers(code)
    .filter((spec) => !(file === "agent/lines.ts" && spec === "node:stream"))
    .filter((spec) => !(file === "agent/effect.ts" && spec === "effect"))
    .filter((spec) => spec === "./effect.ts" || !/^\.\/[\w-]+\.ts$/.test(spec))
    .map((spec) => `import "${spec}"`);
  if (!file.startsWith("sim/") && !file.startsWith("observation/")) return imports;
  const globals = FORBIDDEN.filter(([pattern]) => pattern.test(code)).map(([, label]) => label);
  return [...imports, ...globals];
};

test("the planted bad simulation file is caught on every rule", () => {
  const planted = readFileSync(new URL("./fixtures/planted-sim-violation.txt", import.meta.url), "utf8");
  assert.deepEqual(fenceViolations("sim/planted.ts", planted), [
    'import "some-renderer"',
    'import "node:fs"',
    'import "../outside/helper.ts"',
    "Date (clock)",
    "performance (clock)",
    "Math.random",
    "timer",
    "host global",
  ]);
});

test("an optional module cannot re-export another module or depend on application code", () => {
  const source = 'export { simulate } from "../sim/sim.ts"; import "../../app.ts";';
  assert.deepEqual(fenceViolations("agent/decide.ts", source), ['import "../sim/sim.ts"', 'import "../../app.ts"']);
});

test("only the optional runtime can load Effect, even through a local import", () => {
  assert.deepEqual(fenceViolations("agent/decide.ts", 'import "effect"; import "./effect.ts";'), [
    'import "effect"', 'import "./effect.ts"',
  ]);
});

test("observation cannot consult a clock or random source", () => {
  assert.deepEqual(fenceViolations("observation/observe.ts", "Date.now() + Math.random()"), ["Date (clock)", "Math.random"]);
  const code = 'import(`../sim/sim.ts`); new Intl.DateTimeFormat().format()';
  assert.deepEqual(fenceViolations("observation/observe.ts", code), ['import "../sim/sim.ts"', "Intl.DateTimeFormat (clock)"]);
});

test("engine modules stay independent and simulation and observation stay free of host calls", () => {
  const files = readdirSync(packages, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts"));
  assert.ok(files.length > 0);
  for (const name of files) {
    const file = name.replaceAll("\\", "/");
    const source = readFileSync(new URL(file, packages), "utf8");
    assert.deepEqual(fenceViolations(file, source), [], `packages/${file}`);
  }
});
