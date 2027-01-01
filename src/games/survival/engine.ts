/**
 * The rules of Survival Race, worked out step by step without any drawing,
 * so they can be tested.
 *
 * The arena is a big disc of hexagon tiles floating over nothing. Every car
 * drives forward by itself; you only steer and jump. A tile starts to shake
 * the moment a car drives over it and drops away half a second later, so
 * every car leaves a trail of holes behind it. Fall through a hole or off
 * the edge and you are out. Ram the others to knock them off. The last car
 * still on the arena wins the crown.
 *
 * To make sure a round always ends, the arena starts crumbling in from the
 * edge after 45 seconds.
 */

import { CARS, type CarDef } from "./cars";
import { hexDisc, hexDistance, hexKey, hexToWorld, worldToHex, type Hex } from "./hex";

export const RINGS = 36;
export const CAR_RADIUS = 1.1;
/** Seconds a tile shakes after being driven on, before it drops. */
export const SHAKE_TIME = 0.8;
/** Seconds a dropping tile is still visible (for the animation). */
export const DROP_TIME = 1.4;
export const GRAVITY = 36;
export const JUMP_SPEED = 12.5;
/** Press jump again in the air to open the wings and glide for up to this long. */
export const GLIDE_TIME = 1.6;
/** The slowest a gliding car sinks, in units a second. */
const GLIDE_SINK = 2.2;
const ACCELERATION = 22;
const KNOCK_DECAY = 3.4;
const BOUNCE = 0.95;
/** The most a single crash can throw a car, in units a second. */
const MAX_KNOCK = 24;
/** Extra shove on every ram, so hits feel strong. */
const RAM_PUNCH = 3;
/** A car that falls within this many seconds of being rammed counts as a knockout for the rammer. */
const KO_WINDOW = 4;
/** Below this height a car can no longer land: it has dropped into the hole. */
const NO_LANDING = -0.7;
/** A car this far down is out. */
const OUT_DEPTH = -30;
export const SHRINK_AFTER = 45;
/** How fast the safe zone closes in once the arena starts shrinking, in units a second. */
const SHRINK_SPEED = 1.4;
/** Seconds a dropped tile stays away before rising back, and how long it takes to rise. */
export const REGROW_TIME = 4;
export const RISE_TIME = 0.7;
/** How many coins lie on the arena at once, and how close a car must get to collect one. */
const COIN_COUNT = 14;
const COIN_REACH = 1.9;
/** Power-ups on the floor, and how long each lasts once picked up. */
const PICKUP_COUNT = 7;
const PICKUP_REACH = 2;
export const BOOST_TIME = 3.5;
export const SHIELD_TIME = 5;
export const MAGNET_TIME = 6;
/** How much faster a boosted car goes. */
const BOOST_FACTOR = 1.45;
const MAGNET_RANGE = 10;
/** Jump ramps: how many, and their size (a wedge rising from the floor). */
const RAMP_COUNT = 7;
export const RAMP_LENGTH = 7;
export const RAMP_WIDTH = 4.4;
export const RAMP_HEIGHT = 2.2;
/** A car leaving the top of a ramp gets this much extra lift on top of its climb. */
const RAMP_KICK = 1.3;
const RAMP_LIFT = 5.5;
export const STEP = 1 / 60;

export type TileState = "solid" | "shaking" | "dropping" | "gone" | "rising";

export interface Tile extends Hex {
  x: number;
  z: number;
  state: TileState;
  /** Seconds since the tile changed to its current state. */
  timer: number;
  /** Which colour of the arena pattern it is (the drawing picks the actual colour). */
  shade: number;
  /** Its place in the list, so the drawing can find it quickly. */
  index: number;
  /** The car that drove over it (its trail takes that car's colour), or null. */
  owner: number | null;
  /** Outside the shrinking arena: once it drops it never comes back. */
  dead: boolean;
}

export interface Coin {
  x: number;
  z: number;
  /** Spins it at its own angle when drawn. */
  spin: number;
  taken: boolean;
}

export type PickupKind = "speed" | "shield" | "magnet";

export interface Pickup {
  x: number;
  z: number;
  kind: PickupKind;
  spin: number;
  taken: boolean;
}

/**
 * A jump ramp: a wedge sitting on the floor. `angle` points up the slope.
 * It stands on the tile under its middle and drops when that tile does.
 */
export interface Ramp {
  x: number;
  z: number;
  angle: number;
  state: "standing" | "dropping" | "gone";
  timer: number;
}

