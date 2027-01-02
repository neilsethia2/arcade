/**
 * Fireball and Water Girl: a two-player puzzle platformer in an old forest
 * temple, no drawing. Fireball and Water Girl must both stand in their own
 * doors at the same time. Fireball is safe in lava and dies in water; Water
 * Girl is safe in water and dies in lava; green goo kills both. Red gems are
 * Fireball's, blue gems are Water Girl's.
 *
 * The temple has 45-degree slopes (floors and ceilings), coloured barriers
 * and platforms worked by buttons of the same colour (held down) and levers
 * (flipped), platforms hanging on chains that tip under weight, pairs of
 * platforms on a pulley (one goes down as the other goes up), fans that
 * blow you upwards, stone blocks to push and stone balls that roll.
 *
 * Units are tiles; y grows downwards. A character's x is its middle and y
 * its feet.
 */

import { LEVELS, type Colour, type LevelDef, type ObjectDef } from "./levels";

export const GRAVITY = 32;
export const RUN = 6;
export const JUMP = 12.4;
export const HALF_W = 0.34;
export const HEIGHT = 0.92;
export const BOX = 0.96;
export const BALL = 0.9;
const BARRIER_SPEED = 3;
const PULLEY_SPEED = 2.4;
const MAX_FALL = 18;
const STEP_UP = 0.45;

export type Who = "ember" | "tide";
export type Liquid = "L" | "W" | "G";

export interface Hero {
  who: Who;
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  facing: 1 | -1;
  dead: boolean;
  inDoor: boolean;
  /** Seconds since the last jump started, for the squash and stretch. */
  air: number;
  /** The hanging plank it is standing on, if any. */
  plank: number;
}

export interface Body {
  kind: "box" | "ball";
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  /** How far a ball has rolled, for drawing it turning. */
  roll: number;
}

export interface Mover {
  kind: "barrier" | "pulley";
  colour: Colour | null;
  /** Resting place (top-left), size, and where it is now relative to rest. */
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  /** Barriers: how far they travel when their colour is on, and how far along they are (0 to 1). */
  dx: number;
  dy: number;
  at: number;
}

export interface Pulley {
  a: Mover;
  b: Mover;
  /** How far platform a has gone down (b goes up by the same). */
  t: number;
  min: number;
  max: number;
  /** The row the wheels hang from, for drawing. */
  top: number;
}

export interface Plank {
  /** Middle of the plank's top surface, width, and the row the chain hangs from. */
  cx: number;
  cy: number;
  w: number;
  top: number;
  angle: number;
  spin: number;
}

export interface Fan {
  x: number;
  y: number;
  w: number;
  h: number;
  colour: Colour | null;
  on: boolean;
}

export interface Pickup {
  x: number;
  y: number;
  who: Who;
  taken: boolean;
}

export interface Switch {
  x: number;
  y: number;
  colour: Colour;
  on: boolean;
  /** Levers: which way counts as on (pushed right, or left in a mirrored level). */
  dir: 1 | -1;
  kind: "button" | "lever";
}

export interface EmberState {
  level: number;
  def: LevelDef;
  grid: string[];
  width: number;
  height: number;
  heroes: Hero[];
  bodies: Body[];
  movers: Mover[];
  pulleys: Pulley[];
  planks: Plank[];
  fans: Fan[];
  gems: Pickup[];
  switches: Switch[];
  doors: Record<Who, { x: number; y: number }>;
  time: number;
  won: boolean;
  lost: Who | null;
  mirrored: boolean;
}

export interface Input {
  left: boolean;
  right: boolean;
  jump: boolean;
}

export type EmberEvent =
  | { kind: "jump"; who: Who }
  | { kind: "land"; who: Who }
  | { kind: "gem"; who: Who }
  | { kind: "switch"; on: boolean }
  | { kind: "die"; who: Who; liquid: Liquid }
  | { kind: "door"; who: Who }
  | { kind: "win" };

const MIRROR: Record<string, string> = { "/": "\\", "\\": "/", F: "7", "7": "F" };

