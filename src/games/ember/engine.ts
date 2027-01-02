/**
 * Ember and Tide: a two-player puzzle platformer in an old temple, no
 * drawing. Ember (a fire spirit) and Tide (a water spirit) must both reach
 * their own doors. Ember is safe in lava and dies in water; Tide is safe in
 * water and dies in lava; green goo kills both. Red gems are Ember's, blue
 * gems are Tide's. Pressure plates move lifts and gates while something
 * stands on them, levers flip them for good, and stone boxes can be pushed
 * and climbed on. One player uses the arrow keys, the other W A D.
 *
 * Units are tiles; y grows downwards. A character's x is its middle and y
 * its feet.
 */

import { LEVELS, type LevelDef } from "./levels";

export const GRAVITY = 32;
export const RUN = 6;
export const JUMP = 12.4;
export const HALF_W = 0.34;
export const HEIGHT = 0.92;
const BOX = 0.96;
const LIFT_SPEED = 2.5;
const MAX_FALL = 18;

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
}

export interface Box {
  x: number;
  y: number;
  vy: number;
}

export interface Lift {
  id: string;
  trigger: string;
  /** Resting place (tiles, top-left), size, and how far it travels when switched on. */
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
  /** 0 at rest, 1 fully moved. */
  at: number;
  kind: "lift" | "gate";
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
  id: string;
  on: boolean;
  /** Levers: whether someone is still touching it (it only flips once per touch). */
  touched: boolean;
  kind: "plate" | "lever";
}

