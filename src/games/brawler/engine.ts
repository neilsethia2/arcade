/**
 * Street Brawler: a one-on-one fighting game in the style of the 1991
 * arcade classic, no drawing. Best of three rounds, 99 seconds each.
 *
 * Four attack buttons (light and heavy punch, light and heavy kick), which
 * do different things standing, crouching and in the air. Hold away from
 * your opponent to block: standing blocks high and middle attacks but not
 * sweeps and low kicks, crouching blocks low ones but not jumping attacks.
 * Specials do a little damage even through a block. Hits stun, so quick
 * attacks can be chained into combos (each extra hit in a combo does a bit
 * less). Sweeps, uppercuts and hits in mid-air knock the victim down.
 *
 * Units: the stage is STAGE wide; y is height above the floor. 60 frames a
 * second.
 */

import { FIGHTERS, type FighterDef, type Special } from "./fighters";

export const STAGE = 1000;
export const ROUND_TIME = 99;
export const GRAVITY = 0.8;
const WALL = 40;
const BODY = 26;
const FPS = 60;
/** The furthest apart the fighters can be (the width the camera shows, less a margin). */
export const MAX_GAP = 540;

export type Button = "lp" | "hp" | "lk" | "hk";
export interface Input {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  lp: boolean;
  hp: boolean;
  lk: boolean;
  hk: boolean;
  /** Used by the computer player to do a special move directly. */
  special?: Special | null;
}

export const NO_INPUT: Input = { up: false, down: false, left: false, right: false, lp: false, hp: false, lk: false, hk: false };

export type MoveId =
  | "lp" | "hp" | "lk" | "hk"
  | "clp" | "chp" | "clk" | "chk"
  | "jlp" | "jhp" | "jlk" | "jhk"
  | Special;

export interface MoveDef {
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  /** Hit box, in front of the fighter: from x0 to x1 ahead, y0 to y1 above the floor (or above the fighter's feet in the air). */
  box: [number, number, number, number];
  hitstun: number;
  blockstun: number;
  push: number;
  low?: boolean;
  overhead?: boolean;
  knockdown?: boolean;
  /** Hits more than once, every this many frames. */
  every?: number;
  chip?: number;
}

export const MOVES: Record<MoveId, MoveDef> = {
  lp: { startup: 4, active: 3, recovery: 7, damage: 30, box: [10, 62, 100, 128], hitstun: 17, blockstun: 10, push: 4 },
  hp: { startup: 7, active: 4, recovery: 16, damage: 80, box: [10, 74, 96, 132], hitstun: 20, blockstun: 14, push: 7 },
  lk: { startup: 5, active: 3, recovery: 9, damage: 40, box: [10, 74, 56, 96], hitstun: 17, blockstun: 11, push: 5 },
  hk: { startup: 9, active: 4, recovery: 20, damage: 95, box: [16, 86, 84, 128], hitstun: 21, blockstun: 15, push: 9 },
  clp: { startup: 4, active: 3, recovery: 7, damage: 25, box: [10, 58, 50, 78], hitstun: 16, blockstun: 9, push: 3 },
  chp: { startup: 6, active: 5, recovery: 17, damage: 75, box: [4, 58, 70, 150], hitstun: 20, blockstun: 13, push: 6 },
  clk: { startup: 5, active: 3, recovery: 9, damage: 30, box: [10, 74, 0, 26], hitstun: 16, blockstun: 10, push: 4, low: true },
  chk: { startup: 8, active: 4, recovery: 24, damage: 80, box: [10, 92, 0, 24], hitstun: 24, blockstun: 14, push: 6, low: true, knockdown: true },
  jlp: { startup: 4, active: 10, recovery: 4, damage: 45, box: [6, 56, 50, 100], hitstun: 15, blockstun: 11, push: 4, overhead: true },
  jhp: { startup: 6, active: 8, recovery: 6, damage: 85, box: [6, 66, 40, 104], hitstun: 20, blockstun: 14, push: 6, overhead: true },
  jlk: { startup: 4, active: 12, recovery: 4, damage: 50, box: [6, 60, 20, 70], hitstun: 15, blockstun: 11, push: 4, overhead: true },
  jhk: { startup: 6, active: 8, recovery: 6, damage: 95, box: [10, 76, 14, 72], hitstun: 21, blockstun: 15, push: 7, overhead: true },
  blast: { startup: 13, active: 1, recovery: 30, damage: 0, box: [0, 0, 0, 0], hitstun: 0, blockstun: 0, push: 0 },
  rising: { startup: 3, active: 14, recovery: 24, damage: 120, box: [-6, 54, 50, 190], hitstun: 30, blockstun: 18, push: 6, knockdown: true, chip: 12 },
  cyclone: { startup: 8, active: 32, recovery: 14, damage: 45, box: [-40, 70, 60, 110], hitstun: 16, blockstun: 12, push: 5, every: 10, chip: 6 },
  rush: { startup: 7, active: 22, recovery: 18, damage: 110, box: [0, 50, 20, 130], hitstun: 26, blockstun: 16, push: 14, knockdown: true, chip: 12 },
  shock: { startup: 4, active: 40, recovery: 16, damage: 30, box: [-20, 74, 10, 160], hitstun: 14, blockstun: 10, push: 3, every: 10, chip: 5 },
};

