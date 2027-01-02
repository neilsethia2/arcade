/**
 * The pinball physics and the rules every table shares, with no drawing.
 * The screen calls `step` 120 times a second; each step moves every ball in
 * 12 small slices so a fast ball can never jump through a wall or flipper.
 *
 * The physics: gravity pulls the ball down the sloping table, walls bounce
 * it back with some speed lost, rubber bounces harder, bumpers and
 * slingshots kick it away, and a flipper hits it with the speed of the part
 * of the flipper it touches, so a shot off the tip is faster than one off
 * the base, like a real machine. Wire ramps carry the ball over the table
 * and let it roll back if it is too slow to climb over the top.
 *
 * What each table's shots are worth beyond the basics, its modes and its
 * lamps live in its rules (rules/*.ts).
 */

import { BALL_RADIUS, DRAIN_Y, FIELD_RIGHT, GATE_TOP, LANE_TOP, LANE_X, PLUNGER_REST, PLUNGER_TRAVEL } from "./tables/common";
import type { FlipperDef, HoleDef, MoverDef, RampDef, TableDef } from "./tables/types";

// ---------- Tuning ----------

export const STEP = 1 / 120;
const SLICES = 12;
const SLICE = STEP / SLICES;
/** How hard the table's slope pulls the ball towards the flippers (units per second per second). */
export const GRAVITY = 25;
const MAX_SPEED = 58;
const ROLLING = 0.018;
/** Below this approach speed a touch is a roll, not a bounce, so a resting ball doesn't jitter. */
const RESTING = 1.0;
const FLIPPER_UP_SPEED = 31;
const FLIPPER_DOWN_SPEED = 17;
const FLIPPER_BOUNCE = 0.55;
const BUMPER_KICK = 15;
const SLING_KICK = 12.5;
const HOLE_PULL = 90;
export const HOLE_SINK_TIME = 0.55;
const HOLE_HOLD_TIME = 1.1;
const LAUNCH_SPEED = 46;
const AUTO_LAUNCH_POWER = 0.82;
const PULL_RATE = 1.15;
/** Wire ramps: how hard the climb slows the ball, the drag of the wires, and the top speed a ball leaves at. */
const RAMP_GRAVITY = 30;
const RAMP_DRAG = 0.8;
const RAMP_EXIT_SPEED = 11;
const DISC_GRIP = 14;
export const BALL_SAVE_TIME = 10;
export const BALLS_PER_GAME = 3;
const SKILL_SHOT_WINDOW = 6;
const STILL_LIMIT = 4;
const TILT_LIMIT = 4.5;
const TILT_WARN = 2.8;

/** Points every table gives for its basic parts. Rules add more on top. */
export const POINTS = {
  bumper: 1_000,
  sling: 110,
  lane: 5_000,
  lanesComplete: 25_000,
  target: 3_000,
  bankComplete: 50_000,
  standup: 5_000,
  spin: 250,
  orbit: 30_000,
  ramp: 40_000,
  hole: 20_000,
  mover: 25_000,
  skillShot: 150_000,
  inlane: 1_000,
  outlane: 10_000,
  extraBall: 100_000,
} as const;

// ---------- Types ----------

export interface Ball {
  id: number;
  x: number;
  y: number;
  /** Height above the playfield (only off the floor on a ramp). */
  z: number;
  vx: number;
  vy: number;
  /** "lane": in the plunger lane. "play": loose on the table. "hole": inside a hole. "ramp": riding a wire ramp. */
  state: "lane" | "play" | "hole" | "ramp";
  hole: string;
  holeTime: number;
  ramp: number;
  /** Distance along the ramp, and speed along it. */
  rampAt: number;
  rampSpeed: number;
  /** Holes ignore this ball until this time (just after spitting it out). */
  ignoreHoleUntil: number;
  stillTime: number;
}

export interface FlipperState {
  def: FlipperDef;
  angle: number;
  speed: number;
  held: boolean;
}

export interface Input {
  left: boolean;
  right: boolean;
  plunger: boolean;
  /** True for one step when the player bumps the table. */
  nudge?: boolean;
}

export type GameEvent =
  | { kind: "flip"; side: "left" | "right" }
  | { kind: "flipperHit"; impact: number }
  | { kind: "wall"; impact: number; rubber: boolean }
  | { kind: "bumper"; index: number }
  | { kind: "sling"; index: number }
  | { kind: "lane"; index: number }
  | { kind: "lanesComplete"; multiplier: number }
  | { kind: "target"; bank: string; index: number }
  | { kind: "bankComplete"; bank: string }
  | { kind: "standup"; id: string }
  | { kind: "spinner"; spins: number }
  | { kind: "orbit" }
  | { kind: "ramp"; id: string }
  | { kind: "rampFail"; id: string }
  | { kind: "mover"; id: string }
  | { kind: "hole"; id: string }
  | { kind: "holeEject"; id: string }
  | { kind: "inlane"; index: number }
  | { kind: "outlane"; index: number }
  | { kind: "kickback"; id: string }
  | { kind: "postUp" }
  | { kind: "skillShot"; value: number }
  | { kind: "lock"; count: number }
  | { kind: "multiball" }
  | { kind: "jackpot"; value: number }
  | { kind: "superJackpot"; value: number }
  | { kind: "extraBallLit" }
  | { kind: "extraBall" }
  | { kind: "award"; name: string; value: number }
  /** Words for the score display, with an optional sound. Higher priority messages aren't cut short by lower ones. */
  | { kind: "show"; lines: string[]; seconds: number; priority: number; flash?: boolean; sound?: string }
  | { kind: "ballSaved" }
  | { kind: "launch"; power: number }
  | { kind: "drain" }
  | { kind: "ballOver"; bonus: number; multiplier: number; tilted: boolean }
  | { kind: "newBall"; number: number; shootAgain: boolean }
  | { kind: "gameOver"; score: number }
  | { kind: "tiltWarning" }
  | { kind: "tilt" }
  | { kind: "ballSearch" };

/** What a shot hit, handed to the table's rules. */
export type Hit =
  | { kind: "bumper"; index: number }
  | { kind: "sling"; index: number }
  | { kind: "target"; bank: string; index: number }
  | { kind: "bank"; bank: string }
  | { kind: "standup"; id: string; index: number }
  | { kind: "standups" }
  | { kind: "rollover"; id: string }
  | { kind: "lanesComplete" }
  | { kind: "spinner"; spins: number }
  | { kind: "orbit" }
  | { kind: "ramp"; id: string }
  | { kind: "mover"; id: string }
  | { kind: "kickback"; id: string }
  | { kind: "disc" };