export interface EmberState {
  level: number;
  def: LevelDef;
  grid: string[];
  width: number;
  height: number;
  heroes: Hero[];
  boxes: Box[];
  lifts: Lift[];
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

const SOLID = new Set(["#", "L", "W", "G"]);

/**
 * Sets up a room. Given a random source, the room comes out mirrored left to
 * right half the time, so it plays a little differently from game to game.
 */
export function loadLevel(index: number, random?: () => number): EmberState {
  const base = LEVELS[index];
  const flip = random ? random() < 0.5 : false;
  const width = base.map[0].length;
  const def: LevelDef = flip
    ? { ...base, map: base.map.map((row) => [...row].reverse().join("")), lifts: base.lifts.map((lift) => ({ ...lift, x: width - lift.x - lift.w, dx: -lift.dx })) }
    : base;
  const grid = def.map.map((row) => row.padEnd(width, "."));
  const state: EmberState = {
    level: index,
    def,
    grid,
    width: grid[0].length,
    height: grid.length,
    heroes: [],
    boxes: [],
    lifts: def.lifts.map((lift) => ({ ...lift, at: 0, kind: lift.kind ?? "lift" })),
    gems: [],
    switches: [],
    doors: { ember: { x: 0, y: 0 }, tide: { x: 0, y: 0 } },
    time: 0,
    won: false,
    lost: null,
    mirrored: flip,
  };
  grid.forEach((row, y) => {
    [...row].forEach((char, x) => {
      const hero = (who: Who): Hero => ({ who, x: x + 0.5, y: y + 1, vx: 0, vy: 0, grounded: false, facing: 1, dead: false, inDoor: false, air: 0 });
      if (char === "E") state.heroes.unshift(hero("ember"));
      else if (char === "T") state.heroes.push(hero("tide"));
      else if (char === "e") state.doors.ember = { x: x + 0.5, y: y + 1 };
      else if (char === "t") state.doors.tide = { x: x + 0.5, y: y + 1 };
      else if (char === "r") state.gems.push({ x: x + 0.5, y: y + 0.5, who: "ember", taken: false });
      else if (char === "b") state.gems.push({ x: x + 0.5, y: y + 0.5, who: "tide", taken: false });
      else if (char === "X") state.boxes.push({ x, y: y + 1 - BOX, vy: 0 });
      else if (/[hjkm]/.test(char)) state.switches.push({ x, y, id: char, on: false, touched: false, kind: "plate" });
      else if (/[1-4]/.test(char)) state.switches.push({ x, y, id: char, on: false, touched: false, kind: "lever" });
    });
  });
  return state;
}

export function tileAt(state: EmberState, x: number, y: number): string {
  if (x < 0 || x >= state.width || y < 0) return "#";
  if (y >= state.height) return ".";
  return state.grid[y][x];
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const liftRect = (lift: Lift): Rect => ({ x: lift.x + lift.dx * lift.at, y: lift.y + lift.dy * lift.at, w: lift.w, h: lift.h });
const boxRect = (box: Box): Rect => ({ x: box.x, y: box.y, w: BOX, h: BOX });
export const heroRect = (hero: Hero): Rect => ({ x: hero.x - HALF_W, y: hero.y - HEIGHT, w: HALF_W * 2, h: HEIGHT });
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 1e-6 && a.x + a.w > b.x + 1e-6 && a.y < b.y + b.h - 1e-6 && a.y + a.h > b.y + 1e-6;

export function liftBox(lift: Lift): Rect {
  return liftRect(lift);
}

/** Every solid rectangle a thing could bump into: walls and pools, lifts, boxes (except the one asking). */
function solids(state: EmberState, area: Rect, skip?: Box): Rect[] {
  const found: Rect[] = [];
  for (let y = Math.floor(area.y) - 1; y <= Math.floor(area.y + area.h) + 1; y += 1) {
    for (let x = Math.floor(area.x) - 1; x <= Math.floor(area.x + area.w) + 1; x += 1) {
      const char = tileAt(state, x, y);
      if (!SOLID.has(char)) continue;
      // Pools sit a little lower than the floor round them.
      found.push(char === "#" ? { x, y, w: 1, h: 1 } : { x, y: y + 0.25, w: 1, h: 0.75 });
    }
  }
  for (const lift of state.lifts) found.push(liftRect(lift));
  for (const box of state.boxes) if (box !== skip) found.push(boxRect(box));
  return found;
}

/** Moves a rectangle along one axis, stopping at anything solid. Returns how far it really went. */
function sweep(state: EmberState, rect: Rect, axis: "x" | "y", distance: number, skip?: Box, ignoreBoxes = false): number {
  if (distance === 0) return 0;
  const moved = { ...rect, [axis]: rect[axis] + distance };
  let allowed = distance;
  const list = solids(state, { x: Math.min(rect.x, moved.x), y: Math.min(rect.y, moved.y), w: rect.w + Math.abs(moved.x - rect.x), h: rect.h + Math.abs(moved.y - rect.y) }, skip);
  for (const solid of list) {
    if (ignoreBoxes && state.boxes.some((box) => box.x === solid.x && box.y === solid.y && solid.w === BOX)) continue;
    // Only things we don't already overlap can stop us.
    if (overlap(rect, solid)) continue;
    const other = axis === "x" ? "y" : "x";
    const size = axis === "x" ? "w" : "h";
    const otherSize = axis === "x" ? "h" : "w";
    if (!(rect[other] < solid[other] + solid[otherSize] - 1e-6 && rect[other] + rect[otherSize] > solid[other] + 1e-6)) continue;
    if (distance > 0 && rect[axis] + rect[size] <= solid[axis] + 1e-6) allowed = Math.min(allowed, solid[axis] - (rect[axis] + rect[size]));
    if (distance < 0 && rect[axis] >= solid[axis] + solid[size] - 1e-6) allowed = Math.max(allowed, solid[axis] + solid[size] - rect[axis]);
  }
  return allowed;
}

function hazardUnder(state: EmberState, hero: Hero): Liquid | null {
  // Touching a pool: feet at or below its surface over its tile.
  for (let x = Math.floor(hero.x - HALF_W + 0.08); x <= Math.floor(hero.x + HALF_W - 0.08); x += 1) {
    const char = tileAt(state, x, Math.floor(hero.y + 0.05));
    if (char === "L" || char === "W" || char === "G") {
      if (hero.y >= Math.floor(hero.y + 0.05) + 0.2) return char;
    }
  }
  return null;
}

const deadly = (who: Who, liquid: Liquid) => liquid === "G" || (who === "ember" ? liquid === "W" : liquid === "L");

export function step(state: EmberState, inputs: Record<Who, Input>, dt: number): EmberEvent[] {
  const events: EmberEvent[] = [];
  if (state.won || state.lost) return events;
  state.time += dt;

  // Switches: plates are on while anything stands on them; levers flip when first touched.
  for (const sw of state.switches) {
    const area = sw.kind === "plate" ? { x: sw.x + 0.1, y: sw.y + 0.7, w: 0.8, h: 0.3 } : { x: sw.x + 0.2, y: sw.y, w: 0.6, h: 1 };
    const pressed = state.heroes.some((hero) => !hero.dead && overlap(heroRect(hero), area)) || state.boxes.some((box) => overlap(boxRect(box), area));
    if (sw.kind === "plate") {
      if (pressed !== sw.on) events.push({ kind: "switch", on: pressed });
      sw.on = pressed;
    } else {
      if (pressed && !sw.touched) {
        sw.on = !sw.on;
        events.push({ kind: "switch", on: sw.on });
      }
      sw.touched = pressed;
    }
  }

  // Lifts and gates glide towards where their switches want them, carrying anything on top.
  for (const lift of state.lifts) {
    const active = state.switches.some((sw) => lift.trigger.includes(sw.id) && sw.on);
    const target = active ? 1 : 0;
    const length = Math.max(0.01, Math.hypot(lift.dx, lift.dy));
    const change = Math.sign(target - lift.at) * Math.min(Math.abs(target - lift.at), (LIFT_SPEED / length) * dt);
    if (!change) continue;
    const before = liftRect(lift);
    const moveX = lift.dx * change;
    const moveY = lift.dy * change;
    // Riders: anything standing on the lift's top.
    const heroRiders = state.heroes.filter((hero) => !hero.dead && Math.abs(hero.y - before.y) < 0.06 && hero.x + HALF_W > before.x && hero.x - HALF_W < before.x + before.w);
    const boxRiders = state.boxes.filter((box) => Math.abs(box.y + BOX - before.y) < 0.06 && box.x + BOX > before.x && box.x < before.x + before.w);
    // A lift going down onto something stops rather than crushing it.
    if (moveY > 0) {
      const after = { ...before, y: before.y + moveY };
      const under = [...state.heroes.filter((hero) => !hero.dead).map(heroRect), ...state.boxes.map(boxRect)].some((rect) => overlap(after, rect) && !overlap(before, rect) && rect.y > before.y);
      if (under) continue;
    }
    lift.at += change;
    for (const rider of heroRiders) {
      rider.x += sweep(state, heroRect(rider), "x", moveX);
      rider.y += moveY;
    }
    for (const rider of boxRiders) {
      rider.x += sweep(state, boxRect(rider), "x", moveX, rider);
      rider.y += moveY;
    }
    // Anyone a rising lift or closing gate now overlaps gets pushed clear.
    const now = liftRect(lift);
    for (const hero of state.heroes) {
      if (hero.dead || !overlap(heroRect(hero), now)) continue;
      if (moveY < 0 && hero.y > now.y) hero.y = now.y;
      else if (moveX !== 0) hero.x = moveX > 0 ? now.x + now.w + HALF_W : now.x - HALF_W;
      else hero.y = now.y;
    }
  }

  // Boxes fall.
  for (const box of state.boxes) {
    box.vy = Math.min(MAX_FALL, box.vy + GRAVITY * dt);
    const went = sweep(state, boxRect(box), "y", box.vy * dt, box);
    if (went < box.vy * dt - 1e-6) box.vy = 0;
    box.y += went;
  }

  for (const hero of state.heroes) {
    if (hero.dead) continue;
    const input = inputs[hero.who];
    const direction = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (direction) hero.facing = direction > 0 ? 1 : -1;
    // Quick to start and stop, with a little slide.
    const target = direction * RUN;
    hero.vx += (target - hero.vx) * Math.min(1, dt * (hero.grounded ? 18 : 9));
    if (input.jump && hero.grounded) {
      hero.vy = -JUMP;
      hero.grounded = false;
      hero.air = 0;
      events.push({ kind: "jump", who: hero.who });
    }
    hero.vy = Math.min(MAX_FALL, hero.vy + GRAVITY * dt);
    hero.air += dt;

    // Sideways: push any box in the way if it can move.
    const dx = hero.vx * dt;
    let allowed = sweep(state, heroRect(hero), "x", dx);
    if (Math.abs(allowed) < Math.abs(dx) - 1e-6 && hero.grounded) {
      const ahead = { ...heroRect(hero), x: heroRect(hero).x + dx };
      const box = state.boxes.find((entry) => overlap(ahead, boxRect(entry)) && Math.abs(entry.y + BOX - hero.y) < 0.3);
      if (box) {
        const push = sweep(state, boxRect(box), "x", dx * 0.6, box);
        box.x += push;
        allowed = sweep(state, heroRect(hero), "x", dx);
      }
    }
    // Small ledges (the rim of a pool, the edge of a lift) are stepped up without a jump.
    if (Math.abs(allowed) < Math.abs(dx) - 1e-6 && hero.grounded) {
      const rise = sweep(state, heroRect(hero), "y", -0.45);
      if (rise < -0.44) {
        const raised = { ...heroRect(hero), y: heroRect(hero).y - 0.45 };
        const further = sweep(state, raised, "x", dx);
        if (Math.abs(further) > Math.abs(allowed) + 1e-6) {
          hero.y -= 0.45;
          allowed = further;
          hero.y += sweep(state, { ...heroRect(hero), x: heroRect(hero).x + allowed }, "y", 0.45);
        }
      }
    }
    hero.x += allowed;
    if (Math.abs(allowed) < Math.abs(dx) - 1e-6) hero.vx = 0;

    const dy = hero.vy * dt;
    const fell = sweep(state, heroRect(hero), "y", dy);
    hero.y += fell;
    const wasGrounded = hero.grounded;
    if (fell < dy - 1e-6 && dy > 0) {
      hero.grounded = true;
      hero.vy = 0;
      if (!wasGrounded) events.push({ kind: "land", who: hero.who });
    } else {
      hero.grounded = dy > 0 ? sweep(state, heroRect(hero), "y", 0.02) < 0.015 : false;
      if (fell > dy + 1e-6 && dy < 0) hero.vy = 0;
    }

    const liquid = hazardUnder(state, hero);
    if (liquid && deadly(hero.who, liquid)) {
      hero.dead = true;
      state.lost = hero.who;
      events.push({ kind: "die", who: hero.who, liquid });
      continue;
    }
    if (hero.y > state.height + 2) {
      hero.dead = true;
      state.lost = hero.who;
      events.push({ kind: "die", who: hero.who, liquid: "G" });
      continue;
    }

    for (const gem of state.gems) {
      if (gem.taken || gem.who !== hero.who) continue;
      if (Math.abs(gem.x - hero.x) < 0.6 && gem.y > hero.y - HEIGHT - 0.2 && gem.y < hero.y + 0.2) {
        gem.taken = true;
        events.push({ kind: "gem", who: hero.who });
      }
    }
    const door = state.doors[hero.who];
    const inDoor = Math.abs(door.x - hero.x) < 0.4 && Math.abs(door.y - hero.y) < 0.2 && hero.grounded;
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
