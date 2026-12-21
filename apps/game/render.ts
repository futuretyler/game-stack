import { Application, Container, Graphics, Text } from "pixi.js";
import { SUBPIXEL, type SimState } from "../../packages/sim/sim.ts";
import { TRACK, type Point } from "../../packages/sim/track.ts";

const C = {
  paper: 0xf2ede2,
  ink: 0x141414,
  accent: 0xff4b1f,
  grass: 0x9cae74,
  grassDark: 0x8a9d63,
  grassLight: 0xadbe84,
  verge: 0xd9ceb0,
  gravel: 0xe4d6ae,
  asphalt: 0x3a3a3c,
  asphaltLight: 0x4a4a4d,
  tree: 0x3d5a31,
  treeLight: 0x5b7a42,
  water: 0x8fb3ad,
  mustard: 0xe3b23c,
} as const;

const HW = TRACK.halfWidth;
const path = TRACK.path;
const at = (i: number): Point => path[((i % path.length) + path.length) % path.length] ?? { x: 0, y: 0 };

const tangent = (i: number): Point => {
  const a = at(i - 1);
  const b = at(i + 1);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
};
const normal = (i: number): Point => {
  const t = tangent(i);
  return { x: -t.y, y: t.x };
};
const offset = (i: number, d: number): Point => {
  const p = at(i);
  const n = normal(i);
  return { x: p.x + n.x * d, y: p.y + n.y * d };
};
/** Signed bend at a path point: positive turns toward +normal. */
const bend = (i: number): number => {
  const a = tangent(i - 2);
  const b = tangent(i + 2);
  return a.x * b.y - a.y * b.x;
};

const distanceToTrack = (x: number, y: number): number => {
  let best = Infinity;
  for (const p of path) best = Math.min(best, Math.hypot(p.x - x, p.y - y));
  return best;
};

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const loop = (g: Graphics, points: readonly Point[]): Graphics => {
  const [first, ...rest] = points;
  if (first === undefined) return g;
  g.moveTo(first.x, first.y);
  for (const p of rest) g.lineTo(p.x, p.y);
  return g.closePath();
};

const GRANDSTAND = { x: 600, y: 920, w: 420, h: 50 };
const PITS = { x: 640, y: 744, w: 380, h: 30 };
const POND = { x: 520, y: 560, rx: 120, ry: 70 };

const drawTerrain = (): Graphics => {
  const { width, height } = TRACK.world;
  const g = new Graphics().rect(0, 0, width, height).fill(C.grass);
  for (let x = -height; x < width; x += 90) {
    g.poly([x, 0, x + 45, 0, x + 45 + height * 0.5, height, x + height * 0.5, height]).fill({ color: C.grassLight, alpha: 0.35 });
  }
  const r = rng(7);
  for (let i = 0; i < 2600; i += 1) {
    const x = r() * width;
    const y = r() * height;
    g.rect(x, y, 2 + r() * 3, 1.2).fill({ color: r() > 0.5 ? C.grassDark : C.grassLight, alpha: 0.7 });
  }
  return g;
};