export interface Status {
  title: string;
  task: string;
  progress: number;
  goal: number;
  /** The second line of the score display between messages. */
  footer: string;
}

/** A table's own rules. */
export interface TableRules {
  start(game: Game): void;
  hit(game: Game, hit: Hit): void;
  /** A ball dropped into a hole. The rules may lock it (lockBall) or start multiball; otherwise it is spat back out. */
  hole(game: Game, id: string, ball: Ball): void;
  /** Whether a hole is open just now (the shark's mouth only opens once it's hooked). */
  holeOpen?(game: Game, id: string): boolean;
  tick(game: Game, dt: number): void;
  ballStarted(game: Game): void;
  ballEnded(game: Game): void;
  multiballEnded?(game: Game): void;
  lamps(game: Game, blink: (rate: number) => number): Record<string, number>;
  status(game: Game): Status;
}

export interface Game {
  table: TableDef;
  rules: TableRules;
  /** The table's own progress (missions, creatures caught...), owned by its rules. */
  state: Record<string, unknown>;
  time: number;
  phase: "play" | "bonus" | "over";
  balls: Ball[];
  nextBallId: number;
  flippers: FlipperState[];
  plunger: { pull: number };
  score: number;
  ballNumber: number;
  extraBalls: number;
  extraBallLit: boolean;
  lanes: boolean[];
  /** For each drop target bank, which targets are down. */
  banks: boolean[][];
  bankReset: number[];
  standups: boolean[];
  multiball: boolean;
  bonusMultiplier: number;
  /** Points collected this ball for the end-of-ball bonus (before the multiplier). */
  bonus: number;
  /** All scoring counts double until this time. */
  doubleUntil: number;
  /** Which kickbacks are lit. */
  kickbacks: boolean[];
  /** The centre post between the flippers is up until this time. */
  postUntil: number;
  ballSaveUntil: number;
  skillLane: number;
  skillUntil: number;
  tilted: boolean;
  tiltMeter: number;
  spinners: Array<{ angle: number; speed: number }>;
  discAngle: number;
  /** When each part was last hit, by name (bumper0, sling1, lane2, target-moon-0, hole-blackHole, ramp-leftRamp...). */
  flashes: Map<string, number>;
  autoLaunches: number;
  autoLaunchTimer: number;
  bonusTimer: number;
  cooldowns: Map<string, number>;
  launchedThisBall: boolean;
  previous: { left: boolean; right: boolean; plunger: boolean };
  events: GameEvent[];
  random: () => number;
}

// ---------- Colliders built from a table ----------

type Role = "wall" | "rubber" | "bumper" | "sling" | "target" | "standup";

interface Segment {
  ax: number;
  ay: number;
  dx: number;
  dy: number;
  length: number;
  nx: number;
  ny: number;
  bounce: number;
  oneWay: boolean;
  role: Role;
  index: number;
  bank: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface Circle {
  x: number;
  y: number;
  r: number;
  bounce: number;
  role: Role;
  index: number;
}

interface RampShape {
  def: RampDef;
  lengths: number[];
  total: number;
}

interface Colliders {
  segments: Segment[];
  circles: Circle[];
  ramps: RampShape[];
}

function segment(ax: number, ay: number, bx: number, by: number, bounce: number, role: Role, index = 0, oneWay = false, bank = -1): Segment {
  const length = Math.hypot(bx - ax, by - ay);
  const dx = (bx - ax) / length;
  const dy = (by - ay) / length;
  const pad = BALL_RADIUS + 0.05;
  return {
    ax, ay, dx, dy, length, nx: -dy, ny: dx, bounce, oneWay, role, index, bank,
    minX: Math.min(ax, bx) - pad, maxX: Math.max(ax, bx) + pad, minY: Math.min(ay, by) - pad, maxY: Math.max(ay, by) + pad,
  };
}

/** A target face as a segment whose left-hand normal points the way the face looks. */
function targetSegment(x: number, y: number, half: number, normalDeg: number, bounce: number, role: Role, index: number, bank = -1): Segment {
  const n = (normalDeg * Math.PI) / 180;
  const dx = Math.sin(n);
  const dy = -Math.cos(n);
  return segment(x - dx * half, y - dy * half, x + dx * half, y + dy * half, bounce, role, index, false, bank);
}

const cache = new WeakMap<TableDef, Colliders>();

export function collidersFor(table: TableDef): Colliders {
  const found = cache.get(table);
  if (found) return found;
  const segments: Segment[] = [];
  const circles: Circle[] = [];
  for (const wall of table.walls) {
    for (let i = 0; i + 1 < wall.points.length; i += 1) {
      const a = wall.points[i];
      const b = wall.points[i + 1];
      segments.push(segment(a.x, a.y, b.x, b.y, wall.bounce, "wall", 0, wall.oneWay ?? false));
    }
  }
  for (const post of table.posts) circles.push({ x: post.x, y: post.y, r: post.r, bounce: post.rubber ? 0.72 : 0.45, role: post.rubber ? "rubber" : "wall", index: 0 });
  table.bumpers.forEach((bumper, index) => circles.push({ x: bumper.x, y: bumper.y, r: bumper.r, bounce: 0.6, role: "bumper", index }));
  table.slings.forEach((sling, index) => {
    const kick = segment(sling.top.x, sling.top.y, sling.foot.x, sling.foot.y, 0.7, "sling", index);
    const facesMiddle = sling.side === "left" ? kick.nx > 0 : kick.nx < 0;
    segments.push(facesMiddle ? kick : segment(sling.foot.x, sling.foot.y, sling.top.x, sling.top.y, 0.7, "sling", index));
    segments.push(segment(sling.top.x, sling.top.y, sling.back.x, sling.back.y, 0.65, "rubber"));
    segments.push(segment(sling.back.x, sling.back.y, sling.foot.x, sling.foot.y, 0.5, "rubber"));
    for (const corner of [sling.top, sling.back, sling.foot]) circles.push({ x: corner.x, y: corner.y, r: 0.09, bounce: 0.7, role: "rubber", index: 0 });
  });
  table.banks.forEach((bank, b) => bank.targets.forEach((target, index) => segments.push(targetSegment(target.x, target.y, target.half, target.normal, 0.35, "target", index, b))));
  table.standups.forEach((standup, index) => segments.push(targetSegment(standup.x, standup.y, standup.half, standup.normal, 0.5, "standup", index)));
  const ramps = table.ramps.map((def) => {
    const lengths = [0];
    for (let i = 1; i < def.path.length; i += 1) lengths.push(lengths[i - 1] + Math.hypot(def.path[i].x - def.path[i - 1].x, def.path[i].y - def.path[i - 1].y));
    return { def, lengths, total: lengths[lengths.length - 1] };
  });
  const built = { segments, circles, ramps };
  cache.set(table, built);
  return built;
}

/** Where along a ramp a ball is: its position, direction of travel and height. */
export function rampPoint(table: TableDef, index: number, at: number) {
  const shape = collidersFor(table).ramps[index];
  const { path } = shape.def;
  const s = Math.min(shape.total, Math.max(0, at));
  let i = 1;
  while (i < path.length - 1 && shape.lengths[i] < s) i += 1;
  const a = path[i - 1];
  const b = path[i];
  const piece = shape.lengths[i] - shape.lengths[i - 1] || 1;
  const f = (s - shape.lengths[i - 1]) / piece;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, dx: (b.x - a.x) / piece, dy: (b.y - a.y) / piece, z: rampHeight(shape, s), total: shape.total };
}

