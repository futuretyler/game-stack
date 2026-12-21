import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const SIM_DIR = new URL("../packages/sim/", import.meta.url);

const FORBIDDEN: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bDate\b/, "Date (clock)"],
  [/\bperformance\b/, "performance (clock)"],
  [/\bMath\.random\b/, "Math.random"],
  [/\b(setTimeout|setInterval|requestAnimationFrame|queueMicrotask)\b/, "timer"],
  [/\b(window|document|navigator|localStorage|sessionStorage|globalThis|process|fetch|crypto)\b/, "host global"],
];

const stripComments = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/** Every import must be a sibling file inside packages/sim. */
const importSpecifiers = (source: string): string[] =>
  [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/g)].map((m) => m[1] ?? "");

const fenceViolations = (source: string): string[] => {
  const code = stripComments(source);
  const imports = importSpecifiers(code)
    .filter((spec) => !/^\.\/[\w-]+\.ts$/.test(spec))
    .map((spec) => `import "${spec}"`);
  const globals = FORBIDDEN.filter(([pattern]) => pattern.test(code)).map(([, label]) => label);
  return [...imports, ...globals];
};

test("the planted bad simulation file is caught on every rule", () => {
  const planted = readFileSync(new URL("./fixtures/planted-sim-violation.txt", import.meta.url), "utf8");
  assert.deepEqual(fenceViolations(planted), [
    'import "pixi.js"',
    'import "node:fs"',
    'import "../../apps/tools/pilot.ts"',
    "Date (clock)",
    "performance (clock)",
    "Math.random",
    "timer",
    "host global",
  ]);
});

test("every simulation source file passes the fence", () => {
  const files = readdirSync(SIM_DIR, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts"));
  assert.ok(files.length > 0, `found ${files.join(", ")}`);
  for (const name of files) {
    const source = readFileSync(new URL(name, SIM_DIR), "utf8");
    assert.deepEqual(fenceViolations(source), [], `packages/sim/${name}`);
  }
});
