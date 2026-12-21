// Angles are whole "binary degrees": 1024 per turn. Sine values are scaled by 4096
// and rounded once into a table, so every tick uses whole numbers only.
export const TURN = 1024;
export const ONE = 4096;

const table = (phase: number): readonly number[] =>
  Array.from({ length: TURN }, (_, i) => Math.round(Math.sin(((i + phase) * 2 * Math.PI) / TURN) * ONE));

const SIN = table(0);
const COS = table(TURN / 4);

export const sin = (angle: number): number => SIN[angle] ?? 0;
export const cos = (angle: number): number => COS[angle] ?? 0;
export const wrapAngle = (angle: number): number => ((angle % TURN) + TURN) % TURN;

/** The table angle whose direction is closest to the vector (x, y). */
export const angleOf = (x: number, y: number): number => {
  let best = 0;
  for (let a = 1; a < TURN; a += 1) {
    if (cos(a) * x + sin(a) * y > cos(best) * x + sin(best) * y) best = a;
  }
  return best;
};