function rampHeight(shape: RampShape, s: number): number {
  const crest = shape.def.crest * shape.total;
  const h = shape.def.height;
  if (s <= crest) return h * Math.sin((Math.PI / 2) * Math.max(0, s / crest));
  return h * Math.cos((Math.PI / 2) * Math.min(1, (s - crest) / (shape.total - crest)));
}

function rampSlope(shape: RampShape, s: number): number {
  const e = 0.02;
  return (rampHeight(shape, s + e) - rampHeight(shape, s - e)) / (2 * e);
}

/** Where a moving toy is now. */
export function moverX(mover: MoverDef, time: number): number {
  const t = (time / mover.period) * Math.PI * 2;
  return mover.from + (mover.to - mover.from) * (0.5 - 0.5 * Math.cos(t));
}

function moverSpeed(mover: MoverDef, time: number): number {
  const t = (time / mover.period) * Math.PI * 2;
  return (mover.to - mover.from) * 0.5 * Math.sin(t) * ((Math.PI * 2) / mover.period);
}

/** Where a hole is now (one riding a toy moves with it). */
export function holeAt(game: Game, hole: HoleDef): { x: number; y: number } {
  if (!hole.rides) return hole;
  const mover = game.table.movers.find((entry) => entry.id === hole.rides);
  return mover ? { x: moverX(mover, game.time), y: hole.y } : hole;
}

// ---------- Setting up ----------

export function laneBall(game: Game): Ball {
  return {
    id: game.nextBallId++,
    x: LANE_X,
    y: PLUNGER_REST + BALL_RADIUS + 0.001,
    z: 0,
    vx: 0,
    vy: 0,
    state: "lane",
    hole: "",
    holeTime: 0,
    ramp: -1,
    rampAt: 0,
    rampSpeed: 0,
    ignoreHoleUntil: 0,
    stillTime: 0,
  };
}

export function newGame(table: TableDef, rules: TableRules, random: () => number = Math.random): Game {
  const game: Game = {
    table,
    rules,
    state: {},
    time: 0,
    phase: "play",
    balls: [],
    nextBallId: 1,
    flippers: table.flippers.map((def) => ({ def, angle: (def.restAngle * Math.PI) / 180, speed: 0, held: false })),
    plunger: { pull: 0 },
    score: 0,
    ballNumber: 1,
    extraBalls: 0,
    extraBallLit: false,
    lanes: table.topLanes.map(() => false),
    banks: table.banks.map((bank) => bank.targets.map(() => false)),
    bankReset: table.banks.map(() => 0),
    standups: table.standups.map(() => false),
    multiball: false,
    bonusMultiplier: 1,
    bonus: 0,
    doubleUntil: 0,
    kickbacks: (table.kickbacks ?? []).map(() => false),
    postUntil: 0,
    ballSaveUntil: 0,
    skillLane: 0,
    skillUntil: 0,
    tilted: false,
    tiltMeter: 0,
    spinners: table.spinners.map(() => ({ angle: 0, speed: 0 })),
    discAngle: 0,
    flashes: new Map(),
    autoLaunches: 0,
    autoLaunchTimer: 0,
    bonusTimer: 0,
    cooldowns: new Map(),
    launchedThisBall: false,
    previous: { left: false, right: false, plunger: false },
    events: [],
    random,
  };
  rules.start(game);
  serveBall(game, false);
  return game;
}

function serveBall(game: Game, shootAgain: boolean) {
  game.balls.push(laneBall(game));
  game.launchedThisBall = false;
  game.skillLane = Math.floor(game.random() * Math.max(1, game.lanes.length));
  game.skillUntil = Infinity;
  game.bonus = 0;
  game.bonusMultiplier = 1;
  game.tilted = false;
  game.tiltMeter = 0;
  game.events.push({ kind: "newBall", number: game.ballNumber, shootAgain });
  game.rules.ballStarted(game);
}

// ---------- Helpers the rules use ----------

/** Adds points (doubled during double scoring), and some to the end-of-ball bonus. Nothing scores while tilted. */
export function award(game: Game, points: number, bonus = 0) {
  if (game.tilted) return;
  game.score += game.time < game.doubleUntil ? points * 2 : points;
  game.bonus += bonus;
}

/** Lights a kickback so the next ball down its outlane is fired back up. */
export function lightKickback(game: Game, index: number) {
  if (index < game.kickbacks.length) game.kickbacks[index] = true;
}

/** Raises the centre post between the flippers for a while (or keeps it up longer). */
export function raisePost(game: Game, seconds: number) {
  if (!game.table.centerPost) return;
  if (game.time >= game.postUntil) game.events.push({ kind: "postUp" });
  game.postUntil = Math.max(game.postUntil, game.time + seconds);
}

export const postUp = (game: Game) => !!game.table.centerPost && game.time < game.postUntil;

/** Puts words on the score display. */
export function show(game: Game, lines: string[], seconds = 2, priority = 2, flash = false, sound?: string) {
  game.events.push({ kind: "show", lines, seconds, priority, flash, sound });
}

export function flash(game: Game, key: string) {
  game.flashes.set(key, game.time);
}