function mirrorObject(object: ObjectDef, width: number): ObjectDef {
  switch (object.type) {
    case "button":
      return { ...object, x: width - 1 - object.x };
    case "lever":
      return { ...object, x: width - 1 - object.x, mirror: !object.mirror };
    case "barrier":
      return { ...object, x: width - object.x - object.w, dx: -object.dx };
    case "fan":
      return { ...object, x: width - object.x - object.w };
    case "plank":
      return { ...object, x: width - object.x };
    case "pulley":
      return { ...object, a: [width - object.a[0] - object.a[2], object.a[1], object.a[2]], b: [width - object.b[0] - object.b[2], object.b[1], object.b[2]] };
    default:
      return object;
  }
}

/** Mirrors a level left to right (slopes swap direction). */
export function mirrorLevel(level: LevelDef): LevelDef {
  const width = level.map[0].length;
  return {
    ...level,
    map: level.map.map((row) => [...row].reverse().map((char) => MIRROR[char] ?? char).join("")),
    objects: level.objects.map((object) => mirrorObject(object, width)),
  };
}

/**
 * Sets up a level. Given a random source, the level comes out mirrored left
 * to right half the time, so it plays a little differently from game to game.
 */
export function loadLevel(index: number, random?: () => number): EmberState {
  const base = LEVELS[index];
  const flip = random ? random() < 0.5 : false;
  const def = flip ? mirrorLevel(base) : base;
  const width = def.map[0].length;
  const grid = def.map.map((row) => row.padEnd(width, "."));
  const state: EmberState = {
    level: index,
    def,
    grid: [],
    width,
    height: grid.length,
    heroes: [],
    bodies: [],
    movers: [],
    pulleys: [],
    planks: [],
    fans: [],
    gems: [],
    switches: [],
    doors: { ember: { x: 0, y: 0 }, tide: { x: 0, y: 0 } },
    time: 0,
    won: false,
    lost: null,
    mirrored: flip,
  };
  state.grid = grid.map((row, y) =>
    [...row]
      .map((char, x) => {
        const hero = (who: Who): Hero => ({ who, x: x + 0.5, y: y + 1, vx: 0, vy: 0, grounded: false, facing: 1, dead: false, inDoor: false, air: 0, plank: -1 });
        if (char === "E") state.heroes.unshift(hero("ember"));
        else if (char === "T") state.heroes.push(hero("tide"));
        else if (char === "e") state.doors.ember = { x: x + 0.5, y: y + 1 };
        else if (char === "t") state.doors.tide = { x: x + 0.5, y: y + 1 };
        else if (char === "r") state.gems.push({ x: x + 0.5, y: y + 0.5, who: "ember", taken: false });
        else if (char === "b") state.gems.push({ x: x + 0.5, y: y + 0.5, who: "tide", taken: false });
        else if (char === "X") state.bodies.push({ kind: "box", x: x + (1 - BOX) / 2, y: y + 1 - BOX, vx: 0, vy: 0, size: BOX, roll: 0 });
        else if (char === "O") state.bodies.push({ kind: "ball", x: x + (1 - BALL) / 2, y: y + 1 - BALL, vx: 0, vy: 0, size: BALL, roll: 0 });
        else return char;
        return ".";
      })
      .join(""),
  );
  for (const object of def.objects) {
    if (object.type === "button" || object.type === "lever") {
      state.switches.push({ x: object.x, y: object.y, colour: object.c, on: object.type === "lever" && !!object.on, dir: object.type === "lever" && object.mirror ? -1 : 1, kind: object.type });
    } else if (object.type === "barrier") {
      state.movers.push({ kind: "barrier", colour: object.c, x: object.x, y: object.y, w: object.w, h: object.h, ox: 0, oy: 0, dx: object.dx, dy: object.dy, at: 0 });
    } else if (object.type === "pulley") {
      const make = ([x, y, w]: [number, number, number]): Mover => ({ kind: "pulley", colour: null, x, y, w, h: 0.4, ox: 0, oy: 0, dx: 0, dy: 0, at: 0 });
      const a = make(object.a);
      const b = make(object.b);
      state.movers.push(a, b);
      state.pulleys.push({ a, b, t: 0, min: object.min, max: object.max, top: object.top });
    } else if (object.type === "plank") {
      state.planks.push({ cx: object.x, cy: object.y, w: object.w, top: object.top, angle: 0, spin: 0 });
    } else if (object.type === "fan") {
      state.fans.push({ x: object.x, y: object.y, w: object.w, h: object.h, colour: object.c ?? null, on: !object.c });
    }
  }
  return state;
}