export type State = "idle" | "walk" | "crouch" | "jump" | "attack" | "hitstun" | "blockstun" | "knockdown" | "ko" | "win";

export interface Fighter {
  def: FighterDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  health: number;
  state: State;
  move: MoveId | null;
  frame: number;
  /** Frames left stunned (hit, block or knocked down). */
  stun: number;
  crouching: boolean;
  blocking: boolean;
  /** Hits this move has landed, for moves that hit more than once. */
  hits: number;
  invincible: number;
  /** Hits taken in a row without recovering: later hits in a combo do less. */
  combo: number;
  /** Recent directions (numpad style, relative to facing), newest last. */
  history: number[];
  last: Input;
  /** Frames holding back, for charge moves, and how long a charged rush stays ready after letting go. */
  charge: number;
  ready: number;
  /** Frames since each recent punch press, for the lightning. */
  punches: number[];
  wins: number;
  /** The last hit landed, for the drawing (spark position and strength). */
  spark: { x: number; y: number; big: boolean; blocked: boolean; t: number } | null;
}

export interface Projectile {
  owner: 0 | 1;
  x: number;
  y: number;
  vx: number;
  colour: string;
  life: number;
}

export interface BrawlState {
  fighters: [Fighter, Fighter];
  projectiles: Projectile[];
  round: number;
  /** Frames left in the round. */
  clock: number;
  /** Frames of freeze when a hit lands, for weight. */
  hitstop: number;
  phase: "intro" | "fight" | "roundOver" | "matchOver";
  /** Frames the current phase has run. */
  timer: number;
  roundWinner: 0 | 1 | null;
  matchWinner: 0 | 1 | null;
  perfect: boolean;
}

export type BrawlEvent =
  | { kind: "hit"; by: 0 | 1; damage: number; big: boolean; special: boolean }
  | { kind: "block"; by: 0 | 1 }
  | { kind: "whiff"; by: 0 | 1 }
  | { kind: "special"; by: 0 | 1; move: Special }
  | { kind: "knockdown"; who: 0 | 1 }
  | { kind: "ko"; winner: 0 | 1 }
  | { kind: "timeOver"; winner: 0 | 1 | null }
  | { kind: "roundStart"; round: number }
  | { kind: "fight" }
  | { kind: "matchOver"; winner: 0 | 1 };

function makeFighter(def: FighterDef, x: number, facing: 1 | -1, wins = 0): Fighter {
  return { def, x, y: 0, vx: 0, vy: 0, facing, health: def.health, state: "idle", move: null, frame: 0, stun: 0, crouching: false, blocking: false, hits: 0, invincible: 0, combo: 0, history: [], last: { ...NO_INPUT }, charge: 0, ready: 0, punches: [], wins, spark: null };
}

export function newMatch(a: FighterDef = FIGHTERS[0], b: FighterDef = FIGHTERS[1]): BrawlState {
  return {
    fighters: [makeFighter(a, STAGE / 2 - 160, 1), makeFighter(b, STAGE / 2 + 160, -1)],
    projectiles: [],
    round: 1,
    clock: ROUND_TIME * FPS,
    hitstop: 0,
    phase: "intro",
    timer: 0,
    roundWinner: null,
    matchWinner: null,
    perfect: false,
  };
}