/** Seconds since a part was last hit (a big number if never). */
export function since(game: Game, key: string): number {
  return game.time - (game.flashes.get(key) ?? -99);
}

export function lightExtraBall(game: Game) {
  if (game.extraBallLit) return;
  game.extraBallLit = true;
  game.events.push({ kind: "extraBallLit" });
  show(game, ["EXTRA BALL", "IS LIT"], 2.4, 3);
}

export function collectExtraBall(game: Game): boolean {
  if (!game.extraBallLit || game.tilted) return false;
  game.extraBallLit = false;
  game.extraBalls += 1;
  award(game, POINTS.extraBall);
  game.events.push({ kind: "extraBall" });
  show(game, ["EXTRA BALL"], 2.4, 5, true, "extraLife");
  return true;
}

/** Keeps a ball that fell in a hole and puts a new one on the plunger. */
export function lockBall(game: Game, ball: Ball) {
  game.balls = game.balls.filter((other) => other !== ball);
  game.balls.push(laneBall(game));
}

/**
 * Starts multiball with this many balls in play. A ball sitting in a hole
 * is spat out as usual, another follows it out a second later, and the
 * rest are fired from the plunger.
 */
export function startMultiball(game: Game, total: number, fromHole?: Ball) {
  game.multiball = true;
  game.ballSaveUntil = game.time + BALL_SAVE_TIME;
  game.events.push({ kind: "multiball" });
  let needed = total - game.balls.length - game.autoLaunches;
  if (fromHole && needed > 0) {
    const freed = laneBall(game);
    freed.state = "hole";
    freed.hole = fromHole.hole;
    freed.x = fromHole.x;
    freed.y = fromHole.y;
    freed.holeTime = -1;
    game.balls.push(freed);
    needed -= 1;
  }
  if (needed > 0) {
    game.autoLaunches += needed;
    game.autoLaunchTimer = 0.4;
  }
}

export function ready(game: Game, key: string, gap: number): boolean {
  const until = game.cooldowns.get(key) ?? -1;
  if (game.time < until) return false;
  game.cooldowns.set(key, game.time + gap);
  return true;
}

function endSkillShot(game: Game) {
  game.skillUntil = 0;
}

function report(game: Game, hit: Hit) {
  endSkillShot(game);
  if (!game.tilted) game.rules.hit(game, hit);
}

// ---------- Physics ----------

function bounce(ball: Ball, nx: number, ny: number, depth: number, restitution: number, surfaceVx = 0, surfaceVy = 0): number {
  ball.x += nx * depth;
  ball.y += ny * depth;
  const rvx = ball.vx - surfaceVx;
  const rvy = ball.vy - surfaceVy;
  const approach = rvx * nx + rvy * ny;
  if (approach >= 0) return 0;
  const impact = -approach;
  const tx = rvx - approach * nx;
  const ty = rvy - approach * ny;
  const grip = impact > RESTING ? 0.97 : 1;
  const e = impact > RESTING ? restitution : 0;
  ball.vx = surfaceVx + tx * grip - e * approach * nx;
  ball.vy = surfaceVy + ty * grip - e * approach * ny;
  return impact;
}

function kickOut(ball: Ball, nx: number, ny: number, strength: number) {
  const along = ball.vx * nx + ball.vy * ny;
  const add = Math.max(0, strength - along);
  ball.vx += nx * add;
  ball.vy += ny * add;
}

export function flipperTip(flipper: FlipperState) {
  const { pivot, length } = flipper.def;
  return { x: pivot.x + Math.cos(flipper.angle) * length, y: pivot.y + Math.sin(flipper.angle) * length };
}

function moveFlippers(game: Game, dt: number) {
  for (const flipper of game.flippers) {
    const rest = (flipper.def.restAngle * Math.PI) / 180;
    const up = (flipper.def.upAngle * Math.PI) / 180;
    const raised = flipper.held && !game.tilted;
    const target = raised ? up : rest;
    const speed = (raised ? FLIPPER_UP_SPEED : FLIPPER_DOWN_SPEED) * Math.sign(target - flipper.angle);
    let next = flipper.angle + speed * dt;
    if ((speed > 0 && next > target) || (speed < 0 && next < target)) next = target;
    next = Math.min(Math.max(rest, up), Math.max(Math.min(rest, up), next));
    flipper.speed = (next - flipper.angle) / dt;
    flipper.angle = next;
  }
}

function collideFlipper(game: Game, ball: Ball, flipper: FlipperState, index: number) {
  const { pivot, length, baseRadius, tipRadius } = flipper.def;
  const dirX = Math.cos(flipper.angle);
  const dirY = Math.sin(flipper.angle);
  const rx = ball.x - pivot.x;
  const ry = ball.y - pivot.y;
  if (rx * rx + ry * ry > (length + baseRadius + BALL_RADIUS) ** 2) return;
  const t = Math.min(1, Math.max(0, (rx * dirX + ry * dirY) / length));
  const qx = pivot.x + dirX * length * t;
  const qy = pivot.y + dirY * length * t;
  const radius = baseRadius + (tipRadius - baseRadius) * t;
  let nx = ball.x - qx;
  let ny = ball.y - qy;
  const distance = Math.hypot(nx, ny);
  const overlap = radius + BALL_RADIUS - distance;
  if (overlap <= 0) return;
  if (distance < 1e-6) {
    nx = -dirY;
    ny = dirX;
  } else {
    nx /= distance;
    ny /= distance;
  }
  const cx = qx + nx * radius - pivot.x;
  const cy = qy + ny * radius - pivot.y;
  const impact = bounce(ball, nx, ny, overlap, FLIPPER_BOUNCE, -flipper.speed * cy, flipper.speed * cx);
  if (impact > 4 && ready(game, `flip-hit-${index}`, 0.08)) game.events.push({ kind: "flipperHit", impact });
}

