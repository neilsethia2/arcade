/**
 * Rush Hour Cab: the rules, with no drawing. A new city is laid out every
 * game (blocks of buildings, parks and plazas, landmarks in new places,
 * ramps on different streets). People wait on the pavements; pick one up,
 * get them to their landmark before their patience runs out, and earn the
 * fare plus tips for jumps, near misses and drifts on the way. Dropping
 * someone off quickly adds time to the clock; the game ends when it runs out.
 *
 * Coordinates: x runs east, z runs south, y is up. A heading of 0 faces +z;
 * forward is (sin heading, cos heading).
 */

export const BLOCK = 64;
export const ROAD = 16;
export const WALK = 4;
export const GRID = 8;
export const CITY = GRID * BLOCK;
export const FPS = 60;
export const STEP = 1 / FPS;
export const START_TIME = 60;
export const MAX_SPEED = 34;
export const GRAVITY = 26;
export const WAITING = 12;
const WHEELBASE = 2.7;
const CAR_CIRCLE = 1.15;
const CAR_OFFSET = 1.3;

export type BlockKind = "city" | "park" | "plaza";
export type RoofKind = "flat" | "tank" | "spire" | "garden" | "dome";
export type TrafficKind = "sedan" | "hatch" | "van" | "bus";

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Building extends Rect {
  height: number;
  colour: string;
  roof: RoofKind;
  landmark?: number;
}

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export interface Block {
  i: number;
  j: number;
  kind: BlockKind;
  buildings: Building[];
  trees: Array<Circle & { size: number }>;
  fountain?: Circle;
}

export interface Landmark {
  name: string;
  colour: string;
  block: { i: number; j: number };
  /** Where the taxi stops: on the pavement in front. */
  spot: { x: number; z: number };
  /** The direction the entrance faces (towards the road). */
  facing: number;
}

export interface Ramp {
  /** The low end, on the road centre line. */
  x: number;
  z: number;
  /** The heading you drive up it. */
  dir: number;
  length: number;
  width: number;
  height: number;
}

export interface Passenger {
  id: number;
  x: number;
  z: number;
  /** The direction they face (towards the road). */
  facing: number;
  dest: number;
  /** 0 green (short trip), 1 yellow, 2 orange, 3 red (across town). */
  tier: 0 | 1 | 2 | 3;
  shirt: string;
  skin: string;
  hair: string;
}

export interface Traffic {
  id: number;
  kind: TrafficKind;
  colour: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
  cruise: number;
  /** The intersection it is heading for, and where it came from. */
  to: [number, number];
  from: [number, number];
  stun: number;
  lastMiss: number;
  lastBump: number;
}

export interface Taxi {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  heading: number;
  /** Front-wheel angle (positive is a right turn). */
  steer: number;
  air: boolean;
  airTime: number;
  onRamp: number;
  driftTime: number;
  /** How sideways the taxi is sliding, 0 to 1 (for smoke and tyre squeal). */
  slide: number;
  lastCrash: number;
}

export interface Ride {
  passenger: Passenger;
  left: number;
  limit: number;
  fare: number;
  distance: number;
  tips: number;
}

export interface DriveInput {
  /** 1 accelerate, -1 brake then reverse. */
  throttle: number;
  /** 1 right, -1 left. */
  steer: number;
  handbrake: boolean;
}

export type CabEvent =
  | { kind: "pickup"; passenger: Passenger; limit: number }
  | { kind: "drop"; fare: number; bonus: number; rating: "speedy" | "normal" | "slow" }
  | { kind: "tip"; reason: "air" | "miss" | "drift"; amount: number; combo: number }
  | { kind: "crash"; force: number }
  | { kind: "launch" }
  | { kind: "land"; airTime: number }
  | { kind: "timeout" }
  | { kind: "hurry" }
  | { kind: "over" };

export interface CabState {
  blocks: Block[];
  landmarks: Landmark[];
  ramps: Ramp[];
  lamps: Circle[];
  /** Obstacles sorted into the blocks they sit in, for quick collision checks. */
  solids: Map<number, { rects: Rect[]; circles: Circle[] }>;
  passengers: Passenger[];
  traffic: Traffic[];
  taxi: Taxi;
  ride: Ride | null;
  clock: number;
  time: number;
  money: number;
  fares: number;
  tips: number;
  combo: number;
  bestCombo: number;
  delivered: number;
  over: boolean;
  nextId: number;
  spawnIn: number;
  guide: { x: number; z: number } | null;
  routeLength: number;
  guideTimer: number;
}

export const LANDMARK_NAMES = [
  "Central Station",
  "City Hospital",
  "Sunset Pier",
  "Grand Stadium",
  "Art Museum",
  "Pizza Palace",
  "Skyline Hotel",
  "Star Cinema",
  "Mega Mall",
  "Old Library",
  "Science Centre",
  "Burger Barn",
  "Fire Station",
  "Bowling Alley",
  "City Hall",
  "Aquarium",
  "Music Hall",
  "Ice Rink",
];

