/**
 * Fruit Slicer's rules, no drawing. Fruit is thrown up from the bottom of
 * the screen in waves; swipe through it to slice it. Slice three or more in
 * one swipe for a combo bonus. In Classic, every fruit that falls unsliced
 * is a strike and three strikes end the game; slicing a bomb ends it at
 * once. In Timed you have sixty seconds, there are no strikes, and a bomb
 * costs ten points.
 */

export const WIDTH = 800;
export const HEIGHT = 500;
export const GRAVITY = 820;
export const STRIKES = 3;
export const TIMED_SECONDS = 60;
const MIN_SWIPE_SPEED = 380;

export type Mode = "classic" | "timed";

export const FRUITS = {
  watermelon: { r: 40, skin: "#2f8f3a", skin2: "#7fcf5a", flesh: "#ff4d5a", rind: "#e9f7c8", seeds: "#1a1a1a", juice: "#ff3d4a" },
  orange: { r: 28, skin: "#ff9a1f", skin2: "#ffc766", flesh: "#ffb347", rind: "#fff1d0", seeds: "#fff7e0", juice: "#ffa526" },
  apple: { r: 27, skin: "#d62a2a", skin2: "#ff7b6b", flesh: "#fff3c4", rind: "#ffffff", seeds: "#5a3012", juice: "#fff1a8" },
  lemon: { r: 25, skin: "#f5d90a", skin2: "#fff27a", flesh: "#fff48a", rind: "#fffbe0", seeds: "#f7f2c0", juice: "#fff04a" },
  kiwi: { r: 24, skin: "#8a6a3a", skin2: "#b08a52", flesh: "#8fd14f", rind: "#e8ffd0", seeds: "#1a1a1a", juice: "#9bdc4a" },
  peach: { r: 27, skin: "#ff9f7a", skin2: "#ffd1a1", flesh: "#ffc46b", rind: "#fff0d0", seeds: "#8a3a1a", juice: "#ffb04a" },
  coconut: { r: 30, skin: "#6b4425", skin2: "#8f6238", flesh: "#ffffff", rind: "#f4efe6", seeds: "#f4efe6", juice: "#f7f7ff" },
  plum: { r: 22, skin: "#6a2a8a", skin2: "#a45ad0", flesh: "#ffd24a", rind: "#fff0b0", seeds: "#7a3a12", juice: "#c84ad0" },
} as const;

export type FruitKind = keyof typeof FRUITS | "bomb";
const KINDS = Object.keys(FRUITS) as Array<keyof typeof FRUITS>;

export interface Flying {
  id: number;
  kind: FruitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  r: number;
}

export interface Half {
  kind: keyof typeof FRUITS;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  r: number;
  /** Which way the cut faces (radians). */
  cut: number;
  side: 1 | -1;
}

export interface FruitState {
  mode: Mode;
  flying: Flying[];
  halves: Half[];
  score: number;
  strikes: number;
  time: number;
  /** Seconds left (timed mode). */
  left: number;
  nextWave: number;
  wave: number;
  over: boolean;
  nextId: number;
  best: number;
}

export type FruitEvent =
  | { kind: "throw" }
  | { kind: "slice"; fruit: keyof typeof FRUITS; x: number; y: number; angle: number }
  | { kind: "combo"; count: number; bonus: number; x: number; y: number }
  | { kind: "miss"; x: number }
  | { kind: "bomb"; x: number; y: number }
  | { kind: "over" };

export interface SwipePoint {
  x: number;
  y: number;
  t: number;
}

export function newGame(mode: Mode): FruitState {
  return { mode, flying: [], halves: [], score: 0, strikes: 0, time: 0, left: TIMED_SECONDS, nextWave: 0.8, wave: 0, over: false, nextId: 1, best: 0 };
}

/** Throws a wave of fruit (and sometimes a bomb) up from below. Later waves are bigger and bombs more likely. */
export function throwWave(state: FruitState, random: () => number = Math.random): FruitEvent[] {
  state.wave += 1;
  const count = Math.min(6, 1 + Math.floor(random() * (2 + state.wave / 4)));
  const bombChance = Math.min(0.35, 0.05 + state.wave * 0.012);
  const together = random() < 0.5;
  for (let i = 0; i < count; i += 1) {
    const bomb = random() < bombChance && state.wave > 2;
    const kind: FruitKind = bomb ? "bomb" : KINDS[Math.floor(random() * KINDS.length)];
    const x = WIDTH * (0.15 + random() * 0.7);
    // Aim so the fruit peaks somewhere in the top half, drifting towards the middle.
    const peak = HEIGHT * (0.12 + random() * 0.35);
    const vy = -Math.sqrt(2 * GRAVITY * (HEIGHT + 40 - peak));
    const vx = (WIDTH / 2 - x) * (0.25 + random() * 0.5) + (random() - 0.5) * 80;
    state.flying.push({
      id: state.nextId++,
      kind,
      x,
      y: HEIGHT + 40 + (together ? 0 : i * 60),
      vx,
      vy: vy - (together ? 0 : i * 18),
      angle: random() * Math.PI * 2,
      spin: (random() - 0.5) * 6,
      r: kind === "bomb" ? 26 : FRUITS[kind].r,
    });
  }
  return [{ kind: "throw" }];
}