export interface Car {
  id: number;
  def: CarDef;
  /** Paint to draw it in (computer cars get their own colours). */
  paint: string;
  name: string;
  isPlayer: boolean;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  /** Sideways velocity from being rammed, which fades away. */
  knockX: number;
  knockZ: number;
  vy: number;
  grounded: boolean;
  alive: boolean;
  /** True from the moment it drops into a hole until it is out. */
  falling: boolean;
  /** Was jump held last step (so holding it down doesn't jump again). */
  jumpHeld: boolean;
  /** Seconds of gliding left in this jump; 0 when the wings are closed. */
  glide: number;
  /** True once the wings have been used in the current jump. */
  flown: boolean;
  coins: number;
  /** Seconds left of each power-up. */
  boost: number;
  shield: number;
  magnet: number;
  /** Where the car was at the start of the step (to undo a move into a ramp's side). */
  lastX: number;
  lastZ: number;
  lastHitBy: number | null;
  lastHitAt: number;
  knockouts: number;
  /** Finishing place, set when the car is out (or wins). 1 is the winner. */
  place: number | null;
}

export interface World {
  tiles: Tile[];
  byKey: Map<string, Tile>;
  cars: Car[];
  time: number;
  /** How far from the middle tiles are still safe (the arena closes in late in a round). */
  safeRadius: number;
  winner: number | null;
  coins: Coin[];
  pickups: Pickup[];
  ramps: Ramp[];
  /** For tests: never declare a winner, so a round keeps going with one car. */
  keepGoing?: boolean;
  /** For tests: don't scatter new coins and power-ups. */
  noSpawns?: boolean;
  /** Things that just happened, for sounds and effects. Cleared every step. */
  events: WorldEvent[];
}

export type WorldEvent =
  | { kind: "ram"; a: number; b: number; strength: number; x: number; z: number }
  | { kind: "jump"; car: number }
  | { kind: "land"; car: number; impact: number }
  | { kind: "ramp"; car: number }
  | { kind: "pickup"; car: number; what: PickupKind; x: number; z: number }
  | { kind: "fall"; car: number; by: number | null }
  | { kind: "out"; car: number; place: number }
  | { kind: "tileDrop"; x: number; z: number; shade: number; owner: number | null }
  | { kind: "glide"; car: number }
  | { kind: "coin"; car: number; x: number; z: number }
  | { kind: "shrink" };

export interface DriveInput {
  /** -1 full left, 1 full right. */
  steer: number;
  jump: boolean;
}

export interface RivalSetup {
  name: string;
  paint: string;
  def: CarDef;
}

// ---------- Setting up ----------

export function newWorld(player: CarDef, rivals: RivalSetup[], random: () => number = Math.random, playerName = "You"): World {
  const pattern = Math.floor(random() * 3);
  const tiles: Tile[] = hexDisc(RINGS).map(({ q, r }, index) => {
    const { x, z } = hexToWorld(q, r);
    const ring = hexDistance({ q, r }, { q: 0, r: 0 });
    // A few different colour patterns, so the arena looks different each round.
    const shade = pattern === 0 ? ring % 3 : pattern === 1 ? (((q - r) % 3) + 3) % 3 : Math.floor(random() * 3);
    return { q, r, x, z, state: "solid", timer: 0, shade, index, owner: null, dead: false };
  });
  const byKey = new Map(tiles.map((tile) => [hexKey(tile.q, tile.r), tile]));

  const count = rivals.length + 1;
  const start = random() * Math.PI * 2;
  // Start on a ring part-way out, so there is plenty of floor all round.
  const radius = hexToWorld(Math.round(RINGS * 0.5), 0).x;
  const cars: Car[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = start + (i / count) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    // Set off around the arena rather than straight at each other, each at a slightly different angle.
    const heading = angle + Math.PI / 2 + (random() - 0.5) * 0.9;
    const rival = i === 0 ? null : rivals[i - 1];
    cars.push({
      id: i,
      def: rival ? rival.def : player,
      paint: rival ? rival.paint : player.paint,
      name: rival ? rival.name : playerName,
      isPlayer: i === 0,
      x,
      y: 0,
      z,
      heading,
      // Start rolling, so nobody sits on their first tile long enough for it to drop.
      speed: (rival ? rival.def : player).speed * 0.6,
      knockX: 0,
      knockZ: 0,
      vy: 0,
      grounded: true,
      alive: true,
      falling: false,
      jumpHeld: false,
      glide: 0,
      flown: false,
      coins: 0,
      boost: 0,
      shield: 0,
      magnet: 0,
      lastX: x,
      lastZ: z,
      lastHitBy: null,
      lastHitAt: -99,
      knockouts: 0,
      place: null,
    });
  }
  const world: World = { tiles, byKey, cars, time: 0, safeRadius: Infinity, winner: null, coins: [], pickups: [], ramps: [], events: [] };
  for (let i = 0; i < RAMP_COUNT; i += 1) placeRamp(world, random);
  for (let i = 0; i < COIN_COUNT; i += 1) placeCoin(world, random);
  for (let i = 0; i < PICKUP_COUNT; i += 1) placePickup(world, random);
  return world;
}