const LANDMARK_COLOURS = ["#e84a3c", "#3aa0e8", "#f2b233", "#46b96a", "#a45ad8", "#ff7a3a", "#2cc4b8", "#e85aa0", "#6a7ae8", "#c8a070"];
const FACADES = ["#c9b8a0", "#a8b4c0", "#d8cdb8", "#8e9aa8", "#b89a80", "#c0c8cc", "#9aa890", "#d4b090", "#7a8898", "#e0d8c8", "#a08878", "#bfc6b0"];
const TRAFFIC_COLOURS = ["#c8ccd0", "#2a2e34", "#f4f4f2", "#b02a2a", "#2a4ea0", "#3a6a4a", "#8a8e94", "#d87a2a", "#5a2a6a", "#e8d8b0"];
const SHIRTS = ["#e84a3c", "#3a7ae8", "#46b96a", "#f2b233", "#a45ad8", "#ffffff", "#2a2a2a", "#ff7a9a", "#2cc4b8"];
const SKINS = ["#f1c9a5", "#e0ac84", "#c68a5e", "#a06a42", "#7a4e30", "#5a3a24"];
const HAIRS = ["#1a1410", "#3a2414", "#6a4420", "#c89a50", "#8a8a8a", "#a03a1a"];

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)];
const key = (i: number, j: number) => i * 100 + j;

export function blockRect(i: number, j: number): Rect {
  return { x0: i * BLOCK + ROAD / 2, z0: j * BLOCK + ROAD / 2, x1: (i + 1) * BLOCK - ROAD / 2, z1: (j + 1) * BLOCK - ROAD / 2 };
}

/** The part of a block inside the pavement. */
export function innerRect(i: number, j: number): Rect {
  const r = blockRect(i, j);
  return { x0: r.x0 + WALK, z0: r.z0 + WALK, x1: r.x1 - WALK, z1: r.z1 - WALK };
}

/** A point on a block's pavement: side 0 north, 1 east, 2 south, 3 west; t along it; inset from the kerb. */
function pavementPoint(i: number, j: number, side: number, t: number, inset: number) {
  const r = blockRect(i, j);
  const w = r.x1 - r.x0;
  switch (side) {
    case 0:
      return { x: r.x0 + t * w, z: r.z0 + inset, facing: Math.PI };
    case 1:
      return { x: r.x1 - inset, z: r.z0 + t * w, facing: Math.PI / 2 };
    case 2:
      return { x: r.x0 + t * w, z: r.z1 - inset, facing: 0 };
    default:
      return { x: r.x0 + inset, z: r.z0 + t * w, facing: -Math.PI / 2 };
  }
}

function buildCity(random: () => number) {
  const blocks: Block[] = [];
  const centre = CITY / 2;
  for (let i = 0; i < GRID; i += 1) {
    for (let j = 0; j < GRID; j += 1) {
      const roll = random();
      const kind: BlockKind = roll < 0.11 ? "park" : roll < 0.18 ? "plaza" : "city";
      blocks.push({ i, j, kind, buildings: [], trees: [] });
    }
  }
  // At least two parks and one plaza.
  const cityBlocks = () => blocks.filter((b) => b.kind === "city");
  while (blocks.filter((b) => b.kind === "park").length < 2) pick(cityBlocks(), random).kind = "park";
  if (!blocks.some((b) => b.kind === "plaza")) pick(cityBlocks(), random).kind = "plaza";

  for (const block of blocks) {
    const inner = innerRect(block.i, block.j);
    const cx = (inner.x0 + inner.x1) / 2;
    const cz = (inner.z0 + inner.z1) / 2;
    if (block.kind === "park") {
      for (let tries = 0; tries < 80 && block.trees.length < 14; tries += 1) {
        const x = inner.x0 + 2 + random() * (inner.x1 - inner.x0 - 4);
        const z = inner.z0 + 2 + random() * (inner.z1 - inner.z0 - 4);
        if (block.trees.every((tree) => Math.hypot(tree.x - x, tree.z - z) > 6.5)) block.trees.push({ x, z, r: 0.8, size: 0.8 + random() * 0.6 });
      }
      continue;
    }
    if (block.kind === "plaza") {
      block.fountain = { x: cx, z: cz, r: 5 };
      continue;
    }
    // Downtown (the middle) is taller.
    const distance = Math.hypot(cx - centre, cz - centre);
    const tall = Math.exp(-(distance * distance) / (2 * (CITY * 0.27) ** 2));
    const lots = splitLots(inner, random);
    for (const lot of lots) {
      const height = 8 + tall * 48 * (0.55 + random() * 0.7) + random() * 8;
      const roof: RoofKind = height > 40 && random() < 0.4 ? "spire" : random() < 0.3 ? "tank" : random() < 0.15 ? "garden" : "flat";
      block.buildings.push({ ...lot, height, colour: pick(FACADES, random), roof });
    }
  }
  return blocks;
}