function hitSegment(game: Game, ball: Ball, s: Segment) {
  if (ball.x < s.minX || ball.x > s.maxX || ball.y < s.minY || ball.y > s.maxY) return;
  if (s.role === "target" && game.banks[s.bank][s.index]) return;
  const px = ball.x - s.ax;
  const py = ball.y - s.ay;
  if (s.oneWay && (px * s.nx + py * s.ny < 0 || ball.vx * s.nx + ball.vy * s.ny > 0)) return;
  const t = Math.min(s.length, Math.max(0, px * s.dx + py * s.dy));
  let nx = ball.x - (s.ax + s.dx * t);
  let ny = ball.y - (s.ay + s.dy * t);
  const distance = Math.hypot(nx, ny);
  if (distance >= BALL_RADIUS) return;
  if (distance < 1e-6) {
    nx = s.nx;
    ny = s.ny;
  } else {
    nx /= distance;
    ny /= distance;
  }
  const impact = bounce(ball, nx, ny, BALL_RADIUS - distance, s.bounce);
  switch (s.role) {
    case "sling": {
      const onFace = t > 0.15 && t < s.length - 0.15 && nx * s.nx + ny * s.ny > 0.9;
      if (onFace && impact > 0.6 && !game.tilted && ready(game, `sling-${s.index}`, 0.18)) {
        // A real slingshot never kicks exactly the same way twice.
        const turn = (game.random() - 0.5) * 0.2;
        const kx = s.nx * Math.cos(turn) - s.ny * Math.sin(turn);
        const ky = s.nx * Math.sin(turn) + s.ny * Math.cos(turn);
        kickOut(ball, kx, ky, SLING_KICK * (0.88 + game.random() * 0.2));
        award(game, POINTS.sling, 100);
        flash(game, `sling${s.index}`);
        game.events.push({ kind: "sling", index: s.index });
        report(game, { kind: "sling", index: s.index });
      } else if (impact > 3) game.events.push({ kind: "wall", impact, rubber: true });
      break;
    }
    case "target":
      if (impact > 2.2) dropTarget(game, s.bank, s.index);
      break;
    case "standup":
      if (impact > 1.8 && ready(game, `standup-${s.index}`, 0.3)) hitStandup(game, s.index);
      break;
    default:
      if (impact > 3 && ready(game, "wall-sound", 0.04)) game.events.push({ kind: "wall", impact, rubber: s.role === "rubber" });
  }
}

function hitCircle(game: Game, ball: Ball, c: Circle, surfaceVx = 0, surfaceVy = 0): number {
  let nx = ball.x - c.x;
  let ny = ball.y - c.y;
  const reach = c.r + BALL_RADIUS;
  if (Math.abs(nx) > reach || Math.abs(ny) > reach) return 0;
  const distance = Math.hypot(nx, ny);
  if (distance >= reach) return 0;
  if (distance < 1e-6) {
    nx = 0;
    ny = -1;
  } else {
    nx /= distance;
    ny /= distance;
  }
  const impact = bounce(ball, nx, ny, reach - distance, c.bounce, surfaceVx, surfaceVy);
  if (c.role === "bumper") {
    if (!game.tilted && ready(game, `bumper-${c.index}`, 0.06)) {
      kickOut(ball, nx, ny, BUMPER_KICK);
      award(game, POINTS.bumper, 100);
      flash(game, `bumper${c.index}`);
      game.events.push({ kind: "bumper", index: c.index });
      report(game, { kind: "bumper", index: c.index });
    }
  } else if (impact > 3 && ready(game, "wall-sound", 0.04)) {
    game.events.push({ kind: "wall", impact, rubber: c.role === "rubber" });
  }
  return impact;
}

function collideBalls(game: Game) {
  const live = game.balls.filter((ball) => ball.state === "play" || ball.state === "lane");
  for (let i = 0; i < live.length; i += 1) {
    for (let j = i + 1; j < live.length; j += 1) {
      const a = live[i];
      const b = live[j];
      let nx = b.x - a.x;
      let ny = b.y - a.y;
      const distance = Math.hypot(nx, ny);
      if (distance >= BALL_RADIUS * 2 || distance < 1e-6) continue;
      nx /= distance;
      ny /= distance;
      const overlap = (BALL_RADIUS * 2 - distance) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
      const approach = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (approach >= 0) continue;
      const change = -approach * 0.95;
      a.vx -= nx * change;
      a.vy -= ny * change;
      b.vx += nx * change;
      b.vy += ny * change;
      if (-approach > 3) game.events.push({ kind: "wall", impact: -approach, rubber: false });
    }
  }
}

// ---------- Targets, lanes, holes, ramps, toys ----------

function dropTarget(game: Game, bank: number, index: number) {
  if (game.banks[bank][index] || game.bankReset[bank] > 0) return;
  const id = game.table.banks[bank].id;
  game.banks[bank][index] = true;
  flash(game, `target-${id}-${index}`);
  award(game, POINTS.target, 1_000);
  game.events.push({ kind: "target", bank: id, index });
  report(game, { kind: "target", bank: id, index });
  if (game.banks[bank].every(Boolean)) {
    award(game, POINTS.bankComplete, 5_000);
    game.bankReset[bank] = 1.2;
    game.events.push({ kind: "bankComplete", bank: id });
    report(game, { kind: "bank", bank: id });
  }
}

function hitStandup(game: Game, index: number) {
  const id = game.table.standups[index].id;
  flash(game, `standup-${id}`);
  game.standups[index] = true;
  award(game, POINTS.standup, 1_000);
  game.events.push({ kind: "standup", id });
  report(game, { kind: "standup", id, index });
  if (game.standups.every(Boolean)) {
    game.standups = game.standups.map(() => false);
    report(game, { kind: "standups" });
  }
}

function rollOverLane(game: Game, index: number) {
  flash(game, `lane${index}`);
  if (game.time < game.skillUntil && index === game.skillLane && !game.tilted) {
    award(game, POINTS.skillShot, 10_000);
    game.events.push({ kind: "skillShot", value: POINTS.skillShot });
  }
  award(game, POINTS.lane, 1_000);
  game.lanes[index] = true;
  game.events.push({ kind: "lane", index });
  endSkillShot(game);
  if (game.lanes.every(Boolean)) {
    game.lanes = game.lanes.map(() => false);
    game.bonusMultiplier = Math.min(6, game.bonusMultiplier + 1);
    award(game, POINTS.lanesComplete, 5_000);
    game.events.push({ kind: "lanesComplete", multiplier: game.bonusMultiplier });
    report(game, { kind: "lanesComplete" });
  }
}