function nextRound(state: BrawlState) {
  const [a, b] = state.fighters;
  state.fighters = [makeFighter(a.def, STAGE / 2 - 160, 1, a.wins), makeFighter(b.def, STAGE / 2 + 160, -1, b.wins)];
  state.projectiles = [];
  state.round += 1;
  state.clock = ROUND_TIME * FPS;
  state.phase = "intro";
  state.timer = 0;
  state.roundWinner = null;
  state.perfect = false;
}

/** The fighter's hurt box: where they can be hit. */
export function hurtBox(f: Fighter) {
  const tall = 150 * f.def.height;
  if (f.state === "knockdown" || f.state === "ko") return { x0: f.x - 60, x1: f.x + 60, y0: 0, y1: 30 };
  const top = f.crouching ? tall * 0.62 : tall;
  return { x0: f.x - BODY * f.def.height, x1: f.x + BODY * f.def.height, y0: f.y, y1: f.y + top };
}

/** The hit box of the move a fighter is doing, if it's in its active frames. */
export function hitBox(f: Fighter) {
  if (f.state !== "attack" || !f.move) return null;
  const move = MOVES[f.move];
  if (f.frame < move.startup || f.frame >= move.startup + move.active || f.move === "blast") return null;
  const reach = f.def.reach * f.def.height;
  const [a, b, y0, y1] = move.box;
  const near = f.x + f.facing * a * reach;
  const far = f.x + f.facing * b * reach;
  return { x0: Math.min(near, far), x1: Math.max(near, far), y0: f.y + y0 * f.def.height, y1: f.y + y1 * f.def.height };
}