function splitLots(r: Rect, random: () => number): Rect[] {
  const gap = 1.2;
  const mx = r.x0 + (r.x1 - r.x0) * (0.35 + random() * 0.3);
  const mz = r.z0 + (r.z1 - r.z0) * (0.35 + random() * 0.3);
  const pattern = Math.floor(random() * 5);
  switch (pattern) {
    case 0:
      return [r];
    case 1:
      return [
        { ...r, x1: mx - gap / 2 },
        { ...r, x0: mx + gap / 2 },
      ];
    case 2:
      return [
        { ...r, z1: mz - gap / 2 },
        { ...r, z0: mz + gap / 2 },
      ];
    case 3:
      return [
        { x0: r.x0, z0: r.z0, x1: mx - gap / 2, z1: mz - gap / 2 },
        { x0: mx + gap / 2, z0: r.z0, x1: r.x1, z1: mz - gap / 2 },
        { x0: r.x0, z0: mz + gap / 2, x1: mx - gap / 2, z1: r.z1 },
        { x0: mx + gap / 2, z0: mz + gap / 2, x1: r.x1, z1: r.z1 },
      ];
    default:
      return [
        { ...r, x1: mx - gap / 2 },
        { x0: mx + gap / 2, z0: r.z0, x1: r.x1, z1: mz - gap / 2 },
        { x0: mx + gap / 2, z0: mz + gap / 2, x1: r.x1, z1: r.z1 },
      ];
  }
}

function placeLandmarks(blocks: Block[], random: () => number): Landmark[] {
  const names = [...LANDMARK_NAMES].sort(() => random() - 0.5).slice(0, 10);
  const candidates = blocks.filter((b) => b.kind === "city").sort(() => random() - 0.5);
  const chosen: Block[] = [];
  // Spread them out: no two landmarks in neighbouring blocks if it can be helped.
  for (const block of candidates) {
    if (chosen.length >= names.length) break;
    if (chosen.every((other) => Math.abs(other.i - block.i) + Math.abs(other.j - block.j) > 1)) chosen.push(block);
  }
  for (const block of candidates) {
    if (chosen.length >= names.length) break;
    if (!chosen.includes(block)) chosen.push(block);
  }
  return chosen.map((block, index) => {
    // The landmark takes the whole block as one building.
    const inner = innerRect(block.i, block.j);
    const height = 14 + random() * 22;
    block.buildings = [{ ...inner, height, colour: LANDMARK_COLOURS[index % LANDMARK_COLOURS.length], roof: random() < 0.5 ? "dome" : "flat", landmark: index }];
    const side = Math.floor(random() * 4);
    const spot = pavementPoint(block.i, block.j, side, 0.5, WALK / 2);
    return { name: names[index], colour: LANDMARK_COLOURS[index % LANDMARK_COLOURS.length], block: { i: block.i, j: block.j }, spot: { x: spot.x, z: spot.z }, facing: spot.facing };
  });
}

function placeRamps(random: () => number): Ramp[] {
  const ramps: Ramp[] = [];
  const count = 6 + Math.floor(random() * 3);
  for (let tries = 0; tries < 200 && ramps.length < count; tries += 1) {
    const vertical = random() < 0.5;
    const a = Math.floor(random() * (GRID + 1));
    const b = Math.floor(random() * GRID);
    const forwards = random() < 0.5;
    const length = 9;
    const mid = b * BLOCK + BLOCK / 2;
    const start = forwards ? mid - length / 2 : mid + length / 2;
    const ramp: Ramp = vertical
      ? { x: a * BLOCK, z: start, dir: forwards ? 0 : Math.PI, length, width: 5, height: 1.8 }
      : { x: start, z: a * BLOCK, dir: forwards ? Math.PI / 2 : -Math.PI / 2, length, width: 5, height: 1.8 };
    if (ramps.every((other) => Math.hypot(other.x - ramp.x, other.z - ramp.z) > BLOCK * 1.5)) ramps.push(ramp);
  }
  return ramps;
}

function indexSolids(blocks: Block[], lamps: Circle[]) {
  const solids = new Map<number, { rects: Rect[]; circles: Circle[] }>();
  const cell = (x: number, z: number) => {
    const k = key(Math.floor(x / BLOCK), Math.floor(z / BLOCK));
    let entry = solids.get(k);
    if (!entry) {
      entry = { rects: [], circles: [] };
      solids.set(k, entry);
    }
    return entry;
  };
  for (const block of blocks) {
    const entry = cell((block.i + 0.5) * BLOCK, (block.j + 0.5) * BLOCK);
    entry.rects.push(...block.buildings);
    entry.circles.push(...block.trees);
    if (block.fountain) entry.circles.push(block.fountain);
  }
  for (const lamp of lamps) cell(lamp.x, lamp.z).circles.push(lamp);
  return solids;
}

function placeLamps(blocks: Block[]): Circle[] {
  const lamps: Circle[] = [];
  for (const block of blocks) {
    for (let side = 0; side < 4; side += 1) {
      for (const t of [0.2, 0.8]) {
        const p = pavementPoint(block.i, block.j, side, t, 0.7);
        lamps.push({ x: p.x, z: p.z, r: 0.3 });
      }
    }
  }
  return lamps;
}

function newTraffic(id: number, random: () => number): Traffic {
  // Start somewhere along a random street, heading for the next corner.
  const vertical = random() < 0.5;
  const a = Math.floor(random() * (GRID + 1));
  const b = Math.floor(random() * GRID);
  let from: [number, number] = vertical ? [a, b] : [b, a];
  let to: [number, number] = vertical ? [a, b + 1] : [b + 1, a];
  if (random() < 0.5) [from, to] = [to, from];
  const t = 0.2 + random() * 0.6;
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const heading = Math.atan2(dx, dz);
  const lane = ROAD / 4;
  const roll = random();
  const kind: TrafficKind = roll < 0.45 ? "sedan" : roll < 0.75 ? "hatch" : roll < 0.92 ? "van" : "bus";
  const cruise = kind === "bus" ? 9 : 10 + random() * 5;
  return {
    id,
    kind,
    colour: kind === "bus" ? pick(["#e8a020", "#2a7ad8", "#d83a3a"], random) : pick(TRAFFIC_COLOURS, random),
    x: (from[0] + dx * t) * BLOCK - dz * lane,
    z: (from[1] + dz * t) * BLOCK + dx * lane,
    heading,
    speed: cruise,
    cruise,
    to,
    from,
    stun: 0,
    lastMiss: -10,
    lastBump: -10,
  };
}