const drawTrack = (): Container => {
  const layer = new Container();
  const g = new Graphics();
  for (let i = 0; i < path.length; i += 1) {
    const b = bend(i);
    if (Math.abs(b) < 0.32) continue;
    const p = offset(i, -Math.sign(b) * (HW + 26));
    g.circle(p.x, p.y, 30).fill(C.gravel);
  }
  loop(g, path).stroke({ width: HW * 2 + 22, color: C.verge, join: "round" });
  loop(g, path).stroke({ width: HW * 2 + 6, color: C.paper, join: "round" });
  loop(g, path).stroke({ width: HW * 2 - 2, color: C.asphalt, join: "round" });
  loop(g, path).stroke({ width: HW * 0.9, color: C.asphaltLight, alpha: 0.35, join: "round" });
  const r = rng(11);
  for (let i = 0; i < 1800; i += 1) {
    const p = offset(Math.floor(r() * path.length), (r() * 2 - 1) * (HW - 4));
    g.circle(p.x, p.y, 0.8 + r()).fill({ color: r() > 0.5 ? 0x000000 : 0xffffff, alpha: 0.12 });
  }
  layer.addChild(g);

  const curbs = new Graphics();
  for (let i = 0; i < path.length; i += 1) {
    if (Math.abs(bend(i)) < 0.18) continue;
    for (const side of [1, -1]) {
      const a = offset(i, side * (HW - 3));
      const b = offset(i + 1, side * (HW - 3));
      curbs.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 7, color: i % 2 === 0 ? C.accent : C.paper, cap: "butt" });
    }
  }
  layer.addChild(curbs);

  const chevrons = new Graphics();
  for (let i = 6; i < path.length; i += 9) {
    if (TRACK.gates.some((gate) => Math.abs(gate.pathIndex - i) < 4)) continue;
    const p = at(i);
    const t = tangent(i);
    const n = normal(i);
    const tip = { x: p.x + t.x * 7, y: p.y + t.y * 7 };
    chevrons
      .moveTo(p.x - t.x * 5 + n.x * 9, p.y - t.y * 5 + n.y * 9)
      .lineTo(tip.x, tip.y)
      .lineTo(p.x - t.x * 5 - n.x * 9, p.y - t.y * 5 - n.y * 9)
      .stroke({ width: 3, color: C.paper, alpha: 0.32, cap: "round", join: "round" });
  }
  layer.addChild(chevrons);

  const start = TRACK.gates[0];
  if (start !== undefined) {
    const p = at(start.pathIndex);
    const t = tangent(start.pathIndex);
    const n = normal(start.pathIndex);
    const sq = 8;
    const checker = new Graphics();
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < (2 * HW) / sq; col += 1) {
        const ox = p.x + t.x * (row - 1) * sq + n.x * (col * sq - HW);
        const oy = p.y + t.y * (row - 1) * sq + n.y * (col * sq - HW);
        checker
          .poly([ox, oy, ox + t.x * sq, oy + t.y * sq, ox + t.x * sq + n.x * sq, oy + t.y * sq + n.y * sq, ox + n.x * sq, oy + n.y * sq])
          .fill((row + col) % 2 === 0 ? C.ink : C.paper);
      }
    }
    const s = TRACK.start;
    for (const side of [1, -1]) {
      const a = { x: s.x - t.x * 18 + n.x * side * 12, y: s.y - t.y * 18 + n.y * side * 12 };
      checker
        .moveTo(a.x + t.x * 12, a.y + t.y * 12)
        .lineTo(a.x, a.y)
        .lineTo(a.x - n.x * side * 6, a.y - n.y * side * 6)
        .stroke({ width: 2, color: C.paper, alpha: 0.8 });
    }
    layer.addChild(checker);
  }
  return layer;
};

const tree = (g: Graphics, x: number, y: number, r: number) => {
  g.ellipse(x + r * 0.45, y + r * 0.55, r, r * 0.8).fill({ color: 0x000000, alpha: 0.16 });
  g.circle(x, y, r).fill(C.tree);
  g.circle(x - r * 0.25, y - r * 0.25, r * 0.62).fill(C.treeLight);
  g.circle(x - r * 0.4, y - r * 0.4, r * 0.22).fill({ color: 0xffffff, alpha: 0.18 });
};

