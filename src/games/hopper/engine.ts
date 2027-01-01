/**
 * Road Hopper's rules, no drawing. Hop forward through an endless strip of
 * grass, roads, rivers and railway lines. Cars and trains run you over;
 * in a river you must ride the logs, and drifting off the edge on one is
 * fatal. Dawdle, or fall too far behind the scrolling view, and the hawk
 * swoops down. Your score is the furthest row you reach.
 */

export const COLUMNS = 9;
export const HALF = Math.floor(COLUMNS / 2);
/** Lanes reach past the edges so cars and logs drive on and off. */
export const EDGE = HALF + 4;
export const HOP_TIME = 0.13;
const IDLE_LIMIT = 9;
const BEHIND_LIMIT = 3.5;

export type RowKind = "grass" | "road" | "river" | "rail";

export interface Mover {
  x: number;
  length: number;
  colour: number;
}

export interface Row {
  z: number;
  kind: RowKind;
  /** Lane speed in columns per second (sign is direction). */
  speed: number;
  movers: Mover[];
  /** Trees on grass, as column numbers. */
  trees: number[];
  coin: number | null;
  /** Railway: seconds until the next train, and whether the warning light is on. */
  trainIn: number;
  warning: boolean;
}

export interface HopperState {
  rows: Map<number, Row>;
  x: number;
  z: number;
  /** Where the hop started, and how far through it (0 to 1, 1 when standing). */
  fromX: number;
  fromZ: number;
  hop: number;
  facing: "up" | "down" | "left" | "right";
  best: number;
  coins: number;
  time: number;
  /** The view scrolls forward on its own; fall behind it and you're caught. */
  scroll: number;
  idle: number;
  dead: "" | "car" | "train" | "water" | "drift" | "hawk";
  /** How far the generator has built. */
  built: number;
  lastKind: RowKind;
  streak: number;
}

export type HopperEvent =
  | { kind: "hop" }
  | { kind: "coin" }
  | { kind: "score"; value: number }
  | { kind: "warning" }
  | { kind: "train" }
  | { kind: "dead"; cause: HopperState["dead"] };

function makeRow(state: HopperState, z: number, random: () => number): Row {
  const row: Row = { z, kind: "grass", speed: 0, movers: [], trees: [], coin: null, trainIn: 0, warning: false };
  if (z < 4) {
    // A safe meadow to start on, with trees round the edges.
    row.trees = z < 0 ? [-HALF - 1, HALF + 1, -HALF, HALF] : [-HALF - 1, HALF + 1];
    return row;
  }
  const difficulty = Math.min(1, z / 250);
  let kind: RowKind;
  const roll = random();
  if (state.streak >= 4 || (state.lastKind !== "grass" && roll < 0.22)) kind = "grass";
  else if (roll < 0.52) kind = "road";
  else if (roll < 0.8) kind = "river";
  else if (roll < 0.9 && z > 12) kind = "rail";
  else kind = "grass";
  state.streak = kind === state.lastKind ? state.streak + 1 : 1;
  state.lastKind = kind;
  row.kind = kind;
  const direction = random() < 0.5 ? -1 : 1;
  if (kind === "grass") {
    const count = Math.floor(random() * 3) + (random() < 0.5 ? 1 : 0);
    for (let i = 0; i < count; i += 1) {
      const column = Math.floor(random() * COLUMNS) - HALF;
      if (!row.trees.includes(column)) row.trees.push(column);
    }
    row.trees.push(-HALF - 1, HALF + 1);
    if (random() < 0.18) {
      const free = [];
      for (let c = -HALF; c <= HALF; c += 1) if (!row.trees.includes(c)) free.push(c);
      row.coin = free[Math.floor(random() * free.length)] ?? null;
    }
  } else if (kind === "road") {
    row.speed = direction * (1.8 + random() * 2.2 + difficulty * 3);
    const length = random() < 0.25 ? 2 : 1;
    const gap = 3 + Math.floor(random() * 4) + length;
    for (let x = -EDGE + random() * gap; x < EDGE; x += gap + random() * 2) row.movers.push({ x, length, colour: Math.floor(random() * 6) });
  } else if (kind === "river") {
    row.speed = direction * (1 + random() * 1.5 + difficulty * 1.5);
    const length = 2 + Math.floor(random() * 3 - difficulty * 1.2);
    const gap = length + 1.5 + random() * 2 + difficulty * 1.5;
    for (let x = -EDGE + random() * gap; x < EDGE; x += gap) row.movers.push({ x, length: Math.max(2, length), colour: 0 });
  } else {
    row.speed = direction * 26;
    row.trainIn = 2 + random() * 5;
  }
  return row;
}

export function ensureRows(state: HopperState, random: () => number) {
  while (state.built < state.z + 24) {
    state.built += 1;
    state.rows.set(state.built, makeRow(state, state.built, random));
  }
  for (const z of state.rows.keys()) if (z < state.z - 12) state.rows.delete(z);
}

