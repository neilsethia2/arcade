import {
  CHASER_STARTS,
  COLS,
  FRUIT_TILE,
  HERO_START,
  HOUSE_CENTRE,
  HOUSE_EXIT,
  SCATTER_CORNERS,
  heroCanEnter,
  startingDots,
  tileAt,
} from "./maze";
import { FRUITS } from "./sprites";

/**
 * The rules of Pac-Man, following how the 1980 arcade game behaves.
 *
 * The game runs in fixed steps of 1/60 of a second. Positions are in maze
 * pixels (8 per tile) and mark a character's centre. Characters move along
 * the middle of corridors and can only turn at the centre of a tile.
 *
 * The four chasers each aim at a different target tile, which is what
 * gives them personalities:
 *   0 (red)     aims straight at you
 *   1 (pink)    aims four tiles ahead of you, to cut you off
 *   2 (cyan)    aims past you from the red one, so it flanks
 *   3 (orange)  chases when far away but wanders off when close
 * They take turns between "scatter" (each heads for its own corner) and
 * "chase", and everyone turns round when the mode changes. A power pellet
 * frightens them: they turn blue, slow down and wander at random, and can
 * be eaten for 200, 400, 800 and 1600 points.
 */

export const TILE = 8;
export const MAZE_PX_WIDTH = COLS * TILE;
/** 100% speed, in pixels per step. */
const FULL_SPEED = 1.25;