const drawScenery = (): Graphics => {
  const g = new Graphics();
  g.ellipse(POND.x, POND.y, POND.rx + 8, POND.ry + 8).fill(C.verge);
  g.ellipse(POND.x, POND.y, POND.rx, POND.ry).fill(C.water);
  g.ellipse(POND.x - 30, POND.y - 18, POND.rx * 0.45, POND.ry * 0.25).fill({ color: 0xffffff, alpha: 0.18 });

  for (let i = 0; i < path.length; i += 1) {
    const b = bend(i);
    if (Math.abs(b) < 0.32 || i % 2 === 1) continue;
    const p = offset(i, -Math.sign(b) * (HW + 60));
    if (distanceToTrack(p.x, p.y) < HW + 40) continue;
    g.circle(p.x, p.y, 5).fill(C.ink);
    g.circle(p.x, p.y, 2).fill(i % 4 === 0 ? C.accent : C.paper);
  }

  const pit = PITS;
  g.rect(pit.x + 5, pit.y + 6, pit.w, pit.h).fill({ color: 0x000000, alpha: 0.16 });
  g.rect(pit.x, pit.y, pit.w, pit.h).fill(C.paper).stroke({ width: 1.5, color: C.ink });
  for (let x = pit.x + 12; x < pit.x + pit.w - 20; x += 32) {
    g.rect(x, pit.y + pit.h - 12, 22, 12).fill(C.ink);
  }
  g.rect(pit.x, pit.y, pit.w, 5).fill(C.accent);

  const gs = GRANDSTAND;
  g.rect(gs.x + 6, gs.y + 6, gs.w, gs.h).fill({ color: 0x000000, alpha: 0.18 });
  g.rect(gs.x, gs.y, gs.w, gs.h).fill(C.paper).stroke({ width: 1.5, color: C.ink });
  const crowd = rng(3);
  const colours = [C.accent, C.ink, C.mustard, C.paper, 0x6b8fb0];
  for (let row = 0; row < 4; row += 1) {
    for (let x = gs.x + 6; x < gs.x + gs.w - 4; x += 6) {
      g.circle(x + (row % 2) * 3, gs.y + 10 + row * 8, 2.2).fill(colours[Math.floor(crowd() * colours.length)] ?? C.ink);
    }
  }
  g.rect(gs.x - 4, gs.y - 6, gs.w + 8, 7).fill(C.ink);

  const r = rng(21);
  const inBox = (x: number, y: number, b: { x: number; y: number; w: number; h: number }) =>
    x > b.x - 30 && x < b.x + b.w + 30 && y > b.y - 30 && y < b.y + b.h + 30;
  let planted = 0;
  for (let tries = 0; tries < 4000 && planted < 170; tries += 1) {
    const x = 10 + r() * (TRACK.world.width - 20);
    const y = 10 + r() * (TRACK.world.height - 20);
    if (distanceToTrack(x, y) < HW + 70) continue;
    if (inBox(x, y, GRANDSTAND) || inBox(x, y, PITS)) continue;
    if (((x - POND.x) / (POND.rx + 30)) ** 2 + ((y - POND.y) / (POND.ry + 30)) ** 2 < 1) continue;
    tree(g, x, y, 8 + r() * 11);
    planted += 1;
  }
  return g;
};

const drawCar = (ghost: boolean): Container => {
  const car = new Container();
  const g = new Graphics();
  if (!ghost) g.roundRect(-12, -5, 28, 14, 5).fill({ color: 0x000000, alpha: 0.28 });
  for (const [x, y] of [[-9, -8], [-9, 4], [6, -7.5], [6, 3.5]] as const) g.roundRect(x, y, 7, 4, 1.2).fill(C.ink);
  const body = [-14, -5, 4, -6, 14, -2.2, 15, 0, 14, 2.2, 4, 6, -14, 5];
  if (ghost) g.poly(body).fill({ color: C.paper, alpha: 0.85 }).stroke({ width: 1.5, color: C.ink });
  else g.poly(body).fill(C.accent);
  g.rect(-16, -7, 4, 14).fill(C.ink);
  g.rect(12, -7, 2.5, 14).fill(C.ink);
  g.rect(-12, -1, 24, 2).fill({ color: ghost ? C.ink : C.paper, alpha: 0.85 });
  g.ellipse(-2, 0, 5, 3.4).fill(C.ink);
  g.circle(-2.5, 0, 2).fill(ghost ? C.paper : C.mustard);
  if (!ghost) g.moveTo(-10, -3.6).lineTo(6, -4).stroke({ width: 1, color: 0xffffff, alpha: 0.5 });
  car.addChild(g);
  if (ghost) car.alpha = 0.55;
  return car;
};

export type Frame = Readonly<{
  car: SimState;
  carBefore: SimState;
  ghost: SimState | null;
  ghostBefore: SimState | null;
  /** 0..1 between the last two ticks. */
  blend: number;
  /** Zoom in on the car when the full circuit would be too small to drive. */
  follow: boolean;
}>;

const lerpAngle = (a: number, b: number, t: number): number => {
  const d = ((((b - a) % 1024) + 1536) % 1024) - 512;
  return ((a + d * t) * Math.PI * 2) / 1024;
};

const place = (sprite: Container, before: SimState, now: SimState, t: number) => {
  sprite.position.set(
    (before.x + (now.x - before.x) * t) / SUBPIXEL,
    (before.y + (now.y - before.y) * t) / SUBPIXEL,
  );
  sprite.rotation = lerpAngle(before.heading, now.heading, t);
};