/** A random solid tile at least `clear` away from every car (and from the ramps), or null. */
function openTile(world: World, random: () => number, clear: number, maxRing = RINGS - 2): Tile | null {
  const limit = hexToWorld(maxRing, 0).x;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const tile = world.tiles[Math.floor(random() * world.tiles.length)];
    if (tile.state !== "solid" || Math.hypot(tile.x, tile.z) > limit) continue;
    if (world.cars.some((car) => Math.hypot(car.x - tile.x, car.z - tile.z) < clear)) continue;
    if (world.ramps.some((ramp) => Math.hypot(ramp.x - tile.x, ramp.z - tile.z) < RAMP_LENGTH)) continue;
    return tile;
  }
  return null;
}

function placeRamp(world: World, random: () => number): void {
  // Spread out, and not right in front of the starting cars.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const tile = openTile(world, random, 9, RINGS - 5);
    if (!tile) return;
    if (world.ramps.some((ramp) => Math.hypot(ramp.x - tile.x, ramp.z - tile.z) < 16)) continue;
    world.ramps.push({ x: tile.x, z: tile.z, angle: random() * Math.PI * 2, state: "standing", timer: 0 });
    return;
  }
}

function placePickup(world: World, random: () => number): void {
  const tile = openTile(world, random, 8);
  if (!tile) return;
  const kinds: PickupKind[] = ["speed", "speed", "shield", "magnet"];
  world.pickups.push({ x: tile.x, z: tile.z, kind: kinds[Math.floor(random() * kinds.length)], spin: random() * Math.PI * 2, taken: false });
}

/** Puts a coin on a random solid tile away from the cars. */
function placeCoin(world: World, random: () => number): void {
  const tile = openTile(world, random, 6);
  if (tile) world.coins.push({ x: tile.x, z: tile.z, spin: random() * Math.PI * 2, taken: false });
}