export function trafficRadius(kind: TrafficKind): number {
  return kind === "bus" ? 2.6 : kind === "van" ? 2.2 : 1.9;
}

export function newGame(random: () => number = Math.random): CabState {
  const blocks = buildCity(random);
  const landmarks = placeLandmarks(blocks, random);
  const lamps = placeLamps(blocks);
  const state: CabState = {
    blocks,
    landmarks,
    ramps: placeRamps(random),
    lamps,
    solids: indexSolids(blocks, lamps),
    passengers: [],
    traffic: [],
    taxi: {
      x: Math.floor(GRID / 2) * BLOCK - ROAD / 4,
      z: Math.floor(GRID / 2) * BLOCK + BLOCK / 2,
      y: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      heading: Math.PI,
      steer: 0,
      air: false,
      airTime: 0,
      onRamp: 0,
      driftTime: 0,
      slide: 0,
      lastCrash: -10,
    },
    ride: null,
    clock: START_TIME,
    time: 0,
    money: 0,
    fares: 0,
    tips: 0,
    combo: 0,
    bestCombo: 0,
    delivered: 0,
    over: false,
    nextId: 1,
    spawnIn: 0,
    guide: null,
    routeLength: 0,
    guideTimer: 0,
  };
  // The taxi starts on a random street facing along it.
  const vertical = random() < 0.5;
  const a = 1 + Math.floor(random() * (GRID - 1));
  const b = 1 + Math.floor(random() * (GRID - 2));
  const facing = random() < 0.5 ? 0 : Math.PI;
  if (vertical) {
    state.taxi.x = a * BLOCK + (facing === 0 ? -ROAD / 4 : ROAD / 4);
    state.taxi.z = b * BLOCK + BLOCK / 2;
    state.taxi.heading = facing;
  } else {
    state.taxi.x = b * BLOCK + BLOCK / 2;
    state.taxi.z = a * BLOCK + (facing === 0 ? ROAD / 4 : -ROAD / 4);
    state.taxi.heading = facing + Math.PI / 2;
  }
  for (let i = 0; i < 18; i += 1) {
    const car = newTraffic(state.nextId++, random);
    if (Math.hypot(car.x - state.taxi.x, car.z - state.taxi.z) > 30) state.traffic.push(car);
  }
  for (let i = 0; i < WAITING; i += 1) spawnPassenger(state, random, true);
  return state;
}

/** How far it is to drive from one point to another along the streets, and which corner to head for first. */
export function route(from: { x: number; z: number }, to: { x: number; z: number }): { length: number; next: { x: number; z: number } } {
  const a = segmentOf(from);
  const b = segmentOf(to);
  if (a.nodes[0] === b.nodes[0] && a.nodes[1] === b.nodes[1]) return { length: Math.hypot(to.x - from.x, to.z - from.z), next: { x: to.x, z: to.z } };
  const size = GRID + 1;
  const dist = new Array<number>(size * size).fill(Infinity);
  const prev = new Array<number>(size * size).fill(-1);
  const done = new Array<boolean>(size * size).fill(false);
  const pos = (n: number) => ({ x: Math.floor(n / size) * BLOCK, z: (n % size) * BLOCK });
  for (const n of a.nodes) {
    const p = pos(n);
    dist[n] = Math.hypot(from.x - a.road.x, from.z - a.road.z) + Math.hypot(p.x - a.road.x, p.z - a.road.z);
  }
  for (;;) {
    let best = -1;
    for (let n = 0; n < dist.length; n += 1) if (!done[n] && dist[n] < Infinity && (best < 0 || dist[n] < dist[best])) best = n;
    if (best < 0) break;
    done[best] = true;
    if (b.nodes.every((n) => done[n])) break;
    const i = Math.floor(best / size);
    const j = best % size;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni > GRID || nj > GRID) continue;
      const n = ni * size + nj;
      if (dist[best] + BLOCK < dist[n]) {
        dist[n] = dist[best] + BLOCK;
        prev[n] = best;
      }
    }
  }
  let end = b.nodes[0];
  let length = Infinity;
  for (const n of b.nodes) {
    const p = pos(n);
    const total = dist[n] + Math.hypot(p.x - b.road.x, p.z - b.road.z) + Math.hypot(to.x - b.road.x, to.z - b.road.z);
    if (total < length) {
      length = total;
      end = n;
    }
  }
  const path = [end];
  while (prev[path[0]] >= 0) path.unshift(prev[path[0]]);
  let next = pos(path[0]);
  if (Math.hypot(next.x - from.x, next.z - from.z) < 9) next = path.length > 1 ? pos(path[1]) : { x: to.x, z: to.z };
  return { length, next };
}