function checkSwitches(game: Game, ball: Ball) {
  const table = game.table;
  for (const rollover of table.rollovers) {
    if ((ball.x - rollover.x) ** 2 + (ball.y - rollover.y) ** 2 > rollover.r ** 2) continue;
    if (rollover.direction === 1 && ball.vy <= 3) continue;
    if (rollover.direction === -1 && ball.vy >= 0) continue;
    const lane = table.topLanes.indexOf(rollover.id);
    if (lane >= 0) {
      if (ready(game, `lane-${lane}`, 0.5)) rollOverLane(game, lane);
    } else if (rollover.id === "orbit") {
      if (!ready(game, "orbit", 1)) continue;
      flash(game, "orbit");
      award(game, POINTS.orbit, 5_000);
      game.events.push({ kind: "orbit" });
      report(game, { kind: "orbit" });
    } else if (rollover.id.startsWith("inlane")) {
      if (!ready(game, rollover.id, 0.8)) continue;
      flash(game, rollover.id);
      award(game, POINTS.inlane, 1_000);
      game.events.push({ kind: "inlane", index: Number(rollover.id.slice(-1)) });
      report(game, { kind: "rollover", id: rollover.id });
    } else if (rollover.id.startsWith("outlane")) {
      if (!ready(game, rollover.id, 1)) continue;
      // A lit kickback fires the ball straight back up the lane.
      const kick = (table.kickbacks ?? []).findIndex((def) => def.rollover === rollover.id);
      if (kick >= 0 && game.kickbacks[kick] && !game.tilted) {
        const def = table.kickbacks![kick];
        game.kickbacks[kick] = false;
        ball.x = def.x;
        ball.vx = 0;
        ball.vy = def.speed;
        flash(game, `kickback-${def.id}`);
        award(game, POINTS.outlane, 2_000);
        game.events.push({ kind: "kickback", id: def.id });
        report(game, { kind: "kickback", id: def.id });
        continue;
      }
      flash(game, rollover.id);
      award(game, POINTS.outlane, 2_000);
      game.events.push({ kind: "outlane", index: Number(rollover.id.slice(-1)) });
      report(game, { kind: "rollover", id: rollover.id });
    } else if (ready(game, rollover.id, 0.6)) {
      flash(game, rollover.id);
      report(game, { kind: "rollover", id: rollover.id });
    }
  }
  table.spinners.forEach((spinner, index) => {
    if (ball.x > spinner.left && ball.x < spinner.right && Math.abs(ball.y - spinner.y) < 0.15 && ready(game, `spinner-${index}-${ball.id}`, 0.25)) {
      const spins = Math.max(1, Math.round(Math.abs(ball.vy) * 0.55));
      game.spinners[index].speed = Math.sign(ball.vy || 1) * Math.abs(ball.vy) * 3;
      award(game, POINTS.spin * spins, 20 * spins);
      game.events.push({ kind: "spinner", spins });
      report(game, { kind: "spinner", spins });
    }
  });
}

function checkHoles(game: Game, ball: Ball, dt: number) {
  if (game.time < ball.ignoreHoleUntil) return;
  for (const hole of game.table.holes) {
    if (game.rules.holeOpen && !game.rules.holeOpen(game, hole.id)) continue;
    const at = holeAt(game, hole);
    const dx = at.x - ball.x;
    const dy = at.y - ball.y;
    const distance = Math.hypot(dx, dy);
    if (distance < hole.capture && Math.hypot(ball.vx, ball.vy) < hole.maxSpeed) {
      swallow(game, ball, hole);
      return;
    }
    if (hole.kind === "vortex" && distance < hole.pull) {
      const strength = HOLE_PULL * (1 - distance / hole.pull) ** 1.5;
      ball.vx += (dx / Math.max(distance, 0.05)) * strength * dt;
      ball.vy += (dy / Math.max(distance, 0.05)) * strength * dt;
    }
  }
}

function swallow(game: Game, ball: Ball, hole: HoleDef) {
  const at = holeAt(game, hole);
  ball.state = "hole";
  ball.hole = hole.id;
  ball.holeTime = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.x = at.x;
  ball.y = at.y;
  flash(game, `hole-${hole.id}`);
  endSkillShot(game);
  if (game.tilted) return;
  award(game, POINTS.hole, 5_000);
  game.events.push({ kind: "hole", id: hole.id });
  game.rules.hole(game, hole.id, ball);
}

function updateHole(game: Game, ball: Ball, dt: number) {
  ball.holeTime += dt;
  const hole = game.table.holes.find((entry) => entry.id === ball.hole)!;
  const at = holeAt(game, hole);
  if (ball.holeTime >= 0 && ball.holeTime < HOLE_SINK_TIME) {
    // The ball spirals in while it sinks.
    const turn = ball.holeTime * 18;
    const radius = hole.capture * (1 - ball.holeTime / HOLE_SINK_TIME) * (hole.kind === "vortex" ? 1 : 0.3);
    ball.x = at.x + Math.cos(turn) * radius;
    ball.y = at.y + Math.sin(turn) * radius;
    return;
  }
  ball.x = at.x;
  ball.y = at.y;
  if (ball.holeTime < HOLE_SINK_TIME + HOLE_HOLD_TIME) return;
  const angle = (hole.eject[Math.floor(game.random() * hole.eject.length)] + (game.random() - 0.5) * 14) * (Math.PI / 180);
  const speed = hole.ejectSpeed * (0.92 + game.random() * 0.16);
  ball.state = "play";
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.x = at.x + Math.cos(angle) * (hole.capture + 0.1);
  ball.y = at.y + Math.sin(angle) * (hole.capture + 0.1);
  ball.ignoreHoleUntil = game.time + 0.6;
  game.events.push({ kind: "holeEject", id: hole.id });
}

/** A ball crossing a ramp's mouth while rolling up the table gets on the ramp. */
function checkRampEntry(game: Game, ball: Ball, fromY: number) {
  const ramps = collidersFor(game.table).ramps;
  for (let index = 0; index < ramps.length; index += 1) {
    const [a, b] = ramps[index].def.mouth;
    if (fromY >= a.y || ball.y < a.y || ball.vy < 2) continue;
    if (ball.x < Math.min(a.x, b.x) || ball.x > Math.max(a.x, b.x)) continue;
    const start = rampPoint(game.table, index, 0);
    ball.state = "ramp";
    ball.ramp = index;
    ball.rampAt = 0;
    ball.rampSpeed = Math.max(0, ball.vx * start.dx + ball.vy * start.dy) * 0.95;
    return;
  }
}