export const createRenderer = async (host: HTMLElement) => {
  const app = new Application();
  await app.init({ resizeTo: host, antialias: true, backgroundColor: C.paper, autoDensity: true, resolution: Math.min(window.devicePixelRatio, 2) });
  host.appendChild(app.canvas);

  const world = new Container();
  world.addChild(drawTerrain(), drawTrack(), drawScenery());
  const gates = new Graphics();
  const gateLabel = new Text({ text: "", style: { fontFamily: "ui-monospace, Menlo, monospace", fontSize: 13, fontWeight: "700", fill: C.paper } });
  const gateTag = new Graphics();
  const ghost = drawCar(true);
  const car = drawCar(false);
  const pointer = new Graphics().poly([0, -6, 12, 0, 0, 6, 3, 0]).fill(C.accent).stroke({ width: 1, color: C.ink });
  world.addChild(gates, gateTag, gateLabel, ghost, car, pointer);
  app.stage.addChild(world);

  let shownGate = -1;
  const drawGates = (next: number) => {
    shownGate = next;
    gates.clear();
    TRACK.gates.forEach((gate) => {
      const p = at(gate.pathIndex);
      const n = normal(gate.pathIndex);
      const a = { x: p.x + n.x * HW, y: p.y + n.y * HW };
      const b = { x: p.x - n.x * HW, y: p.y - n.y * HW };
      if (gate.index === next) {
        gates.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 5, color: C.accent });
      } else if (gate.index !== 0) {
        for (let s = 0; s < 1; s += 0.2) {
          gates.moveTo(a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s).lineTo(a.x + (b.x - a.x) * (s + 0.1), a.y + (b.y - a.y) * (s + 0.1));
        }
        gates.stroke({ width: 2, color: C.paper, alpha: 0.5 });
      }
    });
    const gate = TRACK.gates[next];
    if (gate === undefined) return;
    const tagAt = offset(gate.pathIndex, HW + 18);
    gateLabel.text = next === 0 ? "FINISH" : `G${next}`;
    gateTag.clear().rect(tagAt.x - gateLabel.width / 2 - 5, tagAt.y - 10, gateLabel.width + 10, 20).fill(C.ink);
    gateLabel.position.set(tagAt.x - gateLabel.width / 2, tagAt.y - gateLabel.height / 2);
  };

  let zoom = 0;
  let cx = TRACK.world.width / 2;
  let cy = TRACK.world.height / 2;

  return {
    draw: (frame: Frame) => {
      if (frame.car.nextGate !== shownGate) drawGates(frame.car.nextGate);
      place(car, frame.carBefore, frame.car, frame.blend);
      ghost.visible = frame.ghost !== null && frame.ghostBefore !== null;
      if (frame.ghost !== null && frame.ghostBefore !== null) place(ghost, frame.ghostBefore, frame.ghost, frame.blend);

      const gate = TRACK.gates[frame.car.nextGate];
      const target = gate === undefined ? car.position : at(gate.pathIndex);
      const dx = target.x - car.x;
      const dy = target.y - car.y;
      const far = Math.hypot(dx, dy);
      pointer.visible = !frame.car.onTrack || far > 320;
      if (pointer.visible && far > 0) pointer.position.set(car.x + (dx / far) * 30, car.y + (dy / far) * 30);
      pointer.rotation = Math.atan2(dy, dx);

      const { width, height } = app.screen;
      const fit = Math.min(width / (TRACK.world.width + 40), height / (TRACK.world.height + 40));
      const wanted = frame.follow ? Math.max(fit, 0.62) : fit;
      zoom = zoom === 0 ? wanted : zoom + (wanted - zoom) * 0.08;
      const focusX = zoom > fit * 1.01 ? car.x : TRACK.world.width / 2;
      const focusY = zoom > fit * 1.01 ? car.y : TRACK.world.height / 2;
      cx += (focusX - cx) * 0.15;
      cy += (focusY - cy) * 0.15;
      const halfW = width / zoom / 2;
      const halfH = height / zoom / 2;
      const clampAxis = (v: number, half: number, size: number) => (half * 2 >= size ? size / 2 : Math.max(half, Math.min(size - half, v)));
      const vx = clampAxis(cx, halfW, TRACK.world.width);
      const vy = clampAxis(cy, halfH, TRACK.world.height);
      world.scale.set(zoom);
      world.position.set(width / 2 - vx * zoom, height / 2 - vy * zoom);
    },
    /** True when the whole circuit would draw the car too small to steer comfortably. */
    needsFollow: (): boolean => Math.min(app.screen.width / TRACK.world.width, app.screen.height / TRACK.world.height) < 0.5,
  };
};
