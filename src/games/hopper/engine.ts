/**
 * Road Hopper's rules, no drawing. Hop forward through an endless strip of
 * grass, roads, rivers and railway lines. Cars and trains run you over;
 * in a river you must ride the logs, and drifting off the edge on one is
 * fatal. Dawdle, or fall too far behind the scrolling view, and the hawk
 * swoops down. Your score is the furthest row you reach.
 *
 * So it never feels like the same loop, the strip passes through zones
 * (Meadow, Town, Swamp, Snow, Desert) in a random order, each with its own
 * mix of rows and scenery, and the rows come in many varieties:
 *   roads      cars of mixed sizes, slow long trucks, fast sports cars, or
 *              a highway of several lanes in a row
 *   rivers     drifting logs, lily pads that stay still (hop pad to pad),
 *              turtles that dive under for a moment, or ice floes
 *   railways   one train, or two coming close together
 */

export const COLUMNS = 9;
export const HALF = Math.floor(COLUMNS / 2);
/** Lanes reach past the edges so cars and logs drive on and off. */
export const EDGE = HALF + 4;
export const HOP_TIME = 0.13;
const IDLE_LIMIT = 9;
const BEHIND_LIMIT = 3.5;

export type RowKind = "grass" | "road" | "river" | "rail";
export type Zone = "meadow" | "town" | "swamp" | "snow" | "desert";
export const ZONES: Zone[] = ["meadow", "town", "swamp", "snow", "desert"];
export const ZONE_NAMES: Record<Zone, string> = { meadow: "Meadow", town: "Town", swamp: "Swamp", snow: "Snowfields", desert: "Desert" };
export type Variant = "plain" | "cars" | "trucks" | "racers" | "highway" | "logs" | "pads" | "turtles" | "floes" | "single" | "double";
export type MoverType = "car" | "truck" | "racer" | "log" | "pad" | "turtle" | "floe" | "train";

export interface Mover {
  x: number;
  length: number;
  colour: number;
  type?: MoverType;
  /** Turtles: where in their dive cycle they start, in seconds. */
  phase?: number;
}

/** Turtles stay up for a while, sink, stay under for a moment and come back up. */
export const TURTLE_CYCLE = 6;
const TURTLE_UP = 3.6;
const TURTLE_SINK = 0.8;
const TURTLE_UNDER = 1.2;

/** How far under a turtle group is: 0 up, between 0 and 1 sinking or rising, 1 under water. */
export function turtleDepth(mover: Mover, time: number): number {
  const t = (((time + (mover.phase ?? 0)) % TURTLE_CYCLE) + TURTLE_CYCLE) % TURTLE_CYCLE;
  if (t < TURTLE_UP) return 0;
  if (t < TURTLE_UP + TURTLE_SINK) return (t - TURTLE_UP) / TURTLE_SINK;
  if (t < TURTLE_UP + TURTLE_SINK + TURTLE_UNDER) return 1;
  return 1 - (t - TURTLE_UP - TURTLE_SINK - TURTLE_UNDER) / (TURTLE_CYCLE - TURTLE_UP - TURTLE_SINK - TURTLE_UNDER);
}

export interface Row {
  z: number;
  kind: RowKind;
  zone?: Zone;
  variant?: Variant;
  /** Railway: a second train still to come soon after the first. */
  second?: boolean;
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
  /** The zone being built, where it ends, and zones already used (so they don't repeat too soon). */
  zone: Zone;
  zoneEnds: number;
  zonesUsed: Zone[];
  /** Rows still to build as part of a group (a highway or a wide river). */
  group: { kind: RowKind; variant: Variant; left: number; direction: number } | null;
  /** The zone the hopper is standing in, to announce new ones. */
  here: Zone;
  lastVariant: Variant | "";
}

export type HopperEvent =
  | { kind: "hop" }
  | { kind: "coin" }
  | { kind: "score"; value: number }
  | { kind: "warning" }
  | { kind: "train" }
  | { kind: "zone"; zone: Zone }
  | { kind: "dead"; cause: HopperState["dead"] };

/** How likely each kind of row is in each zone (grass, road, river, rail). */
const ZONE_MIX: Record<Zone, [number, number, number, number]> = {
  meadow: [0.3, 0.32, 0.28, 0.1],
  town: [0.3, 0.5, 0.05, 0.15],
  swamp: [0.3, 0.12, 0.55, 0.03],
  snow: [0.34, 0.26, 0.28, 0.12],
  desert: [0.36, 0.38, 0.0, 0.26],
};