export function newGame(random: () => number = Math.random): HopperState {
  const state: HopperState = {
    rows: new Map(),
    x: 0,
    z: 0,
    fromX: 0,
    fromZ: 0,
    hop: 1,
    facing: "up",
    best: 0,
    coins: 0,
    time: 0,
    scroll: 0,
    idle: 0,
    dead: "",
    built: -8,
    lastKind: "grass",
    streak: 0,
  };
  for (let z = -8; z <= -8; z += 1) state.rows.set(z, makeRow(state, z, random));
  ensureRows(state, random);
  return state;
}

export function rowAt(state: HopperState, z: number): Row | undefined {
  return state.rows.get(z);
}

/** Starts a hop one square in a direction, unless a tree is in the way. */
export function hop(state: HopperState, direction: HopperState["facing"]): HopperEvent[] {
  if (state.dead || state.hop < 1) return [];
  state.facing = direction;
  const targetX = Math.round(state.x) + (direction === "left" ? -1 : direction === "right" ? 1 : 0);
  const targetZ = state.z + (direction === "up" ? 1 : direction === "down" ? -1 : 0);
  if (targetX < -HALF || targetX > HALF) return [];
  const target = state.rows.get(targetZ);
  if (!target || (target.kind === "grass" && target.trees.includes(targetX))) return [];
  state.fromX = state.x;
  state.fromZ = state.z;
  state.x = targetX;
  state.z = targetZ;
  state.hop = 0;
  state.idle = 0;
  return [{ kind: "hop" }];
}

function moverCovers(mover: Mover, x: number, padding: number): boolean {
  return x > mover.x - padding && x < mover.x + mover.length + padding;
}

export function step(state: HopperState, dt: number, random: () => number = Math.random): HopperEvent[] {
  const events: HopperEvent[] = [];
  if (state.dead) return events;
  state.time += dt;
  ensureRows(state, random);

  // Move the traffic, logs and trains.
  for (const row of state.rows.values()) {
    if (row.kind === "road" || row.kind === "river") {
      for (const mover of row.movers) {
        mover.x += row.speed * dt;
        if (row.speed > 0 && mover.x > EDGE) mover.x -= EDGE * 2 + mover.length;
        if (row.speed < 0 && mover.x + mover.length < -EDGE) mover.x += EDGE * 2 + mover.length;
      }
    } else if (row.kind === "rail") {
      row.trainIn -= dt;
      const warned = row.warning;
      row.warning = row.trainIn < 1.2 && row.trainIn > 0;
      if (row.warning && !warned && Math.abs(row.z - state.z) < 8) events.push({ kind: "warning" });
      if (row.trainIn <= 0 && row.movers.length === 0) {
        row.movers.push({ x: row.speed > 0 ? -EDGE - 14 : EDGE, length: 14, colour: 0 });
        if (Math.abs(row.z - state.z) < 8) events.push({ kind: "train" });
      }
      for (const mover of row.movers) mover.x += row.speed * dt;
      row.movers = row.movers.filter((mover) => mover.x < EDGE + 16 && mover.x + mover.length > -EDGE - 16);
      if (row.movers.length === 0 && row.trainIn <= 0) row.trainIn = 3 + random() * 5;
    }
  }

  if (state.hop < 1) {
    state.hop = Math.min(1, state.hop + dt / HOP_TIME);
    if (state.hop >= 1 && state.z > state.best) {
      state.best = state.z;
      events.push({ kind: "score", value: state.best });
    }
  }
  const row = state.rows.get(state.z);
  if (row && state.hop >= 1) {
    if (row.kind === "grass" && row.coin === Math.round(state.x)) {
      row.coin = null;
      state.coins += 1;
      events.push({ kind: "coin" });
    }
    if (row.kind === "river") {
      const log = row.movers.find((mover) => moverCovers(mover, state.x, 0.1));
      if (!log) state.dead = "water";
      else {
        state.x += row.speed * dt;
        if (state.x < -HALF - 0.6 || state.x > HALF + 0.6) state.dead = "drift";
      }
    }
  }
  if (row && (row.kind === "road" || row.kind === "rail") && state.hop > 0.5) {
    if (row.movers.some((mover) => moverCovers(mover, state.x, 0.35))) state.dead = row.kind === "road" ? "car" : "train";
  }

  // The view creeps forward, faster the further you are behind; linger and the hawk comes.
  state.scroll += dt * (0.35 + Math.max(0, state.z - state.scroll - 4) * 0.5);
  state.idle += dt;
  if (!state.dead && (state.z < state.scroll - BEHIND_LIMIT || state.idle > IDLE_LIMIT)) state.dead = "hawk";
  if (state.dead) events.push({ kind: "dead", cause: state.dead });
  return events;
}