const overlap = (a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** The direction held as a numpad digit, as seen by a fighter facing `facing` (6 is forward). */
export function directionOf(input: Input, facing: 1 | -1): number {
  const forward = facing > 0 ? input.right : input.left;
  const back = facing > 0 ? input.left : input.right;
  const h = forward && !back ? 1 : back && !forward ? -1 : 0;
  const v = input.up ? 1 : input.down ? -1 : 0;
  return 5 + h + v * 3;
}

/** Whether a sequence of directions was made recently, in order. */
function made(history: number[], sequence: number[], within = 18): boolean {
  let at = sequence.length - 1;
  for (let i = history.length - 1; i >= Math.max(0, history.length - within) && at >= 0; i -= 1) {
    if (history[i] === sequence[at]) at -= 1;
  }
  return at < 0;
}

function startMove(state: BrawlState, index: 0 | 1, move: MoveId, events: BrawlEvent[]) {
  const f = state.fighters[index];
  f.state = "attack";
  f.move = move;
  f.frame = 0;
  f.hits = 0;
  f.crouching = move.startsWith("c");
  if (move === "rising") {
    f.invincible = 9;
    f.vy = 14.5;
    f.vx = f.facing * 2.5;
  }
  if (move === "blast" || move === "rising" || move === "cyclone" || move === "rush" || move === "shock") events.push({ kind: "special", by: index, move });
}

function pressed(f: Fighter, input: Input, button: Button) {
  return input[button] && !f.last[button];
}

/** Reads the controls and starts whatever the fighter should do this frame. */
function control(state: BrawlState, index: 0 | 1, input: Input, events: BrawlEvent[]) {
  const f = state.fighters[index];
  const other = state.fighters[index === 0 ? 1 : 0];
  const dir = directionOf(input, f.facing);
  f.history.push(dir);
  if (f.history.length > 30) f.history.shift();
  if (f.ready > 0) f.ready -= 1;
  if (dir === 4 || dir === 1 || dir === 7) f.charge += 1;
  else {
    if (f.charge >= 30) f.ready = 14;
    f.charge = 0;
  }
  f.punches = f.punches.map((t) => t + 1).filter((t) => t < 30);
  if (pressed(f, input, "lp") || pressed(f, input, "hp")) f.punches.push(0);

  const busy = f.state === "attack" || f.state === "hitstun" || f.state === "blockstun" || f.state === "knockdown" || f.state === "ko" || f.state === "win";
  const grounded = f.y <= 0;
  f.blocking = false;
  if (busy) return;

  // Specials first: the computer asks for them by name; people make the motions.
  const punch = pressed(f, input, "lp") || pressed(f, input, "hp");
  const kick = pressed(f, input, "lk") || pressed(f, input, "hk");
  let special: Special | null = input.special ?? null;
  if (!special && grounded) {
    const has = (s: Special) => f.def.specials.includes(s);
    if (punch && has("rising") && made(f.history, [6, 2, 3])) special = "rising";
    else if (punch && has("blast") && made(f.history, [2, 3, 6])) special = "blast";
    else if (kick && has("cyclone") && made(f.history, [2, 1, 4])) special = "cyclone";
    else if (punch && has("rush") && f.ready > 0 && (dir === 6 || dir === 3 || dir === 9)) special = "rush";
    else if (punch && has("shock") && f.punches.length >= 3) special = "shock";
  }
  if (special && f.def.specials.includes(special) && grounded) {
    if (special === "blast" && state.projectiles.some((p) => p.owner === index)) special = null;
    if (special) {
      startMove(state, index, special, events);
      f.punches = [];
      return;
    }
  }

  if (!grounded) {
    // In the air: one attack per jump.
    const button = (["lp", "hp", "lk", "hk"] as Button[]).find((b) => pressed(f, input, b));
    if (button && f.state === "jump") {
      f.state = "attack";
      f.move = `j${button}` as MoveId;
      f.frame = 0;
      f.hits = 0;
    }
    return;
  }

  const button = (["hp", "hk", "lp", "lk"] as Button[]).find((b) => pressed(f, input, b));
  if (button) {
    startMove(state, index, (input.down ? `c${button}` : button) as MoveId, events);
    return;
  }

  // Moving, crouching, jumping; holding back blocks.
  const away = other.x > f.x ? input.left : input.right;
  f.blocking = away;
  f.crouching = input.down;
  if (input.up) {
    f.state = "jump";
    f.vy = 15;
    f.vx = (input.right ? 1 : input.left ? -1 : 0) * 4.4 * f.def.speed;
    f.crouching = false;
    return;
  }
  if (input.down) {
    f.state = "crouch";
    f.vx = 0;
    return;
  }
  const h = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (h) {
    f.state = "walk";
    const forward = h === f.facing;
    f.vx = h * (forward ? 3.3 : 2.6) * f.def.speed;
  } else {
    f.state = "idle";
    f.vx = 0;
  }
}

function applyHit(state: BrawlState, attacker: 0 | 1, move: MoveDef, moveId: MoveId | "blast", hitX: number, hitY: number, events: BrawlEvent[]) {
  const a = state.fighters[attacker];
  const d = state.fighters[attacker === 0 ? 1 : 0];
  const defender = (attacker === 0 ? 1 : 0) as 0 | 1;
  const special = ["blast", "rising", "cyclone", "rush", "shock"].includes(moveId);
  // Blocking: held back, on the ground, and the right height.
  const canBlock = (d.blocking || (d.state === "blockstun")) && d.y <= 0 && (d.state === "idle" || d.state === "walk" || d.state === "crouch" || d.state === "blockstun");
  const blocked = canBlock && !(move.low && !d.crouching) && !(move.overhead && d.crouching);
  const push = move.push * (a.x < d.x ? 1 : -1);
  if (blocked) {
    d.state = "blockstun";
    d.stun = move.blockstun;
    d.vx = push * 0.9;
    const chip = (move.chip ?? (special ? 15 : 0)) * a.def.power;
    d.health = Math.max(1, d.health - chip);
    state.hitstop = 5;
    d.spark = { x: hitX, y: hitY, big: false, blocked: true, t: 0 };
    events.push({ kind: "block", by: attacker });
    return;
  }
  const scale = Math.max(0.5, 1 - d.combo * 0.12);
  const damage = Math.round(move.damage * a.def.power * scale * (moveId === "blast" ? 1 : 1));
  d.health = Math.max(0, d.health - damage);
  d.combo += 1;
  const airborne = d.y > 0;
  const down = move.knockdown || airborne || d.health <= 0;
  if (down) {
    d.state = "knockdown";
    d.stun = 60;
    d.vy = Math.max(d.vy, 7);
    d.vx = push * 0.7;
    d.move = null;
    events.push({ kind: "knockdown", who: defender });
  } else {
    d.state = "hitstun";
    d.stun = move.hitstun;
    d.vx = push;
    d.move = null;
  }
  d.crouching = d.crouching && !down;
  state.hitstop = damage >= 80 ? 9 : 6;
  d.spark = { x: hitX, y: hitY, big: damage >= 80, blocked: false, t: 0 };
  events.push({ kind: "hit", by: attacker, damage, big: damage >= 80, special });
}

function faceEachOther(state: BrawlState) {
  const [a, b] = state.fighters;
  for (const f of [a, b]) {
    const other = f === a ? b : a;
    if (f.y <= 0 && (f.state === "idle" || f.state === "walk" || f.state === "crouch")) f.facing = other.x > f.x ? 1 : -1;
  }
}

/** One frame (1/60 s). */
export function step(state: BrawlState, inputs: [Input, Input]): BrawlEvent[] {
  const events: BrawlEvent[] = [];
  state.timer += 1;
  if (state.phase === "intro") {
    if (state.timer === 1) events.push({ kind: "roundStart", round: state.round });
    if (state.timer === 90) {
      state.phase = "fight";
      state.timer = 0;
      events.push({ kind: "fight" });
    }
    state.fighters.forEach((f, i) => (f.last = { ...inputs[i] }));
    return events;
  }
  if (state.phase === "matchOver") return events;
  if (state.hitstop > 0) {
    state.hitstop -= 1;
    return events;
  }

  const fighting = state.phase === "fight";
  if (fighting) {
    state.clock -= 1;
    control(state, 0, inputs[0], events);
    control(state, 1, inputs[1], events);
  }

  for (const [i, f] of state.fighters.entries()) {
    const index = i as 0 | 1;
    if (f.spark) f.spark.t += 1;
    if (f.invincible > 0) f.invincible -= 1;
    // Stuns wear off.
    if (f.state === "hitstun" || f.state === "blockstun") {
      f.stun -= 1;
      f.vx *= 0.82;
      if (f.stun <= 0) f.state = "idle";
    } else if (f.state === "knockdown") {
      if (f.y <= 0) {
        f.vx *= 0.85;
        f.stun -= 1;
        if (f.stun <= 0) {
          if (f.health <= 0) f.state = "ko";
          else {
            f.state = "idle";
            f.invincible = 20;
          }
        }
      }
    } else if (f.state === "attack" && f.move) {
      const move = MOVES[f.move];
      f.frame += 1;
      if (f.move === "cyclone" && f.frame >= move.startup && f.frame < move.startup + move.active) {
        f.vx = f.facing * 4.6 * f.def.speed;
        f.y = Math.max(f.y, 26);
        f.vy = 0;
      }
      if (f.move === "rush" && f.frame >= move.startup && f.frame < move.startup + move.active) f.vx = f.facing * 9 * f.def.speed;
      if (f.move === "blast" && f.frame === move.startup) {
        state.projectiles.push({ owner: index, x: f.x + f.facing * 60, y: 95 * f.def.height, vx: f.facing * 7, colour: f.def.energy, life: 160 });
      }
      const inAir = f.move.startsWith("j");
      const total = move.startup + move.active + move.recovery;
      if (!inAir && f.move !== "rising" && (f.move !== "cyclone" || f.frame >= move.startup + move.active)) {
        if (f.move !== "rush" && f.move !== "cyclone") f.vx = 0;
        else if (f.frame >= move.startup + move.active) f.vx *= 0.8;
      }
      if (f.move === "cyclone" && f.frame === move.startup + move.active) f.vy = -2;
      if (!inAir && f.move !== "rising" && f.frame >= total) {
        f.state = f.crouching ? "crouch" : "idle";
        f.move = null;
      }
      if (f.move === "rising" && f.y <= 0 && f.frame > move.startup + 4) {
        // Lands, then a long, punishable recovery.
        if (f.frame >= total) {
          f.state = "idle";
          f.move = null;
        }
      }
    }

    // Movement and gravity.
    f.x += f.vx;
    if (f.y > 0 || f.vy > 0) {
      f.vy -= GRAVITY;
      f.y += f.vy;
      if (f.y <= 0) {
        f.y = 0;
        f.vy = 0;
        if (f.state === "jump" || (f.state === "attack" && f.move?.startsWith("j"))) {
          f.state = "idle";
          f.move = null;
          f.vx = 0;
        }
        if (f.state === "attack" && f.move === "cyclone") f.vy = 0;
      }
    }
    f.x = Math.max(WALL, Math.min(STAGE - WALL, f.x));
    if (f.state === "idle" || f.state === "walk" || f.state === "crouch") f.combo = 0;
  }

  // The camera can only show so much: the fighters can't get further apart than that.
  const [a, b] = state.fighters;
  if (Math.abs(a.x - b.x) > MAX_GAP) {
    const mid = (a.x + b.x) / 2;
    const side = a.x < b.x ? 1 : -1;
    a.x = mid - (side * MAX_GAP) / 2;
    b.x = mid + (side * MAX_GAP) / 2;
  }
  // Bodies don't pass through each other on the ground.
  const gap = BODY * (a.def.height + b.def.height);
  if (Math.abs(a.x - b.x) < gap && a.y < 100 && b.y < 100 && a.state !== "knockdown" && b.state !== "knockdown") {
    const push = (gap - Math.abs(a.x - b.x)) / 2;
    const dir = a.x < b.x ? -1 : a.x > b.x ? 1 : a.facing > 0 ? -1 : 1;
    a.x = Math.max(WALL, Math.min(STAGE - WALL, a.x + dir * push));
    b.x = Math.max(WALL, Math.min(STAGE - WALL, b.x - dir * push));
  }

  // Attacks connecting.
  if (fighting) {
    for (const index of [0, 1] as const) {
      const f = state.fighters[index];
      const d = state.fighters[index === 0 ? 1 : 0];
      const box = hitBox(f);
      if (!box || !f.move || d.invincible > 0 || d.state === "knockdown" || d.state === "ko") continue;
      const move = MOVES[f.move];
      const activeFrame = f.frame - move.startup;
      const canHit = move.every ? f.hits < Math.ceil(move.active / move.every) && activeFrame >= f.hits * move.every : f.hits === 0;
      if (!canHit) continue;
      const hurt = hurtBox(d);
      if (!overlap(box, hurt)) continue;
      f.hits += 1;
      applyHit(state, index, move, f.move, (Math.max(box.x0, hurt.x0) + Math.min(box.x1, hurt.x1)) / 2, (Math.max(box.y0, hurt.y0) + Math.min(box.y1, hurt.y1)) / 2, events);
    }
    // Energy blasts.
    state.projectiles = state.projectiles.filter((p) => {
      p.x += p.vx;
      p.life -= 1;
      const target = state.fighters[p.owner === 0 ? 1 : 0];
      const hurt = hurtBox(target);
      if (target.invincible <= 0 && target.state !== "knockdown" && target.state !== "ko" && p.x + 18 > hurt.x0 && p.x - 18 < hurt.x1 && p.y + 14 > hurt.y0 && p.y - 14 < hurt.y1) {
        applyHit(state, p.owner, { ...MOVES.rising, damage: 90, knockdown: false, hitstun: 22, blockstun: 16, push: 8, chip: 15, low: false, overhead: false }, "blast", p.x, p.y, events);
        return false;
      }
      // Two blasts meeting cancel out.
      const clash = state.projectiles.find((q) => q !== p && q.owner !== p.owner && Math.abs(q.x - p.x) < 24);
      if (clash) {
        clash.life = 0;
        return false;
      }
      return p.life > 0 && p.x > -40 && p.x < STAGE + 40;
    });
  }

  faceEachOther(state);
  state.fighters.forEach((f, i) => (f.last = { ...inputs[i] }));

  // The round ends on a knockout or when the clock runs out.
  if (state.phase === "fight") {
    const koed = state.fighters.findIndex((f) => f.health <= 0);
    if (koed >= 0 || state.clock <= 0) {
      let winner: 0 | 1 | null;
      if (koed >= 0) winner = (koed === 0 ? 1 : 0) as 0 | 1;
      else winner = a.health === b.health ? null : a.health > b.health ? 0 : 1;
      state.phase = "roundOver";
      state.timer = 0;
      state.roundWinner = winner;
      if (winner !== null) {
        state.fighters[winner].wins += 1;
        state.perfect = state.fighters[winner].health === state.fighters[winner].def.health;
      }
      events.push(koed >= 0 ? { kind: "ko", winner: winner as 0 | 1 } : { kind: "timeOver", winner });
    }
  } else if (state.phase === "roundOver") {
    if (state.timer === 100 && state.roundWinner !== null) {
      const w = state.fighters[state.roundWinner];
      if (w.state !== "knockdown") w.state = "win";
    }
    if (state.timer >= 200) {
      const champion = state.fighters.findIndex((f) => f.wins >= 2);
      if (champion >= 0 || state.round >= 5) {
        state.phase = "matchOver";
        state.matchWinner = (champion >= 0 ? champion : a.wins >= b.wins ? 0 : 1) as 0 | 1;
        events.push({ kind: "matchOver", winner: state.matchWinner });
      } else nextRound(state);
    }
  }
  return events;
}

export { FIGHTERS };