/** Which varieties each kind of row comes in, per zone, with how likely each is. */
const VARIANTS: Record<Zone, Partial<Record<RowKind, Array<[Variant, number]>>>> = {
  meadow: { road: [["cars", 0.6], ["trucks", 0.2], ["racers", 0.2]], river: [["logs", 0.6], ["pads", 0.2], ["turtles", 0.2]] },
  town: { road: [["cars", 0.35], ["highway", 0.3], ["trucks", 0.15], ["racers", 0.2]], river: [["logs", 1]] },
  swamp: { road: [["cars", 1]], river: [["pads", 0.35], ["turtles", 0.35], ["logs", 0.3]] },
  snow: { road: [["cars", 0.5], ["trucks", 0.5]], river: [["floes", 0.6], ["logs", 0.4]] },
  desert: { road: [["trucks", 0.35], ["racers", 0.35], ["highway", 0.3]], river: [["logs", 1]] },
};

function pick<T>(choices: Array<[T, number]>, random: () => number): T {
  let roll = random() * choices.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [choice, weight] of choices) {
    roll -= weight;
    if (roll <= 0) return choice;
  }
  return choices[choices.length - 1][0];
}

function fillRoad(row: Row, variant: Variant, direction: number, difficulty: number, random: () => number) {
  row.variant = variant;
  if (variant === "trucks") {
    // Long, slow lorries with short gaps.
    row.speed = direction * (1.3 + random() * 1.2 + difficulty * 1.5);
    const gap = 3.5 + random() * 2;
    for (let x = -EDGE + random() * gap; x < EDGE; x += 3 + gap + random() * 2) row.movers.push({ x, length: 3, colour: Math.floor(random() * 6), type: "truck" });
  } else if (variant === "racers") {
    // A few very fast sports cars, far apart.
    row.speed = direction * (6 + random() * 2.5 + difficulty * 3);
    const gap = 8 + random() * 5;
    for (let x = -EDGE + random() * gap; x < EDGE; x += gap + random() * 4) row.movers.push({ x, length: 1, colour: Math.floor(random() * 6), type: "racer" });
  } else {
    // Ordinary traffic: cars of mixed lengths, the odd van.
    row.speed = direction * (1.8 + random() * 2.2 + difficulty * 3);
    for (let x = -EDGE + random() * 4; x < EDGE; ) {
      const length = random() < 0.25 ? 2 : 1;
      row.movers.push({ x, length, colour: Math.floor(random() * 6), type: "car" });
      x += length + 2.5 + random() * 4;
    }
  }
}

function fillRiver(row: Row, variant: Variant, direction: number, difficulty: number, random: () => number) {
  row.variant = variant;
  if (variant === "pads") {
    // Lily pads stay still; every column has a path, but not every pad.
    row.speed = 0;
    const columns: number[] = [];
    for (let c = -HALF; c <= HALF; c += 1) if (random() < 0.62 - difficulty * 0.15) columns.push(c);
    if (columns.length < 3) columns.push(-HALF + 1 + Math.floor(random() * (COLUMNS - 2)), Math.floor(random() * 3) - 1);
    for (const c of new Set(columns)) row.movers.push({ x: c - 0.5, length: 1, colour: 0, type: "pad" });
  } else if (variant === "turtles") {
    row.speed = direction * (1 + random() * 1.2 + difficulty);
    const size = 2 + Math.floor(random() * 2);
    const gap = size + 1.5 + random() * 1.5;
    for (let x = -EDGE + random() * gap; x < EDGE; x += gap) row.movers.push({ x, length: size, colour: 0, type: "turtle", phase: random() * TURTLE_CYCLE });
  } else if (variant === "floes") {
    // Small ice floes that drift quickly.
    row.speed = direction * (1.6 + random() * 1.6 + difficulty * 1.5);
    const gap = 2.5 + random() * 1.5 + difficulty;
    for (let x = -EDGE + random() * gap; x < EDGE; x += 1.5 + gap * (0.7 + random() * 0.6)) row.movers.push({ x, length: 1.5, colour: Math.floor(random() * 3), type: "floe" });
  } else {
    row.speed = direction * (1 + random() * 1.5 + difficulty * 1.5);
    const length = Math.max(2, 2 + Math.floor(random() * 3 - difficulty * 1.2));
    const gap = length + 1.5 + random() * 2 + difficulty * 1.5;
    for (let x = -EDGE + random() * gap; x < EDGE; x += gap) row.movers.push({ x, length, colour: 0, type: "log" });
  }
}

function makeRow(state: HopperState, z: number, random: () => number): Row {
  const row = buildRow(state, z, random);
  state.lastVariant = row.kind === "grass" ? "" : row.variant ?? "";
  return row;
}