function segmentOf(p: { x: number; z: number }) {
  const size = GRID + 1;
  const clampNode = (v: number) => Math.max(0, Math.min(GRID, v));
  const clampCell = (v: number) => Math.max(0, Math.min(GRID - 1, v));
  const i = clampNode(Math.round(p.x / BLOCK));
  const j = clampNode(Math.round(p.z / BLOCK));
  const dx = Math.abs(p.x - i * BLOCK);
  const dz = Math.abs(p.z - j * BLOCK);
  if (dx <= dz) {
    const j0 = clampCell(Math.floor(p.z / BLOCK));
    return { nodes: [i * size + j0, i * size + j0 + 1], road: { x: i * BLOCK, z: Math.max(j0 * BLOCK, Math.min((j0 + 1) * BLOCK, p.z)) } };
  }
  const i0 = clampCell(Math.floor(p.x / BLOCK));
  return { nodes: [i0 * size + j, (i0 + 1) * size + j], road: { x: Math.max(i0 * BLOCK, Math.min((i0 + 1) * BLOCK, p.x)), z: j * BLOCK } };
}

function tierFor(length: number): 0 | 1 | 2 | 3 {
  return length > 470 ? 3 : length > 320 ? 2 : length > 180 ? 1 : 0;
}

export function spawnPassenger(state: CabState, random: () => number, anywhere = false): Passenger | null {
  for (let tries = 0; tries < 40; tries += 1) {
    const block = pick(state.blocks, random);
    const side = Math.floor(random() * 4);
    let t = 0.12 + random() * 0.76;
    if (Math.abs(t - 0.2) < 0.06 || Math.abs(t - 0.8) < 0.06) t = 0.5;
    const p = pavementPoint(block.i, block.j, side, t, 2.2);
    const taxi = state.taxi;
    const away = Math.hypot(p.x - taxi.x, p.z - taxi.z);
    if (!anywhere && away < 40) continue;
    if (away < 12) continue;
    if (state.passengers.some((other) => Math.hypot(other.x - p.x, other.z - p.z) < 30)) continue;
    if (state.landmarks.some((landmark) => Math.hypot(landmark.spot.x - p.x, landmark.spot.z - p.z) < 10)) continue;
    const options = state.landmarks.map((landmark, index) => ({ index, length: route(p, landmark.spot).length })).filter((option) => option.length > 90);
    if (!options.length) continue;
    const chosen = pick(options, random);
    const passenger: Passenger = {
      id: state.nextId++,
      x: p.x,
      z: p.z,
      facing: p.facing,
      dest: chosen.index,
      tier: tierFor(chosen.length),
      shirt: pick(SHIRTS, random),
      skin: pick(SKINS, random),
      hair: pick(HAIRS, random),
    };
    state.passengers.push(passenger);
    return passenger;
  }
  return null;
}

export function speedOf(taxi: Taxi): number {
  return Math.hypot(taxi.vx, taxi.vz);
}

export function forwardSpeed(taxi: Taxi): number {
  return taxi.vx * Math.sin(taxi.heading) + taxi.vz * Math.cos(taxi.heading);
}

function groundHeight(state: CabState, x: number, z: number): { height: number; ramp: Ramp | null; along: number } {
  for (const ramp of state.ramps) {
    const fx = Math.sin(ramp.dir);
    const fz = Math.cos(ramp.dir);
    const along = (x - ramp.x) * fx + (z - ramp.z) * fz;
    const side = (x - ramp.x) * -fz + (z - ramp.z) * fx;
    if (Math.abs(side) <= ramp.width / 2 && along >= 0 && along <= ramp.length) return { height: (ramp.height * along) / ramp.length, ramp, along };
  }
  return { height: 0, ramp: null, along: 0 };
}

function tip(state: CabState, reason: "air" | "miss" | "drift", events: CabEvent[], extra = 0) {
  if (!state.ride) return;
  const amount = 1 + Math.floor(state.combo / 4) + extra;
  state.combo += 1;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  state.money += amount;
  state.tips += amount;
  state.ride.tips += amount;
  events.push({ kind: "tip", reason, amount, combo: state.combo });
}