export function tileAt(state: EmberState, x: number, y: number): string {
  if (x < 0 || x >= state.width || y < 0) return "#";
  if (y >= state.height) return ".";
  return state.grid[y][x];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const moverRect = (m: Mover): Rect => ({ x: m.x + m.ox, y: m.y + m.oy, w: m.w, h: m.h });
const bodyRect = (b: Body): Rect => ({ x: b.x, y: b.y, w: b.size, h: b.size });
export const heroRect = (hero: Hero): Rect => ({ x: hero.x - HALF_W, y: hero.y - HEIGHT, w: HALF_W * 2, h: HEIGHT });
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 1e-6 && a.x + a.w > b.x + 1e-6 && a.y < b.y + b.h - 1e-6 && a.y + a.h > b.y + 1e-6;

/**
 * The solid parts of one tile. Slopes are made of four thin steps, low
 * enough to walk up without jumping, so they behave like smooth ramps.
 */
function tileRects(char: string, x: number, y: number, out: Rect[]) {
  switch (char) {
    case "#":
      out.push({ x, y, w: 1, h: 1 });
      break;
    case "L":
    case "W":
    case "G":
      // Pools sit a little lower than the floor round them.
      out.push({ x, y: y + 0.25, w: 1, h: 0.75 });
      break;
    case "/":
      for (let k = 0; k < 4; k += 1) out.push({ x: x + k / 4, y: y + 1 - (k + 0.5) / 4, w: 0.25, h: (k + 0.5) / 4 });
      break;
    case "\\":
      for (let k = 0; k < 4; k += 1) out.push({ x: x + k / 4, y: y + (k + 0.5) / 4, w: 0.25, h: 1 - (k + 0.5) / 4 });
      break;
    case "F":
      for (let k = 0; k < 4; k += 1) out.push({ x: x + k / 4, y, w: 0.25, h: 1 - (k + 0.5) / 4 });
      break;
    case "7":
      for (let k = 0; k < 4; k += 1) out.push({ x: x + k / 4, y, w: 0.25, h: (k + 0.5) / 4 });
      break;
    default:
  }
}

/** The height of a slope's surface under a point, for drawing feet on the true diagonal. */
export function slopeSurface(state: EmberState, x: number, y: number): number | null {
  for (const row of [Math.floor(y - 0.01), Math.floor(y + 0.2)]) {
    const char = tileAt(state, Math.floor(x), row);
    const u = x - Math.floor(x);
    if (char === "/") return row + 1 - u;
    if (char === "\\") return row + u;
  }
  return null;
}

/** Every solid rectangle a thing could bump into: walls, slopes and pools, barriers and platforms, blocks and balls (except the one asking). */
function solids(state: EmberState, area: Rect, skip?: Body): Rect[] {
  const found: Rect[] = [];
  for (let y = Math.floor(area.y) - 1; y <= Math.floor(area.y + area.h) + 1; y += 1) {
    for (let x = Math.floor(area.x) - 1; x <= Math.floor(area.x + area.w) + 1; x += 1) tileRects(tileAt(state, x, y), x, y, found);
  }
  for (const mover of state.movers) found.push(moverRect(mover));
  for (const body of state.bodies) if (body !== skip) found.push(bodyRect(body));
  return found;
}

/** Moves a rectangle along one axis, stopping at anything solid. Returns how far it really went. */
function sweep(state: EmberState, rect: Rect, axis: "x" | "y", distance: number, skip?: Body): number {
  if (distance === 0) return 0;
  const moved = { ...rect, [axis]: rect[axis] + distance };
  let allowed = distance;
  const list = solids(state, { x: Math.min(rect.x, moved.x), y: Math.min(rect.y, moved.y), w: rect.w + Math.abs(moved.x - rect.x), h: rect.h + Math.abs(moved.y - rect.y) }, skip);
  const other = axis === "x" ? "y" : "x";
  const size = axis === "x" ? "w" : "h";
  const otherSize = axis === "x" ? "h" : "w";
  for (const solid of list) {
    // Only things we don't already overlap can stop us.
    if (overlap(rect, solid)) continue;
    if (!(rect[other] < solid[other] + solid[otherSize] - 1e-6 && rect[other] + rect[otherSize] > solid[other] + 1e-6)) continue;
    if (distance > 0 && rect[axis] + rect[size] <= solid[axis] + 1e-6) allowed = Math.min(allowed, solid[axis] - (rect[axis] + rect[size]));
    if (distance < 0 && rect[axis] >= solid[axis] + solid[size] - 1e-6) allowed = Math.max(allowed, solid[axis] + solid[size] - rect[axis]);
  }
  return allowed;
}

function hazardUnder(state: EmberState, hero: Hero): Liquid | null {
  // Touching a pool: feet at or below its surface over its tile.
  const row = Math.floor(hero.y + 0.05);
  for (let x = Math.floor(hero.x - HALF_W + 0.08); x <= Math.floor(hero.x + HALF_W - 0.08); x += 1) {
    const char = tileAt(state, x, row);
    if ((char === "L" || char === "W" || char === "G") && hero.y >= row + 0.2) return char;
  }
  return null;
}

const deadly = (who: Who, liquid: Liquid) => liquid === "G" || (who === "ember" ? liquid === "W" : liquid === "L");

export function colourOn(state: EmberState, colour: Colour | null): boolean {
  return colour !== null && state.switches.some((sw) => sw.colour === colour && sw.on);
}

/** Whether the stone itself holds something up (so a platform sliding in or out underneath doesn't drag it along). */
function onStone(state: EmberState, x0: number, x1: number, feet: number): boolean {
  const found: Rect[] = [];
  const row = Math.floor(feet + 0.01);
  for (let x = Math.floor(x0); x <= Math.floor(x1); x += 1) tileRects(tileAt(state, x, row), x, row, found);
  return found.some((rect) => Math.abs(rect.y - feet) < 0.06 && rect.x < x1 - 1e-6 && rect.x + rect.w > x0 + 1e-6);
}

/** Who and what is standing on top of a rectangle (and not on the stone beside it). */
function ridersOf(state: EmberState, rect: Rect) {
  const heroes = state.heroes.filter(
    (hero) => !hero.dead && Math.abs(hero.y - rect.y) < 0.06 && hero.x + HALF_W > rect.x && hero.x - HALF_W < rect.x + rect.w && !onStone(state, hero.x - HALF_W, hero.x + HALF_W, hero.y),
  );
  const bodies = state.bodies.filter(
    (body) => Math.abs(body.y + body.size - rect.y) < 0.06 && body.x + body.size > rect.x && body.x < rect.x + rect.w && !onStone(state, body.x, body.x + body.size, body.y + body.size),
  );
  return { heroes, bodies };
}

/** Whether a platform moving down would land on someone (it stops rather than crushing them). */
function wouldCrush(state: EmberState, mover: Mover, dy: number): boolean {
  if (dy <= 0) return false;
  const before = moverRect(mover);
  const after = { ...before, y: before.y + dy };
  return [...state.heroes.filter((hero) => !hero.dead).map(heroRect), ...state.bodies.map(bodyRect)].some((rect) => overlap(after, rect) && !overlap(before, rect) && rect.y > before.y);
}

/** Moves a platform, carrying whatever stands on it and pushing anyone in the way. */
function shift(state: EmberState, mover: Mover, dx: number, dy: number) {
  if (!dx && !dy) return;
  const before = moverRect(mover);
  const riders = ridersOf(state, before);
  mover.ox += dx;
  mover.oy += dy;
  // Riders are carried up and sideways; going down, they simply fall with it.
  for (const rider of riders.heroes) {
    rider.x += sweep(state, heroRect(rider), "x", dx);
    if (dy < 0) rider.y += dy;
  }
  for (const rider of riders.bodies) {
    rider.x += sweep(state, bodyRect(rider), "x", dx, rider);
    if (dy < 0) rider.y += dy;
  }
  const now = moverRect(mover);
  for (const hero of state.heroes) {
    if (hero.dead || !overlap(heroRect(hero), now)) continue;
    if (dy < 0 && hero.y > now.y) hero.y = now.y;
    else if (dx !== 0) hero.x = dx > 0 ? now.x + now.w + HALF_W : now.x - HALF_W;
    else hero.y = now.y;
  }
}

function updateSwitches(state: EmberState, events: EmberEvent[]) {
  for (const sw of state.switches) {
    const area = sw.kind === "button" ? { x: sw.x + 0.15, y: sw.y + 0.7, w: 0.7, h: 0.3 } : { x: sw.x + 0.15, y: sw.y + 0.2, w: 0.7, h: 0.8 };
    if (sw.kind === "button") {
      const pressed = state.heroes.some((hero) => !hero.dead && overlap(heroRect(hero), area)) || state.bodies.some((body) => overlap(bodyRect(body), area));
      if (pressed !== sw.on) events.push({ kind: "switch", on: pressed });
      sw.on = pressed;
    } else {
      // A lever is pushed over by walking into it: walking one way turns it on, the other way off.
      for (const hero of state.heroes) {
        if (hero.dead || !overlap(heroRect(hero), area) || Math.abs(hero.vx) < 0.5) continue;
        const on = hero.vx * sw.dir > 0;
        if (on !== sw.on) {
          sw.on = on;
          events.push({ kind: "switch", on });
        }
      }
    }
  }
  for (const fan of state.fans) if (fan.colour) fan.on = colourOn(state, fan.colour);
}

function updateMovers(state: EmberState, dt: number) {
  // Barriers glide towards where their colour wants them.
  for (const mover of state.movers) {
    if (mover.kind !== "barrier") continue;
    const target = colourOn(state, mover.colour) ? 1 : 0;
    const length = Math.max(0.01, Math.hypot(mover.dx, mover.dy));
    const change = Math.sign(target - mover.at) * Math.min(Math.abs(target - mover.at), (BARRIER_SPEED / length) * dt);
    if (!change) continue;
    if (wouldCrush(state, mover, mover.dy * change)) continue;
    mover.at += change;
    shift(state, mover, mover.dx * change, mover.dy * change);
  }
  // Pulleys: the heavier side goes down.
  for (const pulley of state.pulleys) {
    const weigh = (mover: Mover) => {
      const riders = ridersOf(state, moverRect(mover));
      return riders.heroes.length + riders.bodies.length * 1.5;
    };
    const difference = weigh(pulley.a) - weigh(pulley.b);
    if (!difference) continue;
    const want = Math.max(pulley.min, Math.min(pulley.max, pulley.t + Math.sign(difference) * PULLEY_SPEED * dt));
    const d = want - pulley.t;
    if (!d || wouldCrush(state, pulley.a, d) || wouldCrush(state, pulley.b, -d)) continue;
    pulley.t = want;
    shift(state, pulley.a, 0, d);
    shift(state, pulley.b, 0, -d);
  }
  // Hanging planks tip towards whichever end has more weight, and level off when empty.
  state.planks.forEach((plank, index) => {
    let torque = 0;
    for (const hero of state.heroes) if (hero.plank === index && !hero.dead) torque += hero.x - plank.cx;
    plank.spin += (torque * 4 - plank.angle * 12 - plank.spin * 5) * dt;
    plank.angle = Math.max(-0.55, Math.min(0.55, plank.angle + plank.spin * dt));
    if (Math.abs(plank.angle) >= 0.55) plank.spin = 0;
  });
}

export function plankY(plank: Plank, x: number): number {
  return plank.cy + (x - plank.cx) * Math.tan(plank.angle);
}

function updateBodies(state: EmberState, dt: number) {
  for (const body of state.bodies) {
    body.vy = Math.min(MAX_FALL, body.vy + GRAVITY * dt);
    const went = sweep(state, bodyRect(body), "y", body.vy * dt, body);
    const landed = went < body.vy * dt - 1e-6;
    if (landed) body.vy = 0;
    body.y += went;
    if (body.kind !== "ball") continue;
    // Balls roll down slopes and keep rolling on the flat.
    const cx = body.x + body.size / 2;
    const under = tileAt(state, Math.floor(cx), Math.floor(body.y + body.size - 0.05));
    const below = tileAt(state, Math.floor(cx), Math.floor(body.y + body.size + 0.05));
    const slope = under === "/" || under === "\\" ? under : below;
    if (slope === "/") body.vx -= 10 * dt;
    else if (slope === "\\") body.vx += 10 * dt;
    if (landed || went === 0) body.vx *= Math.exp(-0.3 * dt);
    if (Math.abs(body.vx) < 0.02) body.vx = 0;
    const dx = body.vx * dt;
    const moved = sweep(state, bodyRect(body), "x", dx, body);
    if (Math.abs(moved) < Math.abs(dx) - 1e-6) {
      // Let a ball climb the little steps a slope is made of when rolling down onto the flat.
      const lifted = { ...bodyRect(body), y: body.y - 0.26 };
      const room = sweep(state, bodyRect(body), "y", -0.26, body);
      const further = room < -0.25 ? sweep(state, lifted, "x", dx, body) : 0;
      if (Math.abs(further) > Math.abs(moved) + 1e-6 && Math.abs(body.vx) > 1.5) {
        body.y -= 0.26;
        body.x += further;
      } else {
        body.x += moved;
        body.vx = -body.vx * 0.05;
      }
    } else body.x += moved;
    body.roll += moved / (body.size / 2);
  }
}

function moveHero(state: EmberState, hero: Hero, input: Input, dt: number, events: EmberEvent[]) {
  const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (direction) hero.facing = direction > 0 ? 1 : -1;
  // Quick to start and stop, with a little slide.
  hero.vx += (direction * RUN - hero.vx) * Math.min(1, dt * (hero.grounded ? 18 : 9));
  let jumped = false;
  if (input.jump && hero.grounded) {
    hero.vy = -JUMP;
    hero.grounded = false;
    hero.plank = -1;
    hero.air = 0;
    jumped = true;
    events.push({ kind: "jump", who: hero.who });
  }
  hero.vy = Math.min(MAX_FALL, hero.vy + GRAVITY * dt);
  hero.air += dt;

  // Fans blow upwards.
  for (const fan of state.fans) {
    if (fan.on && overlap(heroRect(hero), fan)) {
      hero.vy = Math.max(-7.5, hero.vy - 75 * dt);
      hero.grounded = false;
      hero.plank = -1;
    }
  }

  // A steep plank slides you towards its low end.
  let dx = hero.vx * dt;
  if (hero.plank >= 0) {
    const plank = state.planks[hero.plank];
    if (Math.abs(plank.angle) > 0.3) dx += Math.sin(plank.angle) * 5 * dt;
  }

  // Sideways: push any block or ball in the way if it can move.
  let allowed = sweep(state, heroRect(hero), "x", dx);
  if (Math.abs(allowed) < Math.abs(dx) - 1e-6 && hero.grounded) {
    const ahead = { ...heroRect(hero), x: heroRect(hero).x + dx };
    const body = state.bodies.find((entry) => overlap(ahead, bodyRect(entry)) && Math.abs(entry.y + entry.size - hero.y) < 0.3);
    if (body) {
      if (body.kind === "ball") {
        body.vx = Math.sign(dx) * Math.max(Math.abs(body.vx), RUN * 0.9);
        body.x += sweep(state, bodyRect(body), "x", dx, body);
      } else body.x += sweep(state, bodyRect(body), "x", dx * 0.6, body);
      allowed = sweep(state, heroRect(hero), "x", dx);
    }
  }
  // Small ledges (slope steps, the rim of a pool, the edge of a platform) are stepped up without a jump.
  if (Math.abs(allowed) < Math.abs(dx) - 1e-6 && (hero.grounded || hero.plank >= 0)) {
    const rise = sweep(state, heroRect(hero), "y", -STEP_UP);
    if (rise < -STEP_UP + 0.01) {
      const raised = { ...heroRect(hero), y: heroRect(hero).y - STEP_UP };
      const further = sweep(state, raised, "x", dx);
      if (Math.abs(further) > Math.abs(allowed) + 1e-6) {
        hero.y -= STEP_UP;
        allowed = further;
        hero.y += sweep(state, { ...heroRect(hero), x: heroRect(hero).x + allowed }, "y", STEP_UP);
      }
    }
  }
  hero.x += allowed;
  if (Math.abs(allowed) < Math.abs(dx) - 1e-6) hero.vx = 0;

  const previousY = hero.y;
  const dy = hero.vy * dt;
  const fell = sweep(state, heroRect(hero), "y", dy);
  hero.y += fell;
  const wasGrounded = hero.grounded || hero.plank >= 0;
  if (fell < dy - 1e-6 && dy > 0) {
    hero.grounded = true;
    hero.vy = 0;
  } else {
    hero.grounded = dy > 0 ? sweep(state, heroRect(hero), "y", 0.02) < 0.015 : false;
    if (fell > dy + 1e-6 && dy < 0) hero.vy = 0;
    // Walking down a slope or off a small step: stay on the ground rather than hopping.
    if (!hero.grounded && wasGrounded && !jumped && hero.vy >= 0 && hero.plank < 0) {
      const drop = sweep(state, heroRect(hero), "y", 0.32);
      if (drop < 0.32 - 1e-6) {
        hero.y += drop;
        hero.grounded = true;
        hero.vy = 0;
      }
    }
  }

  // Hanging planks: land on them from above, ride them as they tip.
  if (hero.plank >= 0) {
    const plank = state.planks[hero.plank];
    if (Math.abs(hero.x - plank.cx) <= plank.w / 2 + 0.1 && !jumped) {
      hero.y = plankY(plank, hero.x);
      hero.vy = 0;
      hero.grounded = true;
    } else hero.plank = -1;
  } else if (hero.vy >= 0) {
    state.planks.forEach((plank, index) => {
      if (hero.plank >= 0 || Math.abs(hero.x - plank.cx) > plank.w / 2) return;
      const surface = plankY(plank, hero.x);
      if (previousY <= surface + 0.12 && hero.y >= surface - 0.001) {
        hero.y = surface;
        hero.vy = 0;
        hero.grounded = true;
        hero.plank = index;
      }
    });
  }
  if (hero.grounded && !wasGrounded) events.push({ kind: "land", who: hero.who });
}

export function step(state: EmberState, inputs: Record<Who, Input>, dt: number): EmberEvent[] {
  const events: EmberEvent[] = [];
  if (state.won || state.lost) return events;
  state.time += dt;
  updateSwitches(state, events);
  updateMovers(state, dt);
  updateBodies(state, dt);

  for (const hero of state.heroes) {
    if (hero.dead) continue;
    moveHero(state, hero, inputs[hero.who], dt, events);

    const liquid = hazardUnder(state, hero);
    if ((liquid && deadly(hero.who, liquid)) || hero.y > state.height + 2) {
      hero.dead = true;
      state.lost = hero.who;
      events.push({ kind: "die", who: hero.who, liquid: liquid ?? "G" });
      continue;
    }
    for (const gem of state.gems) {
      if (gem.taken || gem.who !== hero.who) continue;
      if (Math.abs(gem.x - hero.x) < 0.65 && gem.y > hero.y - HEIGHT - 0.25 && gem.y < hero.y + 0.25) {
        gem.taken = true;
        events.push({ kind: "gem", who: hero.who });
      }
    }
    const door = state.doors[hero.who];
    const inDoor = Math.abs(door.x - hero.x) < 0.45 && Math.abs(door.y - hero.y) < 0.25 && hero.grounded;
    if (inDoor && !hero.inDoor) events.push({ kind: "door", who: hero.who });
    hero.inDoor = inDoor;
  }

  if (state.heroes.every((hero) => hero.inDoor)) {
    state.won = true;
    events.push({ kind: "win" });
  }
  return events;
}

/** Gems collected out of the total, and a rating from how quick and thorough the run was. */
export function result(state: EmberState) {
  const gems = state.gems.filter((gem) => gem.taken).length;
  const total = state.gems.length;
  const fast = state.time <= state.def.parTime;
  const stars = 1 + (gems === total ? 1 : 0) + (fast ? 1 : 0);
  return { gems, total, time: state.time, stars };
}

export { LEVELS };
export type { Colour };