function moveOnRamp(game: Game, ball: Ball, dt: number) {
  const shape = collidersFor(game.table).ramps[ball.ramp];
  const here = rampPoint(game.table, ball.ramp, ball.rampAt);
  // Climbing (up the table and up the ramp) slows the ball; coming down speeds it up.
  const accel = -GRAVITY * here.dy - RAMP_GRAVITY * rampSlope(shape, ball.rampAt) - RAMP_DRAG * Math.sign(ball.rampSpeed);
  ball.rampSpeed += accel * dt;
  ball.rampAt += ball.rampSpeed * dt;
  const id = shape.def.id;
  if (ball.rampAt <= 0) {
    // Too slow to get over the top: it rolls back out of the mouth.
    const mouth = rampPoint(game.table, ball.ramp, 0);
    ball.state = "play";
    ball.z = 0;
    ball.x = mouth.x;
    ball.y = mouth.y - 0.35;
    ball.vx = -mouth.dx * Math.abs(ball.rampSpeed) * 0.6;
    ball.vy = -Math.max(2, Math.abs(mouth.dy * ball.rampSpeed) * 0.6);
    ball.ramp = -1;
    game.events.push({ kind: "rampFail", id });
    return;
  }
  if (ball.rampAt >= shape.total) {
    const end = rampPoint(game.table, ball.ramp, shape.total);
    ball.state = "play";
    ball.z = 0;
    ball.x = end.x;
    ball.y = end.y;
    const speed = Math.min(RAMP_EXIT_SPEED, Math.abs(ball.rampSpeed));
    ball.vx = end.dx * speed;
    ball.vy = end.dy * speed;
    ball.ramp = -1;
    flash(game, `ramp-${id}`);
    award(game, POINTS.ramp, 5_000);
    game.events.push({ kind: "ramp", id });
    report(game, { kind: "ramp", id });
    return;
  }
  const now = rampPoint(game.table, ball.ramp, ball.rampAt);
  ball.vx = now.dx * ball.rampSpeed;
  ball.vy = now.dy * ball.rampSpeed;
  ball.x = now.x;
  ball.y = now.y;
  ball.z = now.z;
}

function spinDiscs(game: Game, ball: Ball, dt: number) {
  for (const disc of game.table.discs) {
    const rx = ball.x - disc.x;
    const ry = ball.y - disc.y;
    if (rx * rx + ry * ry > disc.r * disc.r) continue;
    // The spinning plate drags the ball round with it.
    const w = disc.spin * Math.PI * 2;
    ball.vx += (-w * ry - ball.vx) * DISC_GRIP * dt;
    ball.vy += (w * rx - ball.vy) * DISC_GRIP * dt;
    if (ready(game, `disc-${ball.id}`, 1)) {
      award(game, 500, 100);
      flash(game, "disc");
      report(game, { kind: "disc" });
    }
  }
}

function hitMovers(game: Game, ball: Ball) {
  for (const mover of game.table.movers) {
    const x = moverX(mover, game.time);
    const impact = hitCircle(game, ball, { x, y: mover.y, r: mover.r, bounce: 0.55, role: "wall", index: 0 }, moverSpeed(mover, game.time), 0);
    if (impact > 2.5 && ready(game, `mover-${mover.id}`, 0.4)) {
      flash(game, `mover-${mover.id}`);
      award(game, POINTS.mover, 2_000);
      game.events.push({ kind: "mover", id: mover.id });
      report(game, { kind: "mover", id: mover.id });
    }
  }
}

// ---------- The plunger ----------

export function plungerTop(game: Game) {
  return PLUNGER_REST - PLUNGER_TRAVEL * game.plunger.pull;
}

export function inLane(ball: Ball) {
  return ball.x > FIELD_RIGHT && ball.y < LANE_TOP && ball.state !== "ramp";
}

function fire(game: Game, power: number) {
  const top = plungerTop(game);
  for (const ball of game.balls) {
    if (ball.state === "hole" || !inLane(ball)) continue;
    if (ball.y - BALL_RADIUS - top < 0.12) {
      // Every plunge is a touch different, like a real spring.
      ball.vy = LAUNCH_SPEED * power * (1 + (game.random() - 0.5) * 0.03);
      ball.vx = 0;
      game.events.push({ kind: "launch", power });
    }
  }
}

// ---------- The step ----------

function moveBall(game: Game, ball: Ball, dt: number) {
  if (ball.state === "hole") {
    updateHole(game, ball, dt);
    return;
  }
  if (ball.state === "ramp") {
    moveOnRamp(game, ball, dt);
    return;
  }
  ball.vy -= GRAVITY * dt;
  const damping = 1 - ROLLING * dt;
  ball.vx *= damping;
  ball.vy *= damping;
  if (ball.state === "play") {
    checkHoles(game, ball, dt);
    if (ball.state !== "play") return;
    spinDiscs(game, ball, dt);
  }
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > MAX_SPEED) {
    ball.vx *= MAX_SPEED / speed;
    ball.vy *= MAX_SPEED / speed;
  }
  const fromY = ball.y;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.state === "play") {
    checkRampEntry(game, ball, fromY);
    if (ball.state !== "play") return;
  }

  const { segments, circles } = collidersFor(game.table);
  for (const s of segments) hitSegment(game, ball, s);
  for (const c of circles) hitCircle(game, ball, c);
  const post = game.table.centerPost;
  if (post && game.time < game.postUntil) hitCircle(game, ball, { x: post.x, y: post.y, r: post.r, bounce: 0.6, role: "rubber", index: 0 });
  hitMovers(game, ball);
  game.flippers.forEach((flipper, index) => collideFlipper(game, ball, flipper, index));

  if (inLane(ball)) {
    ball.state = "lane";
    const top = plungerTop(game);
    if (ball.y - BALL_RADIUS < top) {
      ball.y = top + BALL_RADIUS;
      if (ball.vy < 0) ball.vy = -ball.vy * 0.15;
      if (Math.abs(ball.vy) < 0.5) ball.vy = 0;
    }
  } else if (ball.state === "lane" && ball.y > GATE_TOP) {
    ball.state = "play";
    if (!game.launchedThisBall) {
      game.launchedThisBall = true;
      game.ballSaveUntil = game.time + BALL_SAVE_TIME;
      game.skillUntil = game.time + SKILL_SHOT_WINDOW;
    }
  } else if (ball.state === "lane" && ball.x < FIELD_RIGHT) {
    ball.state = "play";
  }
}