function driveTaxi(state: CabState, input: DriveInput, events: CabEvent[]) {
  const taxi = state.taxi;
  const dt = STEP;
  const fx = Math.sin(taxi.heading);
  const fz = Math.cos(taxi.heading);
  // Right is (-cos, sin).
  const rx = -fz;
  const rz = fx;
  let forward = taxi.vx * fx + taxi.vz * fz;
  let side = taxi.vx * rx + taxi.vz * rz;
  const speed = Math.hypot(forward, side);

  // Steering: the wheels turn less at speed, and move towards the target smoothly.
  const maxSteer = 0.6 / (1 + Math.abs(forward) / 16);
  const target = input.steer * maxSteer;
  taxi.steer += (target - taxi.steer) * Math.min(1, dt * 10);

  if (!taxi.air) {
    if (input.throttle > 0) {
      const push = forward < MAX_SPEED ? 24 * (1 - Math.max(0, forward) / (MAX_SPEED * 1.15)) + 4 : 0;
      forward += push * input.throttle * dt;
    } else if (input.throttle < 0) {
      if (forward > 0.5) forward = Math.max(0, forward - 42 * dt);
      else forward = Math.max(-11, forward - 14 * dt);
    } else forward -= Math.sign(forward) * Math.min(Math.abs(forward), 5 * dt);
    forward -= forward * 0.12 * dt;
    if (input.handbrake) forward -= Math.sign(forward) * Math.min(Math.abs(forward), 9 * dt);

    // Turning: like a real car, the turn rate depends on speed and wheel angle.
    const yaw = (forward / WHEELBASE) * Math.tan(taxi.steer) * (input.handbrake ? 1.55 : 1);
    taxi.heading -= yaw * dt;
    // Grip pulls sideways sliding back in line; the handbrake lets it slide.
    const grip = input.handbrake ? 1.6 : speed > 24 && Math.abs(taxi.steer) > 0.2 ? 6 : 11;
    side *= Math.exp(-grip * dt);
    // A drift keeps some speed going the old way.
    const nfx = Math.sin(taxi.heading);
    const nfz = Math.cos(taxi.heading);
    taxi.vx = forward * nfx + side * -nfz;
    taxi.vz = forward * nfz + side * nfx;
    taxi.slide = Math.min(1, Math.abs(side) / Math.max(6, speed));
    const drifting = speed > 11 && (taxi.slide > 0.28 || (input.handbrake && Math.abs(taxi.steer) > 0.1));
    if (drifting) {
      taxi.driftTime += dt;
      if (taxi.driftTime >= 0.9) {
        taxi.driftTime -= 0.9;
        tip(state, "drift", events);
      }
    } else taxi.driftTime = 0;
  } else {
    taxi.vx *= 1 - 0.02 * dt;
    taxi.vz *= 1 - 0.02 * dt;
    taxi.slide = 0;
  }

  // Move, then ramps and gravity.
  const oldX = taxi.x;
  const oldZ = taxi.z;
  taxi.x += taxi.vx * dt;
  taxi.z += taxi.vz * dt;
  const ground = groundHeight(state, taxi.x, taxi.z);
  if (taxi.air) {
    taxi.vy -= GRAVITY * dt;
    taxi.y += taxi.vy * dt;
    taxi.airTime += dt;
    if (taxi.y <= ground.height) {
      taxi.y = ground.height;
      taxi.air = false;
      events.push({ kind: "land", airTime: taxi.airTime });
      if (taxi.airTime > 0.45) tip(state, "air", events, taxi.airTime > 1.1 ? 2 : 0);
      taxi.vy = 0;
      taxi.airTime = 0;
    }
  } else if (ground.ramp) {
    const ramp = ground.ramp;
    const up = taxi.vx * Math.sin(ramp.dir) + taxi.vz * Math.cos(ramp.dir);
    if (up > 0 || taxi.onRamp > 0) {
      taxi.y = ground.height;
      taxi.onRamp = ground.height;
    } else if (ground.height > 0.5) {
      // Driving into the tall end: it's a wall.
      taxi.x = oldX;
      taxi.z = oldZ;
      bounce(state, taxi, Math.sin(ramp.dir), Math.cos(ramp.dir), events);
    }
  } else if (taxi.onRamp > 0) {
    // Just left the top of a ramp: launch.
    const rampDir = state.ramps.find((ramp) => Math.hypot(ramp.x - taxi.x, ramp.z - taxi.z) < ramp.length + 4);
    const up = rampDir ? taxi.vx * Math.sin(rampDir.dir) + taxi.vz * Math.cos(rampDir.dir) : speedOf(taxi);
    if (taxi.onRamp > 1.2 && up > 6) {
      taxi.air = true;
      taxi.airTime = 0;
      taxi.vy = up * (1.8 / 9) * 1.7;
      events.push({ kind: "launch" });
    } else taxi.y = 0;
    taxi.onRamp = 0;
  } else taxi.y = 0;

  // Keep inside the city (the harbour wall all round).
  const edge = ROAD / 2 - 1.2;
  if (taxi.x < -edge) {
    taxi.x = -edge;
    bounce(state, taxi, 1, 0, events);
  }
  if (taxi.x > CITY + edge) {
    taxi.x = CITY + edge;
    bounce(state, taxi, -1, 0, events);
  }
  if (taxi.z < -edge) {
    taxi.z = -edge;
    bounce(state, taxi, 0, 1, events);
  }
  if (taxi.z > CITY + edge) {
    taxi.z = CITY + edge;
    bounce(state, taxi, 0, -1, events);
  }

  if (taxi.y < 3) collideWorld(state, events);
}

/** Pushes the taxi's velocity off a surface with normal (nx, nz). */
function bounce(state: CabState, taxi: Taxi, nx: number, nz: number, events: CabEvent[]) {
  const into = taxi.vx * nx + taxi.vz * nz;
  if (into >= 0) return;
  taxi.vx -= into * nx * 1.35;
  taxi.vz -= into * nz * 1.35;
  // Scrape: lose some speed along the wall too.
  taxi.vx *= 0.82;
  taxi.vz *= 0.82;
  crash(state, -into, events);
}

function crash(state: CabState, force: number, events: CabEvent[]) {
  if (force > 7 && state.time - state.taxi.lastCrash > 0.5) {
    state.taxi.lastCrash = state.time;
    events.push({ kind: "crash", force });
    state.combo = 0;
  }
}