export type Dir = "up" | "left" | "down" | "right";
/** The order the arcade game breaks ties in when two ways are equally good. */
const DIRS: Dir[] = ["up", "left", "down", "right"];
const VECTORS: Record<Dir, [number, number]> = { up: [0, -1], left: [-1, 0], down: [0, 1], right: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

export type ChaserMode = "scatter" | "chase";
export type ChaserState = "house" | "leaving" | "active" | "frightened" | "eyes" | "entering";

export interface Hero {
  x: number;
  y: number;
  dir: Dir;
  /** The way the player last asked to go, used at the next turning. */
  wanted: Dir | null;
  moving: boolean;
  /** Steps to stand still after eating (the arcade hero pauses very briefly on each dot). */
  pause: number;
  /** Counts up while moving, for the mouth animation. */
  chew: number;
}

export interface Chaser {
  id: number;
  x: number;
  y: number;
  dir: Dir;
  state: ChaserState;
  /** Dots eaten while this chaser waits in the house; it leaves once this reaches its limit. */
  dotsSeen: number;
}

export type Phase = "ready" | "playing" | "caught" | "dying" | "cleared" | "over";

export interface PacState {
  phase: Phase;
  /** Steps spent in the current phase. */
  phaseSteps: number;
  level: number;
  score: number;
  lives: number;
  extraLifeGiven: boolean;
  dots: Map<string, "dot" | "power">;
  dotsEaten: number;
  hero: Hero;
  chasers: Chaser[];
  mode: ChaserMode;
  /** Steps into the scatter and chase schedule. */
  modeSteps: number;
  /** Steps of fright left. */
  frightSteps: number;
  /** How many chasers eaten on the current pellet (for 200, 400, 800, 1600). */
  eatenThisPellet: number;
  /** Steps left on the bonus fruit, 0 when none is showing. */
  fruitSteps: number;
  fruitsShown: number;
  /** A points number to show briefly where something was eaten. */
  popup: { x: number; y: number; points: number; steps: number } | null;
  /** Steps since a dot was last eaten, to nudge chasers out of the house. */
  sinceLastDot: number;
  /** Events from the last step, for sound effects. */
  events: PacEvent[];
  /** Chasers eaten during the current "caught" freeze, used to hide it. */
  justEaten: number | null;
  /** After the hero is caught, chasers leave the house on a shared dot count instead. */
  afterCatch: boolean;
}

export type PacEvent = "dot" | "power" | "eatChaser" | "fruit" | "caught" | "extraLife" | "cleared" | "start";

// ---------- Level tables ----------

interface LevelSpeeds {
  hero: number;
  heroFright: number;
  chaser: number;
  chaserFright: number;
  tunnel: number;
}

export function speedsFor(level: number): LevelSpeeds {
  if (level === 1) return { hero: 0.8, heroFright: 0.9, chaser: 0.75, chaserFright: 0.5, tunnel: 0.4 };
  if (level <= 4) return { hero: 0.9, heroFright: 0.95, chaser: 0.85, chaserFright: 0.55, tunnel: 0.45 };
  if (level <= 20) return { hero: 1, heroFright: 1, chaser: 0.95, chaserFright: 0.6, tunnel: 0.5 };
  return { hero: 0.9, heroFright: 0.9, chaser: 0.95, chaserFright: 0.6, tunnel: 0.5 };
}

const FRIGHT_SECONDS = [6, 5, 4, 3, 2, 5, 2, 2, 1, 5, 2, 1, 1, 3, 1, 1, 0, 1];
export function frightSteps(level: number): number {
  return (FRIGHT_SECONDS[level - 1] ?? 0) * 60;
}
/** Chasers flash white for this long before the fright ends. */
export const FLASH_STEPS = 120;

/** Scatter and chase lengths in seconds, alternating, starting with scatter. The last chase lasts forever. */
function modeSchedule(level: number): number[] {
  if (level === 1) return [7, 20, 7, 20, 5, 20, 5];
  if (level <= 4) return [7, 20, 7, 20, 5, 1033, 1 / 60];
  return [5, 20, 5, 20, 5, 1037, 1 / 60];
}

function modeAt(level: number, steps: number): ChaserMode {
  let elapsed = 0;
  const schedule = modeSchedule(level);
  for (let i = 0; i < schedule.length; i += 1) {
    elapsed += schedule[i] * 60;
    if (steps < elapsed) return i % 2 === 0 ? "scatter" : "chase";
  }
  return "chase";
}

/** Dots eaten before each chaser leaves the house. */
function dotLimits(level: number, afterCatch: boolean): number[] {
  if (afterCatch) return [0, 7, 17, 32];
  if (level === 1) return [0, 0, 30, 60];
  if (level === 2) return [0, 0, 0, 50];
  return [0, 0, 0, 0];
}

/** The fruit for a level and its points. */
export function fruitFor(level: number): (typeof FRUITS)[number] {
  return FRUITS[Math.min(FRUITS.length - 1, Math.floor((level - 1) / 2))];
}

export const EXTRA_LIFE_AT = 10_000;
const READY_STEPS = 120;
const CAUGHT_FREEZE = 60;
const DYING_STEPS = 90;
const CLEARED_STEPS = 150;
const EAT_FREEZE = 50;

// ---------- Setting up ----------

const centre = (tile: number) => tile * TILE + TILE / 2;
const fromTiles = (point: { x: number; y: number }) => ({ x: point.x * TILE + TILE / 2, y: point.y * TILE + TILE / 2 });

function freshHero(): Hero {
  const start = fromTiles(HERO_START);
  return { x: start.x, y: start.y, dir: "left", wanted: null, moving: false, pause: 0, chew: 0 };
}

function freshChasers(): Chaser[] {
  return CHASER_STARTS.map((start, id) => {
    const at = fromTiles(start);
    return {
      id,
      x: at.x,
      y: at.y,
      dir: id === 0 ? "left" : id === 1 ? "down" : "up",
      state: id === 0 ? "active" : "house",
      dotsSeen: 0,
    };
  });
}

export function newGame(): PacState {
  return {
    phase: "ready",
    phaseSteps: 0,
    level: 1,
    score: 0,
    lives: 3,
    extraLifeGiven: false,
    dots: startingDots(),
    dotsEaten: 0,
    hero: freshHero(),
    chasers: freshChasers(),
    mode: "scatter",
    modeSteps: 0,
    frightSteps: 0,
    eatenThisPellet: 0,
    fruitSteps: 0,
    fruitsShown: 0,
    popup: null,
    sinceLastDot: 0,
    events: ["start"],
    justEaten: null,
    afterCatch: false,
  };
}

/** Puts everyone back at the start, keeping the dots, after the hero is caught. */
function restartBoard(state: PacState): PacState {
  return {
    ...state,
    phase: "ready",
    phaseSteps: 0,
    hero: freshHero(),
    chasers: freshChasers(),
    afterCatch: true,
    mode: "scatter",
    modeSteps: 0,
    frightSteps: 0,
    eatenThisPellet: 0,
    fruitSteps: 0,
    popup: null,
    sinceLastDot: 0,
    justEaten: null,
  };
}

function nextLevel(state: PacState): PacState {
  return {
    ...restartBoard(state),
    level: state.level + 1,
    dots: startingDots(),
    dotsEaten: 0,
    fruitsShown: 0,
    chasers: freshChasers(),
    afterCatch: false,
  };
}

// ---------- Grid helpers ----------

export function tileOf(px: number): number {
  return Math.floor(px / TILE);
}

function wrapX(x: number): number {
  return ((x % MAZE_PX_WIDTH) + MAZE_PX_WIDTH) % MAZE_PX_WIDTH;
}

/** Tiles a chaser may move through outside the house. */
function chaserCanEnter(x: number, y: number): boolean {
  const tile = tileAt(x, y);
  return tile === "dot" || tile === "power" || tile === "floor" || tile === "tunnel";
}

function neighbour(tx: number, ty: number, dir: Dir): [number, number] {
  const [dx, dy] = VECTORS[dir];
  return [tx + dx, ty + dy];
}

/**
 * Moves a character `distance` pixels along the corridors. At each tile
 * centre it passes, `decide` picks the way to go next; returning null
 * means stop there (the hero walking into a wall).
 */
function travel(
  body: { x: number; y: number; dir: Dir },
  distance: number,
  decide: (tx: number, ty: number, current: Dir) => Dir | null,
): { x: number; y: number; dir: Dir; stopped: boolean } {
  let { x, y, dir } = body;
  let left = distance;
  let stopped = false;
  for (let guard = 0; left > 1e-9 && guard < 8; guard += 1) {
    const [dx, dy] = VECTORS[dir];
    const tx = tileOf(x);
    const ty = tileOf(y);
    // Distance to the centre of this tile along the way we face (negative if we are past it).
    let toCentre = dx !== 0 ? (centre(tx) - x) * dx : (centre(ty) - y) * dy;
    if (toCentre < -1e-9) toCentre += TILE;
    if (toCentre > left + 1e-9) {
      x += dx * left;
      y += dy * left;
      left = 0;
      break;
    }
    x += dx * toCentre;
    y += dy * toCentre;
    left -= toCentre;
    // At a tile centre: snap exactly to it and decide.
    x = wrapX(Math.round(x * 1000) / 1000);
    y = Math.round(y * 1000) / 1000;
    const choice = decide(tileOf(x), tileOf(y), dir);
    if (choice === null) {
      stopped = true;
      break;
    }
    dir = choice;
    // Step off the centre so the next loop measures to the following centre.
    const [ndx, ndy] = VECTORS[dir];
    const nudge = Math.min(left, 0.0005);
    x += ndx * nudge;
    y += ndy * nudge;
    left -= nudge;
  }
  return { x: wrapX(x), y, dir, stopped };
}

// ---------- Chaser targets ----------

function distance2(ax: number, ay: number, bx: number, by: number): number {
  return (ax - bx) ** 2 + (ay - by) ** 2;
}

/** Tiles `count` ahead of the hero. Facing up also shifts left, as the original's arithmetic slip does. */
function aheadOfHero(hero: Hero, count: number): [number, number] {
  const [dx, dy] = VECTORS[hero.dir];
  const tx = tileOf(hero.x) + dx * count - (hero.dir === "up" ? count : 0);
  const ty = tileOf(hero.y) + dy * count;
  return [tx, ty];
}

export function chaserTarget(state: PacState, chaser: Chaser): [number, number] {
  if (chaser.state === "eyes") return [Math.floor(HOUSE_EXIT.x), HOUSE_EXIT.y];
  const hx = tileOf(state.hero.x);
  const hy = tileOf(state.hero.y);
  const corner = SCATTER_CORNERS[chaser.id];
  if (state.mode === "scatter" && !isCruiseRed(state, chaser)) return [corner.x, corner.y];
  switch (chaser.id) {
    case 0:
      return [hx, hy];
    case 1:
      return aheadOfHero(state.hero, 4);
    case 2: {
      const [px, py] = aheadOfHero(state.hero, 2);
      const red = state.chasers[0];
      return [px * 2 - tileOf(red.x), py * 2 - tileOf(red.y)];
    }
    default: {
      const far = distance2(tileOf(chaser.x), tileOf(chaser.y), hx, hy) > 64;
      return far ? [hx, hy] : [corner.x, corner.y];
    }
  }
}

/** Late in a board the red chaser speeds up and keeps chasing even in scatter. */
function isCruiseRed(state: PacState, chaser: Chaser): boolean {
  return chaser.id === 0 && state.dots.size <= cruiseDots(state.level);
}

function cruiseDots(level: number): number {
  return level === 1 ? 20 : level === 2 ? 30 : level <= 4 ? 40 : 50;
}

/** The way a chaser picks at a tile centre: never back the way it came, closest to its target, ties broken up, left, down, right. */
function chooseWay(state: PacState, chaser: Chaser, tx: number, ty: number, current: Dir, random: () => number): Dir {
  const options = DIRS.filter((dir) => {
    if (dir === OPPOSITE[current]) return false;
    const [nx, ny] = neighbour(tx, ty, dir);
    return chaserCanEnter(nx, ny);
  });
  if (options.length === 0) return OPPOSITE[current];
  if (chaser.state === "frightened") return options[Math.floor(random() * options.length)];
  const [gx, gy] = chaserTarget(state, chaser);
  let best = options[0];
  let bestDistance = Infinity;
  for (const dir of options) {
    const [nx, ny] = neighbour(tx, ty, dir);
    const d = distance2(nx, ny, gx, gy);
    if (d < bestDistance) {
      bestDistance = d;
      best = dir;
    }
  }
  return best;
}

// ---------- One step ----------

export interface PacInput {
  /** The way the player is pressing, if any. */
  dir: Dir | null;
}

function addScore(state: PacState, points: number, events: PacEvent[]): void {
  state.score += points;
  if (!state.extraLifeGiven && state.score >= EXTRA_LIFE_AT) {
    state.extraLifeGiven = true;
    state.lives += 1;
    events.push("extraLife");
  }
}

function moveHero(state: PacState, input: PacInput): Hero {
  const hero = { ...state.hero };
  if (input.dir) hero.wanted = input.dir;
  if (hero.pause > 0) {
    hero.pause -= 1;
    return hero;
  }
  // Turning round works at any moment.
  if (hero.wanted && hero.wanted === OPPOSITE[hero.dir]) {
    hero.dir = hero.wanted;
    hero.moving = true;
  }
  // Standing still at a wall: start again as soon as an open way is asked for.
  if (!hero.moving && hero.wanted) {
    const [nx, ny] = neighbour(tileOf(hero.x), tileOf(hero.y), hero.wanted);
    if (heroCanEnter(nx, ny)) {
      hero.dir = hero.wanted;
      hero.moving = true;
    }
  }
  if (!hero.moving) return hero;

  // Cornering, as in the arcade: a turn asked for up to 4 pixels before the
  // middle of a junction (or 3 after it) is taken straight away, and the
  // hero cuts the corner diagonally. That is why the hero gains on the
  // chasers round bends.
  if (hero.wanted && hero.wanted !== hero.dir && hero.wanted !== OPPOSITE[hero.dir]) {
    const tx = tileOf(hero.x);
    const ty = tileOf(hero.y);
    const [dx, dy] = VECTORS[hero.dir];
    const ahead = dx !== 0 ? (centre(tx) - hero.x) * dx : (centre(ty) - hero.y) * dy;
    const [nx, ny] = neighbour(tx, ty, hero.wanted);
    if (ahead <= 4 && ahead >= -3 && heroCanEnter(nx, ny)) hero.dir = hero.wanted;
  }

  const speeds = speedsFor(state.level);
  const speed = (state.frightSteps > 0 ? speeds.heroFright : speeds.hero) * FULL_SPEED;

  // While cutting a corner, slide back onto the middle of the corridor as well as moving on.
  const [ax, ay] = VECTORS[hero.dir];
  if (ax !== 0) {
    const off = centre(tileOf(hero.y)) - hero.y;
    if (off !== 0) hero.y += Math.sign(off) * Math.min(Math.abs(off), speed);
  } else if (ay !== 0) {
    const off = centre(tileOf(hero.x)) - hero.x;
    if (off !== 0) hero.x = wrapX(hero.x + Math.sign(off) * Math.min(Math.abs(off), speed));
  }

  const moved = travel(hero, speed, (tx, ty, current) => {
    if (hero.wanted) {
      const [wx, wy] = neighbour(tx, ty, hero.wanted);
      if (heroCanEnter(wx, wy)) return hero.wanted;
    }
    const [nx, ny] = neighbour(tx, ty, current);
    return heroCanEnter(nx, ny) ? current : null;
  });
  hero.x = moved.x;
  hero.y = moved.y;
  hero.dir = moved.dir;
  hero.moving = !moved.stopped;
  if (hero.moving) hero.chew += 1;
  return hero;
}

function chaserSpeed(state: PacState, chaser: Chaser): number {
  const speeds = speedsFor(state.level);
  if (chaser.state === "eyes" || chaser.state === "entering") return 2 * FULL_SPEED;
  if (chaser.state === "house" || chaser.state === "leaving") return 0.5 * FULL_SPEED;
  if (tileAt(tileOf(chaser.x), tileOf(chaser.y)) === "tunnel") return speeds.tunnel * FULL_SPEED;
  if (chaser.state === "frightened") return speeds.chaserFright * FULL_SPEED;
  let speed = speeds.chaser;
  if (isCruiseRed(state, chaser)) speed += 0.05;
  return speed * FULL_SPEED;
}

const exitPx = fromTiles(HOUSE_EXIT);
const housePx = fromTiles(HOUSE_CENTRE);

/** Moves a chaser towards a point in a straight line, for the scripted moves in and out of the house. */
function glide(chaser: Chaser, tx: number, ty: number, speed: number): boolean {
  const dx = tx - chaser.x;
  const dy = ty - chaser.y;
  if (Math.abs(dx) > 0.01) {
    const stepX = Math.sign(dx) * Math.min(Math.abs(dx), speed);
    chaser.x += stepX;
    chaser.dir = dx > 0 ? "right" : "left";
    return false;
  }
  chaser.x = tx;
  if (Math.abs(dy) > 0.01) {
    chaser.y += Math.sign(dy) * Math.min(Math.abs(dy), speed);
    chaser.dir = dy > 0 ? "down" : "up";
    return false;
  }
  chaser.y = ty;
  return true;
}

function moveChaser(state: PacState, source: Chaser, random: () => number): Chaser {
  const chaser = { ...source };
  const speed = chaserSpeed(state, chaser);
  switch (chaser.state) {
    case "house": {
      // Bob up and down while waiting.
      const home = fromTiles(CHASER_STARTS[chaser.id]);
      const top = home.y - 3;
      const bottom = home.y + 3;
      chaser.y += chaser.dir === "up" ? -speed : speed;
      if (chaser.y <= top) chaser.dir = "down";
      if (chaser.y >= bottom) chaser.dir = "up";
      return chaser;
    }
    case "leaving": {
      if (glide(chaser, exitPx.x, chaser.x === exitPx.x ? exitPx.y : housePx.y, speed) && chaser.y === exitPx.y) {
        chaser.state = "active";
        chaser.dir = "left";
      }
      return chaser;
    }
    case "entering": {
      if (glide(chaser, housePx.x, housePx.y, speed)) {
        chaser.state = "leaving";
      }
      return chaser;
    }
    default: {
      if (chaser.state === "eyes" && Math.abs(chaser.x - exitPx.x) <= 4.5 && Math.abs(chaser.y - exitPx.y) <= 4.5) {
        chaser.x = exitPx.x;
        chaser.y = exitPx.y;
        chaser.state = "entering";
        return chaser;
      }
      const moved = travel(chaser, speed, (tx, ty, current) => chooseWay(state, chaser, tx, ty, current, random));
      chaser.x = moved.x;
      chaser.y = moved.y;
      chaser.dir = moved.dir;
      // Eyes heading home may pass the exit mid-tile; check again after moving.
      if (chaser.state === "eyes" && Math.abs(chaser.x - exitPx.x) <= 4.5 && Math.abs(chaser.y - exitPx.y) <= 4.5) {
        chaser.x = exitPx.x;
        chaser.y = exitPx.y;
        chaser.state = "entering";
      }
      return chaser;
    }
  }
}

function reverseAll(chasers: Chaser[]): Chaser[] {
  return chasers.map((chaser) =>
    chaser.state === "active" || chaser.state === "frightened" ? { ...chaser, dir: OPPOSITE[chaser.dir] } : chaser,
  );
}

/** Moves the game forward one step (1/60 of a second). */
export function step(previous: PacState, input: PacInput, random: () => number = Math.random): PacState {
  const state: PacState = { ...previous, phaseSteps: previous.phaseSteps + 1, events: [] };
  const events = state.events;

  if (state.popup) state.popup = state.popup.steps > 1 ? { ...state.popup, steps: state.popup.steps - 1 } : null;

  switch (state.phase) {
    case "over":
      return state;
    case "ready":
      if (input.dir) state.hero = { ...state.hero, wanted: input.dir };
      if (state.phaseSteps >= READY_STEPS) {
        state.phase = "playing";
        state.phaseSteps = 0;
        if (state.hero.wanted) state.hero = { ...state.hero, dir: state.hero.wanted, moving: true };
        else state.hero = { ...state.hero, moving: true };
      }
      return state;
    case "caught":
      // Brief freeze after eating a chaser.
      if (state.phaseSteps >= EAT_FREEZE) {
        state.phase = "playing";
        state.phaseSteps = 0;
        state.justEaten = null;
      }
      return state;
    case "dying":
      if (state.phaseSteps >= CAUGHT_FREEZE + DYING_STEPS) {
        if (state.lives <= 1) return { ...state, lives: 0, phase: "over", phaseSteps: 0 };
        return { ...restartBoard(state), lives: state.lives - 1, events: [] };
      }
      return state;
    case "cleared":
      if (state.phaseSteps >= CLEARED_STEPS) return nextLevel(state);
      return state;
    default:
      break;
  }

  // ---- Modes ----
  if (state.frightSteps > 0) {
    state.frightSteps -= 1;
    if (state.frightSteps === 0) {
      state.chasers = state.chasers.map((chaser) => (chaser.state === "frightened" ? { ...chaser, state: "active" } : chaser));
    }
  } else {
    state.modeSteps += 1;
    const mode = modeAt(state.level, state.modeSteps);
    if (mode !== state.mode) {
      state.mode = mode;
      state.chasers = reverseAll(state.chasers);
    }
  }

  // ---- The hero ----
  state.hero = moveHero(state, input);
  const key = `${tileOf(state.hero.x)},${tileOf(state.hero.y)}`;
  const dot = state.dots.get(key);
  state.sinceLastDot += 1;
  if (dot) {
    const dots = new Map(state.dots);
    dots.delete(key);
    state.dots = dots;
    state.dotsEaten += 1;
    state.sinceLastDot = 0;
    state.chasers = state.chasers.map((chaser) => (chaser.state === "house" ? { ...chaser, dotsSeen: chaser.dotsSeen + 1 } : chaser));
    if (dot === "dot") {
      addScore(state, 10, events);
      events.push("dot");
      state.hero = { ...state.hero, pause: 1 };
    } else {
      addScore(state, 50, events);
      events.push("power");
      state.hero = { ...state.hero, pause: 3 };
      const fright = frightSteps(state.level);
      state.eatenThisPellet = 0;
      state.chasers = reverseAll(state.chasers);
      if (fright > 0) {
        state.frightSteps = fright;
        state.chasers = state.chasers.map((chaser) => (chaser.state === "active" ? { ...chaser, state: "frightened" } : chaser));
      }
    }
    // The fruit appears after 70 and 170 dots.
    if ((state.dotsEaten === 70 || state.dotsEaten === 170) && state.fruitsShown < 2) {
      state.fruitSteps = 60 * (9 + random());
      state.fruitsShown += 1;
    }
    if (state.dots.size === 0) {
      events.push("cleared");
      return { ...state, phase: "cleared", phaseSteps: 0 };
    }
  }

  // ---- Fruit ----
  if (state.fruitSteps > 0) {
    state.fruitSteps -= 1;
    const fruit = fromTiles(FRUIT_TILE);
    if (Math.abs(state.hero.x - fruit.x) < 6 && Math.abs(state.hero.y - fruit.y) < 6) {
      const points = fruitFor(state.level).points;
      addScore(state, points, events);
      events.push("fruit");
      state.popup = { x: fruit.x, y: fruit.y, points, steps: 120 };
      state.fruitSteps = 0;
    }
  }

  // ---- Chasers leaving the house ----
  const limits = dotLimits(state.level, state.afterCatch);
  let released = false;
  state.chasers = state.chasers.map((chaser) => {
    if (chaser.state !== "house" || released) return chaser;
    // One at a time, in order: each leaves when enough dots are eaten or after four seconds without a dot.
    const waitingBefore = state.chasers.some((other) => other.id < chaser.id && other.state === "house");
    if (waitingBefore) return chaser;
    if (chaser.dotsSeen >= limits[chaser.id] || state.sinceLastDot > 240) {
      released = true;
      if (state.sinceLastDot > 240) state.sinceLastDot = 0;
      return { ...chaser, state: "leaving" };
    }
    return chaser;
  });

  // ---- Chasers move ----
  state.chasers = state.chasers.map((chaser) => moveChaser(state, chaser, random));

  // ---- Meeting a chaser ----
  for (const chaser of state.chasers) {
    if (chaser.state !== "active" && chaser.state !== "frightened") continue;
    const close = Math.abs(chaser.x - state.hero.x) < 6 && Math.abs(chaser.y - state.hero.y) < 6;
    if (!close) continue;
    if (chaser.state === "frightened") {
      const points = 200 * 2 ** state.eatenThisPellet;
      state.eatenThisPellet += 1;
      addScore(state, points, events);
      events.push("eatChaser");
      state.popup = { x: chaser.x, y: chaser.y, points, steps: EAT_FREEZE };
      state.chasers = state.chasers.map((other) => (other.id === chaser.id ? { ...other, state: "eyes" } : other));
      state.justEaten = chaser.id;
      return { ...state, phase: "caught", phaseSteps: 0 };
    }
    events.push("caught");
    return { ...state, phase: "dying", phaseSteps: 0, fruitSteps: 0 };
  }
  return state;
}

/** True while frightened chasers should be drawn flashing white. */
export function flashing(state: PacState): boolean {
  return state.frightSteps > 0 && state.frightSteps < FLASH_STEPS && Math.floor(state.frightSteps / 14) % 2 === 0;
}

/** How far through dying the hero is, from 0 to 1, or null if not dying yet. */
export function dyingProgress(state: PacState): number | null {
  if (state.phase !== "dying" || state.phaseSteps < CAUGHT_FREEZE) return null;
  return Math.min(1, (state.phaseSteps - CAUGHT_FREEZE) / DYING_STEPS);
}

export { OPPOSITE, VECTORS, centre };