/** Picks rivals with random cars and colours. */
export function randomRivals(count: number, random: () => number = Math.random): RivalSetup[] {
  const names = ["Blaze", "Nova", "Turbo", "Rook", "Pixel", "Maverick", "Ziggy", "Dash", "Bolt", "Juno", "Ace", "Rex"];
  const paints = ["#ff7a1a", "#2fd4ff", "#a45bff", "#2ecc71", "#ff4fa3", "#f5d90a", "#ffffff", "#ff3b3b", "#1e90ff", "#8bc34a"];
  const shuffledNames = shuffle(names, random);
  const shuffledPaints = shuffle(paints, random);
  return Array.from({ length: count }, (_, i) => ({
    name: shuffledNames[i % names.length],
    paint: shuffledPaints[i % paints.length],
    def: CARS[Math.floor(random() * CARS.length)],
  }));
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ---------- Looking things up ----------

export function tileAt(world: World, x: number, z: number): Tile | undefined {
  const { q, r } = worldToHex(x, z);
  return world.byKey.get(hexKey(q, r));
}

/** Where a point lies on a ramp: how far up the slope (0 to RAMP_LENGTH) and how far to the side. */
export function rampLocal(ramp: Ramp, x: number, z: number): { along: number; across: number } {
  const dx = x - ramp.x;
  const dz = z - ramp.z;
  const c = Math.cos(ramp.angle);
  const s = Math.sin(ramp.angle);
  return { along: dx * c + dz * s + RAMP_LENGTH / 2, across: -dx * s + dz * c };
}

/** The height of the ramp surface under a point, or null if the point is not over a standing ramp. */
export function rampHeight(world: World, x: number, z: number): number | null {
  let best: number | null = null;
  for (const ramp of world.ramps) {
    if (ramp.state !== "standing") continue;
    const { along, across } = rampLocal(ramp, x, z);
    if (along < 0 || along > RAMP_LENGTH || Math.abs(across) > RAMP_WIDTH / 2) continue;
    const height = (along / RAMP_LENGTH) * RAMP_HEIGHT;
    if (best === null || height > best) best = height;
  }
  return best;
}

/** The height a car would rest at here (a ramp or the floor), or null if there is nothing to stand on. */
export function surfaceAt(world: World, x: number, z: number): number | null {
  const ramp = rampHeight(world, x, z);
  if (ramp !== null) return ramp;
  return standable(world, x, z) ? 0 : null;
}

/** True if a car can stand at this spot right now. */
export function standable(world: World, x: number, z: number): boolean {
  const tile = tileAt(world, x, z);
  return tile !== undefined && (tile.state === "solid" || tile.state === "shaking");
}

/** True if the spot will still be standable `after` seconds from now (as far as anyone can tell). */
export function safeIn(world: World, x: number, z: number, after: number): boolean {
  const tile = tileAt(world, x, z);
  if (!tile) return false;
  if (tile.state === "solid") return !tile.dead;
  if (tile.state === "shaking") return SHAKE_TIME - tile.timer > after;
  if (tile.dead) return false;
  // A hole that will have grown back by then.
  if (tile.state === "gone") return after > REGROW_TIME - tile.timer + RISE_TIME + 0.15;
  if (tile.state === "rising") return after > RISE_TIME - tile.timer + 0.1;
  return false;
}

export function aliveCars(world: World): Car[] {
  return world.cars.filter((car) => car.alive);
}

// ---------- Moving on by one step ----------

export function stepWorld(world: World, inputs: Map<number, DriveInput>, dt = STEP): void {
  world.events = [];
  if (world.winner !== null) return;
  world.time += dt;

  for (const car of world.cars) if (car.alive) driveCar(world, car, inputs.get(car.id) ?? { steer: 0, jump: false }, dt);
  collide(world);
  for (const car of world.cars) if (car.alive) supportCar(world, car, dt);
  updateTiles(world, dt);
  updateRamps(world, dt);
  collectCoins(world, dt);
  collectPickups(world);
  shrink(world, dt);
  checkWinner(world);
}

function updateRamps(world: World, dt: number): void {
  for (const ramp of world.ramps) {
    if (ramp.state === "standing") {
      const tile = tileAt(world, ramp.x, ramp.z);
      if (!tile || tile.state === "dropping" || tile.state === "gone") {
        ramp.state = "dropping";
        ramp.timer = 0;
      }
    } else if (ramp.state === "dropping") {
      ramp.timer += dt;
      if (ramp.timer >= DROP_TIME) {
        ramp.state = "gone";
        ramp.timer = 0;
      }
    } else {
      // Comes back with its tile.
      ramp.timer += dt;
      const tile = tileAt(world, ramp.x, ramp.z);
      if (tile && tile.state === "solid" && !tile.dead && ramp.timer > REGROW_TIME) ramp.state = "standing";
    }
  }
}

function collectPickups(world: World): void {
  for (const pickup of world.pickups) {
    if (pickup.taken) continue;
    const tile = tileAt(world, pickup.x, pickup.z);
    if (!tile || tile.state === "dropping" || tile.state === "gone") {
      pickup.taken = true;
      continue;
    }
    for (const car of world.cars) {
      if (!car.alive || car.falling || car.y > 3) continue;
      if (Math.hypot(car.x - pickup.x, car.z - pickup.z) < PICKUP_REACH) {
        pickup.taken = true;
        if (pickup.kind === "speed") {
          car.boost = BOOST_TIME;
          car.speed = Math.max(car.speed, car.def.speed * BOOST_FACTOR);
        } else if (pickup.kind === "shield") {
          car.shield = SHIELD_TIME;
        } else {
          car.magnet = MAGNET_TIME;
        }
        world.events.push({ kind: "pickup", car: car.id, what: pickup.kind, x: pickup.x, z: pickup.z });
        break;
      }
    }
  }
  world.pickups = world.pickups.filter((pickup) => !pickup.taken);
  if (!world.noSpawns && world.pickups.length < PICKUP_COUNT && Math.floor(world.time * 60) % 150 === 75) placePickup(world, Math.random);
}

function collectCoins(world: World, dt: number): void {
  // A magnet pulls nearby coins towards its car.
  for (const car of world.cars) {
    if (car.magnet <= 0 || !car.alive || car.falling) continue;
    for (const coin of world.coins) {
      const dx = car.x - coin.x;
      const dz = car.z - coin.z;
      const distance = Math.hypot(dx, dz);
      if (distance < MAGNET_RANGE && distance > 0.01) {
        const pull = Math.min(distance, 28 * dt);
        coin.x += (dx / distance) * pull;
        coin.z += (dz / distance) * pull;
      }
    }
  }
  for (const coin of world.coins) {
    if (coin.taken) continue;
    const tile = tileAt(world, coin.x, coin.z);
    // A coin on a tile that has dropped goes with it (unless a magnet is carrying it).
    const carried = world.cars.some((car) => car.magnet > 0 && Math.hypot(car.x - coin.x, car.z - coin.z) < MAGNET_RANGE);
    if (!carried && (!tile || tile.state === "dropping" || tile.state === "gone")) {
      coin.taken = true;
      continue;
    }
    for (const car of world.cars) {
      if (!car.alive || car.falling || car.y > 3) continue;
      if (Math.hypot(car.x - coin.x, car.z - coin.z) < COIN_REACH) {
        coin.taken = true;
        car.coins += 1;
        world.events.push({ kind: "coin", car: car.id, x: coin.x, z: coin.z });
        break;
      }
    }
  }
  world.coins = world.coins.filter((coin) => !coin.taken);
  // Top up now and then, so there is always something to go for.
  if (!world.noSpawns && world.coins.length < COIN_COUNT && Math.floor(world.time * 60) % 90 === 0) placeCoin(world, Math.random);
}

/** The top speed a car can reach right now (faster with a speed boost). */
export function topSpeed(car: Car): number {
  return car.def.speed * (car.boost > 0 ? BOOST_FACTOR : 1);
}

function driveCar(world: World, car: Car, input: DriveInput, dt: number): void {
  car.boost = Math.max(0, car.boost - dt);
  car.shield = Math.max(0, car.shield - dt);
  car.magnet = Math.max(0, car.magnet - dt);
  car.lastX = car.x;
  car.lastZ = car.z;
  if (!car.falling) {
    const steer = Math.max(-1, Math.min(1, input.steer));
    // Steering works in the air too, but much less: a car in flight keeps its momentum.
    car.heading += steer * car.def.turn * dt * (car.grounded ? 1 : 0.3);
    const top = topSpeed(car);
    // Speed up to the top speed on the ground; ease back down after a boost ends.
    if (car.speed < top) car.speed = car.grounded ? Math.min(top, car.speed + ACCELERATION * dt) : car.speed;
    else car.speed = Math.max(top, car.speed - ACCELERATION * 0.5 * dt);
    const pressed = input.jump && !car.jumpHeld;
    // Jump whenever the car is on the ground; no waiting.
    if (pressed && car.grounded) {
      car.vy = JUMP_SPEED;
      car.grounded = false;
      car.flown = false;
      world.events.push({ kind: "jump", car: car.id });
    } else if (pressed && !car.grounded && !car.flown) {
      // Second press in the air: out come the wings.
      car.flown = true;
      car.glide = GLIDE_TIME;
      car.vy = Math.max(car.vy, 1.5);
      world.events.push({ kind: "glide", car: car.id });
    }
  }
  car.jumpHeld = input.jump;
  const fade = Math.exp(-KNOCK_DECAY * dt);
  car.knockX *= fade;
  car.knockZ *= fade;
  // Falling cars keep drifting but slow down, so they drop into the hole rather than fly over it.
  const drive = car.falling ? car.speed * 0.35 : car.speed;
  car.x += (Math.cos(car.heading) * drive + car.knockX) * dt;
  car.z += (Math.sin(car.heading) * drive + car.knockZ) * dt;
}

function supportCar(world: World, car: Car, dt: number): void {
  if (car.grounded) {
    const surface = surfaceAt(world, car.x, car.z);
    if (surface !== null && surface > car.y + 0.6) {
      // Drove into the tall side of a ramp: bounce back off it.
      car.x = car.lastX;
      car.z = car.lastZ;
      car.speed *= 0.4;
      car.knockX -= Math.cos(car.heading) * 6;
      car.knockZ -= Math.sin(car.heading) * 6;
      return;
    }
    if (surface !== null && surface >= car.y - 0.35) {
      // Follow the floor or the ramp; climbing a ramp builds up upward speed.
      car.vy = (surface - car.y) / dt;
      car.y = surface;
      if (surface < 0.05) touchTile(world, car, car.x, car.z);
      return;
    }
    // Ran out of support: off the top of a ramp (launched), or over a hole or the edge.
    car.grounded = false;
    if (car.vy > 0.5) {
      car.vy = car.vy * RAMP_KICK + RAMP_LIFT;
      world.events.push({ kind: "ramp", car: car.id });
    } else {
      car.vy = Math.min(car.vy, 0);
    }
  }
  if (car.glide > 0 && !car.falling) {
    car.glide = Math.max(0, car.glide - dt);
    car.vy = Math.max(-GLIDE_SINK, car.vy - GRAVITY * 0.2 * dt);
  } else {
    car.vy -= GRAVITY * dt;
  }
  car.y += car.vy * dt;
  if (!car.falling && car.vy <= 0) {
    const surface = surfaceAt(world, car.x, car.z);
    if (surface !== null && car.y <= surface && car.y > surface + NO_LANDING) {
      const impact = -car.vy;
      car.y = surface;
      car.vy = 0;
      car.grounded = true;
      car.glide = 0;
      if (surface < 0.05) touchTile(world, car, car.x, car.z);
      world.events.push({ kind: "land", car: car.id, impact });
      return;
    }
    if (car.y <= NO_LANDING || (car.y <= 0 && surface === null)) startFalling(world, car);
  }
  if (car.y < OUT_DEPTH) knockOut(world, car);
}

function startFalling(world: World, car: Car): void {
  if (car.falling) return;
  car.falling = true;
  car.glide = 0;
  const by = car.lastHitBy !== null && world.time - car.lastHitAt <= KO_WINDOW ? car.lastHitBy : null;
  if (by !== null) {
    const rammer = world.cars[by];
    if (rammer) rammer.knockouts += 1;
  }
  world.events.push({ kind: "fall", car: car.id, by });
  // The place is decided the moment a car drops, so two cars can't both claim second.
  const stillIn = world.cars.filter((other) => other.alive && !other.falling).length;
  car.place = stillIn + 1;
}

function knockOut(world: World, car: Car): void {
  car.alive = false;
  world.events.push({ kind: "out", car: car.id, place: car.place ?? 0 });
}

/** Sets off the tiles under the car: the one in the middle and the ones under each side, so the trail is as wide as the car. */
function touchTile(world: World, car: Car, x: number, z: number): void {
  const sideX = -Math.sin(car.heading) * 0.5;
  const sideZ = Math.cos(car.heading) * 0.5;
  for (const k of [0, 1, -1]) {
    const tile = tileAt(world, x + sideX * k, z + sideZ * k);
    if (tile && tile.state === "solid") {
      tile.state = "shaking";
      tile.timer = 0;
      tile.owner = car.id;
    }
  }
}

function updateTiles(world: World, dt: number): void {
  for (const tile of world.tiles) {
    if (tile.state === "solid" || (tile.state === "gone" && tile.dead)) continue;
    tile.timer += dt;
    if (tile.state === "shaking" && tile.timer >= SHAKE_TIME) {
      tile.state = "dropping";
      tile.timer = 0;
      world.events.push({ kind: "tileDrop", x: tile.x, z: tile.z, shade: tile.shade, owner: tile.owner });
    } else if (tile.state === "dropping" && tile.timer >= DROP_TIME) {
      tile.state = "gone";
      tile.timer = 0;
    } else if (tile.state === "gone" && !tile.dead && tile.timer >= REGROW_TIME) {
      // Holes fill back in: the tile rises up from below.
      tile.state = "rising";
      tile.timer = 0;
      tile.owner = null;
    } else if (tile.state === "rising" && tile.timer >= RISE_TIME) {
      tile.state = "solid";
      tile.timer = 0;
    }
  }
}

function shrink(world: World, dt: number): void {
  if (world.time < SHRINK_AFTER) return;
  if (world.safeRadius === Infinity) {
    world.events.push({ kind: "shrink" });
    world.safeRadius = arenaRadius();
  }
  world.safeRadius = Math.max(0, world.safeRadius - SHRINK_SPEED * dt);
  // Everything outside the safe zone crumbles and stays gone.
  const limit = world.safeRadius * world.safeRadius;
  for (const tile of world.tiles) {
    if (tile.dead || tile.x * tile.x + tile.z * tile.z <= limit) continue;
    tile.dead = true;
    if (tile.state === "solid") {
      tile.state = "shaking";
      tile.timer = 0;
    } else if (tile.state === "rising") {
      tile.state = "gone";
      tile.timer = 0;
    }
  }
}

function checkWinner(world: World): void {
  if (world.keepGoing) return;
  const standing = world.cars.filter((car) => car.alive && !car.falling);
  if (standing.length === 1 && world.cars.length > 1) {
    standing[0].place = 1;
    world.winner = standing[0].id;
  } else if (standing.length === 0) {
    // Everyone dropped at once: the car that fell last (the best place) wins.
    const best = world.cars.reduce((a, b) => ((a.place ?? 99) <= (b.place ?? 99) ? a : b));
    best.place = 1;
    world.winner = best.id;
  }
}

function collide(world: World): void {
  const cars = world.cars.filter((car) => car.alive && !car.falling);
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      if (Math.abs(a.y - b.y) > 1.3) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const distance = Math.hypot(dx, dz);
      const touching = CAR_RADIUS * 2;
      if (distance >= touching || distance === 0) continue;
      const nx = dx / distance;
      const nz = dz / distance;
      // A shielded car is hard to move and hits hard.
      const ma = a.def.mass * (a.shield > 0 ? 4 : 1);
      const mb = b.def.mass * (b.shield > 0 ? 4 : 1);
      // Push them apart so they no longer overlap, the lighter one moving more.
      const overlap = touching - distance;
      a.x -= nx * overlap * (mb / (ma + mb));
      a.z -= nz * overlap * (mb / (ma + mb));
      b.x += nx * overlap * (ma / (ma + mb));
      b.z += nz * overlap * (ma / (ma + mb));
      // How fast they were closing on each other along the line between them.
      const vax = Math.cos(a.heading) * a.speed + a.knockX;
      const vaz = Math.sin(a.heading) * a.speed + a.knockZ;
      const vbx = Math.cos(b.heading) * b.speed + b.knockX;
      const vbz = Math.sin(b.heading) * b.speed + b.knockZ;
      const closing = (vax - vbx) * nx + (vaz - vbz) * nz;
      if (closing <= 0) continue;
      // Both cars rebound off each other: a springy, nearly elastic bounce.
      const impulse = ((1 + BOUNCE) * closing) / (1 / ma + 1 / mb) + RAM_PUNCH * Math.min(ma, mb);
      // A shielded car can throw others further than the usual limit.
      const throwA = Math.min(MAX_KNOCK * (b.shield > 0 ? 1.6 : 1), impulse / ma);
      const throwB = Math.min(MAX_KNOCK * (a.shield > 0 ? 1.6 : 1), impulse / mb);
      a.knockX -= throwA * nx;
      a.knockZ -= throwA * nz;
      b.knockX += throwB * nx;
      b.knockZ += throwB * nz;
      // A hit off-centre twists the car round a little.
      const twistA = Math.cos(a.heading) * nz - Math.sin(a.heading) * nx;
      const twistB = Math.cos(b.heading) * nz - Math.sin(b.heading) * nx;
      a.heading -= twistA * Math.min(0.5, throwA * 0.02);
      b.heading += twistB * Math.min(0.5, throwB * 0.02);
      // And the jolt bounces them off the ground for a moment.
      for (const [car, thrown] of [[a, throwA], [b, throwB]] as const) {
        if (car.grounded && car.y < 0.05 && thrown > 6) {
          car.vy = Math.min(5, 1.5 + thrown * 0.14);
          car.grounded = false;
          car.flown = true;
        }
      }
      // Both lose some speed, and each remembers who hit it, so a fall soon after counts as the other's knockout.
      // Both lose most of their forward speed, so the rebound shows before they drive on.
      if (a.shield <= 0) a.speed *= 0.35;
      if (b.shield <= 0) b.speed *= 0.35;
      a.lastHitBy = b.id;
      a.lastHitAt = world.time;
      b.lastHitBy = a.id;
      b.lastHitAt = world.time;
      world.events.push({ kind: "ram", a: a.id, b: b.id, strength: closing, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    }
  }
}

// ---------- The computer drivers ----------

export interface Brain {
  /** 0.25 (clumsy) to 1 (sharp), picked at random for each computer car. */
  skill: number;
  /** How keen it is to ram others rather than just survive. */
  aggression: number;
  target: number | null;
  retarget: number;
  think: number;
  steer: number;
  /** Seconds it is "not looking" (a low-skill mistake). */
  blind: number;
  /** Whether it has already decided about gliding in the current jump. */
  glideDecided: boolean;
}

export function newBrain(random: () => number = Math.random): Brain {
  const skill = 0.25 + random() * 0.75;
  return { skill, aggression: 0.2 + random() * 0.8, target: null, retarget: 0, think: 0, steer: 0, blind: 0, glideDecided: false };
}

const STEERS = [-1, -0.5, 0, 0.5, 1];

interface Pose {
  x: number;
  z: number;
  heading: number;
}

/** Where a car starting at `from` would be after `time` seconds of holding `steer`, driving an exact arc. */
function arc(from: Pose, speed: number, turnRate: number, steer: number, time: number): Pose {
  const turn = steer * turnRate;
  if (Math.abs(turn) < 1e-6) {
    return { x: from.x + Math.cos(from.heading) * speed * time, z: from.z + Math.sin(from.heading) * speed * time, heading: from.heading };
  }
  const heading = from.heading + turn * time;
  return {
    x: from.x + (speed / turn) * (Math.sin(heading) - Math.sin(from.heading)),
    z: from.z - (speed / turn) * (Math.cos(heading) - Math.cos(from.heading)),
    heading,
  };
}

const FIRST_LEG = 0.5;
const SAMPLE = 0.1;

/**
 * Tries one plan: hold `first` for half a second (jumping at the start if
 * `jump`), then hold `second`. Returns how long the plan keeps the car on
 * solid ground, up to `horizon`, and where it ends up.
 */
function tryPlan(world: World, car: Car, first: number, second: number, jump: boolean, horizon: number): { survives: number; end: Pose } {
  const speed = Math.max(car.speed, car.def.speed * 0.6);
  const start: Pose = { x: car.x, z: car.z, heading: car.heading };
  const airtime = jump ? (2 * JUMP_SPEED) / GRAVITY - 0.05 : 0;
  const mid = arc(start, speed, car.def.turn * (jump ? 0.5 : 1), first, FIRST_LEG);
  let end = start;
  for (let t = SAMPLE; t <= horizon + 1e-9; t += SAMPLE) {
    end = t <= FIRST_LEG ? arc(start, speed, car.def.turn * (jump ? 0.5 : 1), first, t) : arc(mid, speed, car.def.turn, second, t - FIRST_LEG);
    // In the air nothing underneath matters.
    if (t < airtime) continue;
    if (!safeIn(world, end.x, end.z, t)) return { survives: t - SAMPLE, end };
  }
  return { survives: horizon, end };
}

/**
 * How the computer car `car` drives this step. It tries a handful of short
 * two-part plans (turn this way, then that way, maybe with a jump) and picks
 * the one that keeps it on the arena longest, heading for open ground and,
 * if it is feeling aggressive, for another car. Lower skill means a shorter
 * look ahead, slower reactions, more random choices and the odd lapse.
 */
export function computerDrive(world: World, car: Car, brain: Brain, random: () => number = Math.random, dt = STEP): DriveInput {
  if (!car.alive || car.falling) return { steer: 0, jump: false };
  brain.retarget -= dt;
  brain.blind = Math.max(0, brain.blind - dt);
  const others = world.cars.filter((other) => other.alive && !other.falling && other.id !== car.id);
  if (brain.retarget <= 0 || brain.target === null || !others.some((other) => other.id === brain.target)) {
    brain.retarget = 2 + random() * 3;
    // Go after someone nearby, not always the very nearest.
    const sorted = others.slice().sort((a, b) => Math.hypot(a.x - car.x, a.z - car.z) - Math.hypot(b.x - car.x, b.z - car.z));
    brain.target = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(random() * 2))].id : null;
  }

  brain.think -= dt;
  let jump = false;
  if (car.grounded) brain.glideDecided = false;
  // In the air and coming down towards a hole: open the wings.
  if (!car.grounded && !car.flown && car.vy < 0 && !brain.glideDecided) {
    const untilDown = (car.vy + Math.sqrt(car.vy * car.vy + 2 * GRAVITY * Math.max(0, car.y))) / GRAVITY;
    const landing = arc({ x: car.x, z: car.z, heading: car.heading }, car.speed, car.def.turn * 0.5, brain.steer, untilDown);
    if (!safeIn(world, landing.x, landing.z, untilDown)) {
      brain.glideDecided = true;
      if (random() < 0.3 + brain.skill * 0.7) return { steer: brain.steer, jump: true };
    }
  }
  if (brain.think <= 0 && car.grounded) {
    brain.think = 0.04 + (1 - brain.skill) * 0.1;
    // Clumsy drivers sometimes stop paying attention for a moment.
    if (brain.blind === 0 && random() < (1 - brain.skill) * 0.03) brain.blind = 0.2 + random() * 0.3;
    if (brain.blind > 0) return { steer: brain.steer, jump: false };

    const horizon = 0.9 + brain.skill * 1.3;
    const target = brain.target === null ? null : world.cars[brain.target];
    const edge = arenaRadius() - 7;
    const canJump = true;
    const goal = nearestGoal(world, car);
    let bestScore = -Infinity;
    for (const withJump of canJump ? [false, true] : [false]) {
      for (const first of STEERS) {
        let best = -Infinity;
        for (const second of STEERS) {
          const plan = tryPlan(world, car, first, second, withJump, horizon);
          let score = plan.survives * 100;
          if (plan.survives >= horizon) score += openness(world, plan.end.x, plan.end.z) * 40 * brain.skill;
          best = Math.max(best, score);
        }
        const soon = arc({ x: car.x, z: car.z, heading: car.heading }, car.speed, car.def.turn, first, 0.5);
        let score = best;
        // Go after the target only when it is fairly close.
        if (target && Math.hypot(target.x - car.x, target.z - car.z) < 16) {
          const want = Math.atan2(target.z - car.z, target.x - car.x);
          score -= Math.abs(angleDifference(soon.heading, want)) * 12 * brain.aggression;
        }
        // Head for a nearby power-up or coin when it's safe to.
        if (goal) {
          const want = Math.atan2(goal.z - car.z, goal.x - car.x);
          score -= Math.abs(angleDifference(soon.heading, want)) * 6 * brain.skill;
        }
        // Keep away from the rim, and save jumps for when they are needed.
        score -= Math.max(0, Math.hypot(soon.x, soon.z) - edge) * 6;
        if (withJump) score -= 25;
        score += (random() - 0.5) * (1 - brain.skill) * 60;
        if (score > bestScore) {
          bestScore = score;
          brain.steer = first;
          jump = withJump;
        }
      }
    }
  }
  return { steer: brain.steer, jump };
}