export function step(state: FruitState, dt: number, random: () => number = Math.random): FruitEvent[] {
  const events: FruitEvent[] = [];
  if (state.over) return events;
  state.time += dt;
  if (state.mode === "timed") {
    state.left = Math.max(0, state.left - dt);
    if (state.left <= 0) {
      state.over = true;
      events.push({ kind: "over" });
      return events;
    }
  }
  state.nextWave -= dt;
  if (state.nextWave <= 0 && state.flying.length < 3) {
    events.push(...throwWave(state, random));
    state.nextWave = Math.max(0.9, 2.2 - state.wave * 0.04);
  }
  for (const fruit of state.flying) {
    fruit.vy += GRAVITY * dt;
    fruit.x += fruit.vx * dt;
    fruit.y += fruit.vy * dt;
    fruit.angle += fruit.spin * dt;
  }
  // Fruit that falls back off the bottom unsliced.
  const gone = state.flying.filter((fruit) => fruit.vy > 0 && fruit.y - fruit.r > HEIGHT + 10);
  for (const fruit of gone) {
    if (fruit.kind === "bomb") continue;
    events.push({ kind: "miss", x: fruit.x });
    if (state.mode === "classic") {
      state.strikes += 1;
      if (state.strikes >= STRIKES) {
        state.over = true;
        events.push({ kind: "over" });
      }
    }
  }
  state.flying = state.flying.filter((fruit) => !gone.includes(fruit));
  for (const half of state.halves) {
    half.vy += GRAVITY * dt;
    half.x += half.vx * dt;
    half.y += half.vy * dt;
    half.angle += half.spin * dt;
  }
  state.halves = state.halves.filter((half) => half.y - half.r < HEIGHT + 60);
  return events;
}

function segmentHitsCircle(a: SwipePoint, b: SwipePoint, cx: number, cy: number, r: number): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length > 0 ? Math.max(0, Math.min(1, ((cx - a.x) * dx + (cy - a.y) * dy) / length)) : 0;
  const px = a.x + dx * t - cx;
  const py = a.y + dy * t - cy;
  return px * px + py * py <= r * r;
}

/**
 * Checks a swipe (the last few pointer positions) against the flying fruit.
 * Only a fast enough stroke cuts. Returns what was sliced.
 */
export function swipe(state: FruitState, points: SwipePoint[]): FruitEvent[] {
  const events: FruitEvent[] = [];
  if (state.over || points.length < 2) return events;
  let sliced = 0;
  let lastX = 0;
  let lastY = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dt = Math.max(0.001, b.t - a.t);
    const speed = Math.hypot(b.x - a.x, b.y - a.y) / dt;
    if (speed < MIN_SWIPE_SPEED) continue;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    for (const fruit of state.flying.slice()) {
      if (!segmentHitsCircle(a, b, fruit.x, fruit.y, fruit.r)) continue;
      state.flying = state.flying.filter((other) => other !== fruit);
      if (fruit.kind === "bomb") {
        events.push({ kind: "bomb", x: fruit.x, y: fruit.y });
        if (state.mode === "classic") {
          state.over = true;
          events.push({ kind: "over" });
          return events;
        }
        state.score = Math.max(0, state.score - 10);
        continue;
      }
      sliced += 1;
      lastX = fruit.x;
      lastY = fruit.y;
      state.score += 1;
      events.push({ kind: "slice", fruit: fruit.kind, x: fruit.x, y: fruit.y, angle });
      // The two halves fly apart either side of the cut.
      const nx = -Math.sin(angle);
      const ny = Math.cos(angle);
      for (const side of [1, -1] as const) {
        state.halves.push({
          kind: fruit.kind,
          x: fruit.x + nx * side * 4,
          y: fruit.y + ny * side * 4,
          vx: fruit.vx * 0.6 + nx * side * 90,
          vy: Math.min(fruit.vy, 0) * 0.4 + ny * side * 90,
          angle,
          spin: side * (1.5 + Math.abs(fruit.spin) * 0.3),
          r: fruit.r,
          cut: angle,
          side,
        });
      }
    }
  }
  if (sliced >= 3) {
    state.score += sliced;
    events.push({ kind: "combo", count: sliced, bonus: sliced, x: lastX, y: lastY });
  }
  return events;
}