function buildRow(state: HopperState, z: number, random: () => number): Row {
  const row: Row = { z, kind: "grass", speed: 0, movers: [], trees: [], coin: null, trainIn: 0, warning: false, zone: state.zone };
  if (z < 4) {
    // A safe meadow to start on, with trees round the edges.
    row.trees = z < 0 ? [-HALF - 1, HALF + 1, -HALF, HALF] : [-HALF - 1, HALF + 1];
    return row;
  }
  // Move on to a new zone every 30 to 45 rows, starting and ending on grass.
  if (z >= state.zoneEnds && !state.group) {
    const fresh = ZONES.filter((zone) => !state.zonesUsed.includes(zone));
    const pool = fresh.length ? fresh : ZONES.filter((zone) => zone !== state.zone);
    state.zone = pool[Math.floor(random() * pool.length)];
    state.zonesUsed = fresh.length ? [...state.zonesUsed, state.zone] : [state.zone];
    state.zoneEnds = z + 30 + Math.floor(random() * 16);
    row.zone = state.zone;
    row.trees.push(-HALF - 1, HALF + 1);
    state.lastKind = "grass";
    state.streak = 1;
    return row;
  }
  const difficulty = Math.min(1, z / 250);
  const zone = state.zone;

  // Part of a highway or wide river: same kind, alternating or matching directions.
  if (state.group) {
    const group = state.group;
    row.kind = group.kind;
    group.left -= 1;
    if (group.kind === "road") fillRoad(row, random() < 0.3 ? "trucks" : "cars", group.direction, difficulty, random);
    else fillRiver(row, group.variant, (group.direction = -group.direction), difficulty, random);
    if (group.kind === "road") group.direction = random() < 0.7 ? group.direction : -group.direction;
    row.variant = group.variant === "highway" ? "highway" : row.variant;
    if (group.left <= 0) state.group = null;
    state.lastKind = row.kind;
    return row;
  }

  let kind: RowKind;
  const [grass, road, river] = ZONE_MIX[zone];
  const roll = random();
  if (state.streak >= 4 || (state.lastKind !== "grass" && roll < 0.2)) kind = "grass";
  else if (roll < grass) kind = "grass";
  else if (roll < grass + road) kind = "road";
  else if (roll < grass + road + river) kind = "river";
  else kind = z > 12 ? "rail" : "grass";
  state.streak = kind === state.lastKind ? state.streak + 1 : 1;
  state.lastKind = kind;
  row.kind = kind;
  const direction = random() < 0.5 ? -1 : 1;
  if (kind === "grass") {
    const count = Math.floor(random() * 3) + (random() < 0.5 ? 1 : 0) + (zone === "town" || zone === "desert" ? 0 : random() < 0.3 ? 1 : 0);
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
    const variant = pick<Variant>(VARIANTS[zone].road ?? [["cars", 1]], random);
    if (variant === "highway") {
      state.group = { kind: "road", variant: "highway", left: 1 + Math.floor(random() * 3), direction };
      fillRoad(row, "cars", direction, difficulty, random);
      row.variant = "highway";
    } else fillRoad(row, variant, direction, difficulty, random);
  } else if (kind === "river") {
    let variant = pick<Variant>(VARIANTS[zone].river ?? [["logs", 1]], random);
    // Two lily-pad rows in a row might leave no way across, so the second becomes logs.
    if (variant === "pads" && state.lastVariant === "pads") variant = "logs";
    fillRiver(row, variant, direction, difficulty, random);
    // Rivers are sometimes two or three rows wide.
    if (random() < 0.35 && variant !== "pads") state.group = { kind: "river", variant, left: 1 + Math.floor(random() * 2), direction };
  } else {
    row.speed = direction * 26;
    row.trainIn = 2 + random() * 5;
    row.variant = random() < 0.3 + difficulty * 0.3 ? "double" : "single";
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
    zone: "meadow",
    zoneEnds: 26 + Math.floor(random() * 10),
    zonesUsed: ["meadow"],
    group: null,
    here: "meadow",
    lastVariant: "",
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
        row.movers.push({ x: row.speed > 0 ? -EDGE - 14 : EDGE, length: 14, colour: 0, type: "train" });
        if (Math.abs(row.z - state.z) < 8) events.push({ kind: "train" });
        // On a double line, a second train follows soon after: don't step out the moment the first has gone.
        if (row.variant === "double") row.second = !row.second;
      }
      for (const mover of row.movers) mover.x += row.speed * dt;
      row.movers = row.movers.filter((mover) => mover.x < EDGE + 16 && mover.x + mover.length > -EDGE - 16);
      if (row.movers.length === 0 && row.trainIn <= 0) row.trainIn = row.second ? 1.3 + random() * 0.6 : 3 + random() * 5;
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
      // A diving turtle is no use to stand on once it's mostly under.
      const log = row.movers.find((mover) => moverCovers(mover, state.x, 0.1) && (mover.type !== "turtle" || turtleDepth(mover, state.time) < 0.75));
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

  // Announce a new zone as the hopper reaches it.
  const zone = row?.zone;
  if (zone && zone !== state.here && state.hop >= 1) {
    state.here = zone;
    events.push({ kind: "zone", zone });
  }

  // The view creeps forward, faster the further you are behind; linger and the hawk comes.
  state.scroll += dt * (0.35 + Math.max(0, state.z - state.scroll - 4) * 0.5);
  state.idle += dt;
  if (!state.dead && (state.z < state.scroll - BEHIND_LIMIT || state.idle > IDLE_LIMIT)) state.dead = "hawk";
  if (state.dead) events.push({ kind: "dead", cause: state.dead });
  return events;
}