function collideWorld(state: CabState, events: CabEvent[]) {
  const taxi = state.taxi;
  const fx = Math.sin(taxi.heading);
  const fz = Math.cos(taxi.heading);
  const ci = Math.floor(taxi.x / BLOCK);
  const cj = Math.floor(taxi.z / BLOCK);
  for (const offset of [CAR_OFFSET, -CAR_OFFSET]) {
    for (let di = -1; di <= 1; di += 1) {
      for (let dj = -1; dj <= 1; dj += 1) {
        const entry = state.solids.get(key(ci + di, cj + dj));
        if (!entry) continue;
        for (const rect of entry.rects) {
          const px = taxi.x + fx * offset;
          const pz = taxi.z + fz * offset;
          const nx = Math.max(rect.x0, Math.min(rect.x1, px));
          const nz = Math.max(rect.z0, Math.min(rect.z1, pz));
          let dx = px - nx;
          let dz = pz - nz;
          const d = Math.hypot(dx, dz);
          if (d >= CAR_CIRCLE) continue;
          let push: number;
          if (d < 1e-6) {
            // Inside: push out the nearest side.
            const left = px - rect.x0;
            const right = rect.x1 - px;
            const top = pz - rect.z0;
            const bottom = rect.z1 - pz;
            const least = Math.min(left, right, top, bottom);
            dx = least === left ? -1 : least === right ? 1 : 0;
            dz = least === top ? -1 : least === bottom ? 1 : 0;
            push = least + CAR_CIRCLE;
          } else {
            dx /= d;
            dz /= d;
            push = CAR_CIRCLE - d;
          }
          taxi.x += dx * push;
          taxi.z += dz * push;
          bounce(state, taxi, dx, dz, events);
        }
        for (const circle of entry.circles) {
          const px = taxi.x + fx * offset;
          const pz = taxi.z + fz * offset;
          const dx = px - circle.x;
          const dz = pz - circle.z;
          const d = Math.hypot(dx, dz);
          const reach = circle.r + CAR_CIRCLE;
          if (d >= reach || d < 1e-6) continue;
          taxi.x += (dx / d) * (reach - d);
          taxi.z += (dz / d) * (reach - d);
          bounce(state, taxi, dx / d, dz / d, events);
        }
      }
    }
  }
}

function driveTraffic(state: CabState, random: () => number, events: CabEvent[]) {
  const taxi = state.taxi;
  const taxiSpeed = speedOf(taxi);
  for (const car of state.traffic) {
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    if (car.stun > 0) {
      car.stun -= STEP;
      car.speed *= 0.9;
    } else {
      // Slow down for whatever is in front.
      let blocked = false;
      const ahead = (x: number, z: number, reach: number) => {
        const dx = x - car.x;
        const dz = z - car.z;
        const along = dx * fx + dz * fz;
        const across = Math.abs(dx * -fz + dz * fx);
        return along > 0 && along < reach && across < 2.6;
      };
      if (taxi.y < 2 && ahead(taxi.x, taxi.z, 8 + trafficRadius(car.kind))) blocked = true;
      for (const other of state.traffic) if (other !== car && ahead(other.x, other.z, 6 + trafficRadius(car.kind) + trafficRadius(other.kind))) blocked = true;
      const want = blocked ? 0 : car.cruise;
      car.speed += Math.sign(want - car.speed) * Math.min(Math.abs(want - car.speed), (blocked ? 22 : 6) * STEP);
    }
    // Head for the right-hand lane at the next corner.
    const dx = car.to[0] - car.from[0];
    const dz = car.to[1] - car.from[1];
    const lane = ROAD / 4;
    const tx = car.to[0] * BLOCK - dz * lane;
    const tz = car.to[1] * BLOCK + dx * lane;
    if (Math.hypot(tx - car.x, tz - car.z) < 4.5) {
      const options: Array<[number, number]> = [];
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next: [number, number] = [car.to[0] + ox, car.to[1] + oz];
        if (next[0] < 0 || next[1] < 0 || next[0] > GRID || next[1] > GRID) continue;
        if (next[0] === car.from[0] && next[1] === car.from[1]) continue;
        options.push(next);
      }
      car.from = car.to;
      car.to = options.length ? pick(options, random) : car.from;
    }
    const want = Math.atan2(tx - car.x, tz - car.z);
    let turn = want - car.heading;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    car.heading += Math.max(-2.4 * STEP, Math.min(2.4 * STEP, turn)) * (car.speed > 0.5 ? 1 : 0);
    car.x += Math.sin(car.heading) * car.speed * STEP;
    car.z += Math.cos(car.heading) * car.speed * STEP;

    // The taxi bumping into it.
    if (taxi.y > 2) continue;
    const r = trafficRadius(car.kind) + 1.5;
    const ox = taxi.x - car.x;
    const oz = taxi.z - car.z;
    const d = Math.hypot(ox, oz);
    if (d < r && d > 1e-6) {
      const nx = ox / d;
      const nz = oz / d;
      taxi.x += nx * (r - d) * 0.8;
      taxi.z += nz * (r - d) * 0.8;
      car.x -= nx * (r - d) * 0.2;
      car.z -= nz * (r - d) * 0.2;
      const into = (taxi.vx - fx * car.speed) * nx + (taxi.vz - fz * car.speed) * nz;
      if (into < 0) {
        taxi.vx -= into * nx * 1.3;
        taxi.vz -= into * nz * 1.3;
        crash(state, -into, events);
      }
      car.stun = 1.2;
      car.lastBump = state.time;
    } else if (taxiSpeed > 15 && d < r + 2.4 && state.time - car.lastMiss > 2.5 && state.time - car.lastBump > 1.5) {
      // A near miss: flashing past close without touching.
      const closing = Math.hypot(taxi.vx - fx * car.speed, taxi.vz - fz * car.speed);
      if (closing > 12) {
        car.lastMiss = state.time;
        tip(state, "miss", events);
      }
    }
  }
}