/** The closest power-up (or failing that, coin) ahead of the car within reach, if any. */
function nearestGoal(world: World, car: Car): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestDistance = 14;
  for (const item of [...world.pickups, ...world.coins]) {
    const distance = Math.hypot(item.x - car.x, item.z - car.z) * ("kind" in item ? 0.7 : 1);
    const ahead = Math.abs(angleDifference(car.heading, Math.atan2(item.z - car.z, item.x - car.x))) < 1.2;
    if (ahead && distance < bestDistance) {
      bestDistance = distance;
      best = item;
    }
  }
  return best;
}

/** Share of the nearby tiles (three rings around the spot) that are still solid. */
function openness(world: World, x: number, z: number): number {
  const centre = worldToHex(x, z);
  let solid = 0;
  let total = 0;
  for (let dq = -3; dq <= 3; dq += 1) {
    for (let dr = Math.max(-3, -dq - 3); dr <= Math.min(3, -dq + 3); dr += 1) {
      total += 1;
      const tile = world.byKey.get(hexKey(centre.q + dq, centre.r + dr));
      if (tile && tile.state === "solid") solid += 1;
    }
  }
  return solid / total;
}

/** The distance from the middle to the outer ring of tiles. */
export function arenaRadius(): number {
  return hexToWorld(RINGS, 0).x;
}

export function angleDifference(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// ---------- Rewards ----------

/** Coins for a finished round: more for a better place, plus a bonus for each knockout. */
export function coinsFor(place: number, knockouts: number): number {
  const forPlace = place === 1 ? 60 : place === 2 ? 35 : place === 3 ? 20 : 10;
  return forPlace + knockouts * 15;
}