function checkStuck(game: Game, ball: Ball, dt: number) {
  if (ball.state !== "play") {
    ball.stillTime = 0;
    return;
  }
  // A ball cradled on a raised flipper is not stuck, but one lying still anywhere else is.
  const cradled = game.flippers.some((flipper) => flipper.held && Math.hypot(ball.x - flipper.def.pivot.x, ball.y - flipper.def.pivot.y) < flipper.def.length + 0.6);
  if (Math.hypot(ball.vx, ball.vy) < 0.6 && !cradled) ball.stillTime += dt;
  else ball.stillTime = 0;
  if (ball.stillTime > STILL_LIMIT) {
    ball.stillTime = 0;
    const angle = (game.random() * 0.8 + 0.1) * Math.PI;
    ball.vx = Math.cos(angle) * 7;
    ball.vy = Math.sin(angle) * 7;
    game.events.push({ kind: "ballSearch" });
  }
}

function drainBalls(game: Game) {
  const drained = game.balls.filter((ball) => ball.state === "play" && ball.y < DRAIN_Y);
  if (drained.length === 0) return;
  game.balls = game.balls.filter((ball) => !drained.includes(ball));
  for (let i = 0; i < drained.length; i += 1) game.events.push({ kind: "drain" });
  const remaining = game.balls.length + game.autoLaunches;
  if (game.time < game.ballSaveUntil && !game.tilted) {
    game.autoLaunches += drained.length;
    game.events.push({ kind: "ballSaved" });
    show(game, ["BALL SAVED"], 2, 4, true);
    return;
  }
  if (game.multiball && remaining <= 1) {
    game.multiball = false;
    game.rules.multiballEnded?.(game);
  }
  if (remaining === 0) endBall(game);
}

function endBall(game: Game) {
  const bonus = game.tilted ? 0 : game.bonus * game.bonusMultiplier;
  game.score += bonus;
  game.events.push({ kind: "ballOver", bonus, multiplier: game.bonusMultiplier, tilted: game.tilted });
  game.phase = "bonus";
  game.bonusTimer = 2.6;
  game.multiball = false;
  game.doubleUntil = 0;
  game.rules.ballEnded(game);
}

function nextBall(game: Game) {
  if (game.extraBalls > 0) {
    game.extraBalls -= 1;
    game.phase = "play";
    serveBall(game, true);
    return;
  }
  if (game.ballNumber >= BALLS_PER_GAME) {
    game.phase = "over";
    game.events.push({ kind: "gameOver", score: game.score });
    return;
  }
  game.ballNumber += 1;
  game.phase = "play";
  serveBall(game, false);
}

/** Moves the game on by one step (1/120 of a second). */
export function step(game: Game, input: Input): Game {
  game.events = [];
  const previous = game.previous;
  game.time += STEP;
  game.discAngle += (game.table.discs[0]?.spin ?? 0) * Math.PI * 2 * STEP;

  if (game.phase === "over") return game;
  if (game.phase === "bonus") {
    game.bonusTimer -= STEP;
    game.flippers.forEach((flipper) => (flipper.held = false));
    moveFlippers(game, STEP);
    if (game.bonusTimer <= 0) nextBall(game);
    game.previous = { left: input.left, right: input.right, plunger: input.plunger };
    return game;
  }

  // Flippers, and the lit top lanes shifting along with each flip (the classic lane change).
  for (const flipper of game.flippers) flipper.held = flipper.def.button === "left" ? input.left : input.right;
  if (!game.tilted) {
    const n = game.lanes.length;
    if (input.left && !previous.left) {
      game.events.push({ kind: "flip", side: "left" });
      if (n > 1) game.lanes = game.lanes.map((_, i) => game.lanes[(i + 1) % n]);
    }
    if (input.right && !previous.right) {
      game.events.push({ kind: "flip", side: "right" });
      if (n > 1) game.lanes = game.lanes.map((_, i) => game.lanes[(i + n - 1) % n]);
    }
  }

  if (input.plunger) game.plunger.pull = Math.min(1, game.plunger.pull + PULL_RATE * STEP);
  else if (previous.plunger && game.plunger.pull > 0.05) {
    fire(game, game.plunger.pull);
    game.plunger.pull = 0;
  } else game.plunger.pull = 0;

  if (game.autoLaunches > 0) {
    game.autoLaunchTimer -= STEP;
    const laneFree = !game.balls.some((ball) => ball.state !== "hole" && inLane(ball) && ball.y < PLUNGER_REST + 1.5);
    if (game.autoLaunchTimer <= 0 && laneFree) {
      const ball = laneBall(game);
      ball.vy = LAUNCH_SPEED * AUTO_LAUNCH_POWER;
      game.balls.push(ball);
      game.autoLaunches -= 1;
      game.autoLaunchTimer = 0.9;
      game.events.push({ kind: "launch", power: AUTO_LAUNCH_POWER });
    }
  }

  // Bumping the table: it shoves the balls, but bump too often and the machine tilts.
  if (input.nudge && !game.tilted) {
    for (const ball of game.balls) {
      if (ball.state !== "play") continue;
      ball.vx += (game.random() - 0.5) * 3;
      ball.vy += 2.4;
    }
    game.tiltMeter += 1;
    if (game.tiltMeter > TILT_LIMIT) {
      game.tilted = true;
      game.events.push({ kind: "tilt" });
      show(game, ["TILT"], 4, 8, true);
    } else if (game.tiltMeter > TILT_WARN) {
      game.events.push({ kind: "tiltWarning" });
      show(game, ["DANGER"], 1.2, 6, true);
    }
  }
  game.tiltMeter = Math.max(0, game.tiltMeter - STEP * 0.5);

  for (let slice = 0; slice < SLICES; slice += 1) {
    moveFlippers(game, SLICE);
    for (const ball of game.balls.slice()) moveBall(game, ball, SLICE);
    if (game.balls.length > 1) collideBalls(game);
  }
  for (const ball of game.balls) {
    if (ball.state === "play") checkSwitches(game, ball);
    checkStuck(game, ball, STEP);
  }
  drainBalls(game);

  game.bankReset.forEach((left, bank) => {
    if (left <= 0) return;
    game.bankReset[bank] = left - STEP;
    if (game.bankReset[bank] <= 0) game.banks[bank] = game.banks[bank].map(() => false);
  });
  for (const spinner of game.spinners) {
    spinner.angle += spinner.speed * STEP;
    spinner.speed *= 1 - 1.6 * STEP;
  }
  if (!game.tilted) game.rules.tick(game, STEP);

  game.previous = { left: input.left, right: input.right, plunger: input.plunger };
  return game;
}

export function ballsInPlay(game: Game): number {
  return game.balls.length;
}