function serve(state: CabState, random: () => number, events: CabEvent[]) {
  const taxi = state.taxi;
  const slow = speedOf(taxi) < 3.2 && !taxi.air;
  if (!state.ride) {
    if (!slow) return;
    const passenger = state.passengers.find((p) => Math.hypot(p.x - taxi.x, p.z - taxi.z) < 6);
    if (!passenger) return;
    state.passengers = state.passengers.filter((p) => p !== passenger);
    const distance = route(passenger, state.landmarks[passenger.dest].spot).length;
    const limit = Math.round(distance / 12.5 + 7);
    state.ride = { passenger, left: limit, limit, fare: Math.round(3 + distance * 0.045), distance, tips: 0 };
    events.push({ kind: "pickup", passenger, limit });
    state.guideTimer = 0;
    return;
  }
  const ride = state.ride;
  ride.left -= STEP;
  if (ride.left <= 0) {
    events.push({ kind: "timeout" });
    state.ride = null;
    state.combo = 0;
    state.guide = null;
    return;
  }
  const spot = state.landmarks[ride.passenger.dest].spot;
  if (slow && Math.hypot(spot.x - taxi.x, spot.z - taxi.z) < 8) {
    const share = ride.left / ride.limit;
    const rating = share > 0.5 ? "speedy" : share > 0.2 ? "normal" : "slow";
    const bonus = rating === "speedy" ? 6 : rating === "normal" ? 3 : 1;
    state.clock += bonus;
    state.money += ride.fare;
    state.fares += ride.fare;
    state.delivered += 1;
    events.push({ kind: "drop", fare: ride.fare, bonus, rating });
    state.ride = null;
    state.guide = null;
    void random;
  }
}

/** Runs one sixtieth of a second. */
export function step(state: CabState, input: DriveInput, random: () => number = Math.random): CabEvent[] {
  const events: CabEvent[] = [];
  if (state.over) return events;
  state.time += STEP;
  const before = Math.ceil(state.clock);
  state.clock -= STEP;
  if (state.clock <= 10 && Math.ceil(state.clock) < before && state.clock > 0) events.push({ kind: "hurry" });
  driveTaxi(state, input, events);
  driveTraffic(state, random, events);
  serve(state, random, events);
  if (state.passengers.length < WAITING) {
    state.spawnIn -= STEP;
    if (state.spawnIn <= 0) {
      spawnPassenger(state, random);
      state.spawnIn = 1.5;
    }
  }
  if (state.ride) {
    state.guideTimer -= 1;
    if (state.guideTimer <= 0) {
      const result = route(state.taxi, state.landmarks[state.ride.passenger.dest].spot);
      state.guide = result.next;
      state.routeLength = result.length;
      state.guideTimer = 8;
    }
  }
  if (state.clock <= 0) {
    state.clock = 0;
    state.over = true;
    events.push({ kind: "over" });
  }
  return events;
}

/** Puts a stuck taxi back on the nearest street, facing along it. */
export function rescue(state: CabState): void {
  const taxi = state.taxi;
  const i = Math.max(0, Math.min(GRID, Math.round(taxi.x / BLOCK)));
  const j = Math.max(0, Math.min(GRID, Math.round(taxi.z / BLOCK)));
  const dx = Math.abs(taxi.x - i * BLOCK);
  const dz = Math.abs(taxi.z - j * BLOCK);
  const along = (v: number) => Math.max(ROAD, Math.min(CITY - ROAD, v));
  if (dx <= dz) {
    const south = Math.cos(taxi.heading) >= 0;
    taxi.heading = south ? 0 : Math.PI;
    taxi.x = i * BLOCK + (south ? -ROAD / 4 : ROAD / 4);
    taxi.z = along(taxi.z);
  } else {
    const east = Math.sin(taxi.heading) >= 0;
    taxi.heading = east ? Math.PI / 2 : -Math.PI / 2;
    taxi.z = j * BLOCK + (east ? ROAD / 4 : -ROAD / 4);
    taxi.x = along(taxi.x);
  }
  taxi.vx = 0;
  taxi.vz = 0;
  taxi.vy = 0;
  taxi.y = 0;
  taxi.air = false;
  taxi.onRamp = 0;
  state.traffic = state.traffic.filter((car) => Math.hypot(car.x - taxi.x, car.z - taxi.z) > 6);
}

/** The licence grade for a day's takings. */
export function gradeFor(money: number): string {
  return money >= 400 ? "S" : money >= 250 ? "A" : money >= 150 ? "B" : money >= 80 ? "C" : money >= 30 ? "D" : "E";
}

export const TIER_COLOURS = ["#3dff6a", "#ffe23f", "#ff9a2a", "#ff3a3a"];
