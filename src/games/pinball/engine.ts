/**
 * Pinball Galaxy's rules and ball physics, with no drawing. The screen calls
 * `step` 120 times a second; each step moves every ball in 12 small slices
 * so a fast ball can never jump through a wall or a flipper.
 *
 * The physics: gravity pulls the ball down the sloping table, walls bounce
 * it back with some of its speed lost, rubber bounces it back harder,
 * bumpers and slingshots kick it away, and a flipper hits it with the speed
 * of the part of the flipper it touches, so a shot off the tip is faster than
 * one off the base, exactly like a real machine.
 */

import {
  BALL_RADIUS,
  BLACK_HOLE,
  BUMPERS,
  DRAIN_Y,
  DROP_TARGETS,
  DROP_TARGET_HALF,
  FLIPPERS,
  INLANES,
  LANE_TOP,
  LANE_X,
  FIELD_RIGHT,
  GATE_TOP,
  ORBIT_SWITCH,
  OUTLANES,
  PLUNGER_REST,
  PLUNGER_TRAVEL,
  POSTS,
  SLINGS,
  SPINNER,
  STANDUPS,
  STANDUP_HALF,
  TOP_LANES,
  WALLS,
  type FlipperDef,
} from "./table";

// ---------- Tuning ----------

export const STEP = 1 / 120;
const SLICES = 12;
const SLICE = STEP / SLICES;
/** How hard the table's slope pulls the ball towards the flippers (units per second per second). */
export const GRAVITY = 25;
const MAX_SPEED = 58;
/** Rolling resistance: the ball loses this share of its speed per second. */
const ROLLING = 0.018;
/** Below this approach speed a touch is a roll, not a bounce, so a resting ball doesn't jitter. */
const RESTING = 1.0;
const FLIPPER_UP_SPEED = 31;
const FLIPPER_DOWN_SPEED = 17;
const FLIPPER_BOUNCE = 0.55;
const BUMPER_KICK = 15;
const SLING_KICK = 12.5;
const HOLE_PULL = 90;
const HOLE_SWALLOW_SPEED = 12;
const HOLE_SINK_TIME = 0.55;
const HOLE_HOLD_TIME = 1.1;
const LAUNCH_SPEED = 46;
const AUTO_LAUNCH_POWER = 0.82;
const PULL_RATE = 1.15;
export const BALL_SAVE_TIME = 10;
export const BALLS_PER_GAME = 3;
const SKILL_SHOT_WINDOW = 6;
const STILL_LIMIT = 4;
const TILT_LIMIT = 4.5;
const TILT_WARN = 2.8;
export const SUPER_SPINNER_TIME = 20;

// ---------- Scoring ----------

export const POINTS = {
  bumper: 1_000,
  sling: 110,
  lane: 5_000,
  lanesComplete: 25_000,
  target: 3_000,
  bankComplete: 50_000,
  standup: 5_000,
  comets: 50_000,
  spin: 250,
  superSpin: 2_500,
  orbit: 30_000,
  hole: 20_000,
  lock: 75_000,
  jackpot: 250_000,
  superJackpot: 1_000_000,
  skillShot: 150_000,
  inlane: 1_000,
  outlane: 10_000,
  extraBall: 100_000,
  galaxyMaster: 5_000_000,
} as const;

/** The six planets to visit. Each is a short goal; finishing one lights the next (chosen at random). */
export const MISSIONS = [
  { id: "mercury", name: "Mercury Run", goal: 3, task: "Shoot the orbit" },
  { id: "asteroids", name: "Asteroid Field", goal: 25, task: "Hit the bumpers" },
  { id: "moon", name: "Moon Landing", goal: 2, task: "Clear the drop targets" },
  { id: "flare", name: "Solar Flare", goal: 2, task: "Light all top lanes" },
  { id: "comet", name: "Comet Chase", goal: 40, task: "Spin the spinner" },
  { id: "dive", name: "Black Hole Dive", goal: 2, task: "Sink the black hole" },
] as const;
export type MissionId = (typeof MISSIONS)[number]["id"];

// ---------- Types ----------

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** "lane": in the plunger lane. "play": loose on the table. "hole": inside the black hole. */
  state: "lane" | "play" | "hole";
  holeTime: number;
  /** The hole ignores this ball until this time (just after spitting it out). */
  ignoreHoleUntil: number;
  stillTime: number;
  /** Which way the ball is spinning as it rolls, for drawing. */
  spin: number;
}

export interface FlipperState {
  def: FlipperDef;
  /** Current angle in radians. */
  angle: number;
  /** Turning speed in radians per second (positive is anticlockwise). */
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
  | { kind: "target"; index: number }
  | { kind: "bankComplete" }
  | { kind: "standup"; index: number }
  | { kind: "comets" }
  | { kind: "spinner"; spins: number }
  | { kind: "orbit" }
  | { kind: "hole" }
  | { kind: "holeEject" }
  | { kind: "lock"; count: number }
  | { kind: "multiball" }
  | { kind: "jackpot"; value: number }
  | { kind: "superJackpot"; value: number }
  | { kind: "skillShot"; value: number }
  | { kind: "missionStart"; id: MissionId }
  | { kind: "missionDone"; id: MissionId; value: number }
  | { kind: "galaxyMaster"; value: number }
  | { kind: "extraBallLit" }
  | { kind: "extraBall" }
  | { kind: "ballSaved" }
  | { kind: "inlane"; index: number }
  | { kind: "outlane"; index: number }
  | { kind: "launch"; power: number }
  | { kind: "drain" }
  | { kind: "ballOver"; bonus: number; multiplier: number; tilted: boolean }
  | { kind: "newBall"; number: number; shootAgain: boolean }
  | { kind: "gameOver"; score: number }
  | { kind: "tiltWarning" }
  | { kind: "tilt" }
  | { kind: "ballSearch" };

export interface Game {
  time: number;
  phase: "play" | "bonus" | "over";
  balls: Ball[];
  nextBallId: number;
  flippers: FlipperState[];
  plunger: { pull: number; held: boolean };
  score: number;
  ballNumber: number;
  extraBalls: number;
  lanes: boolean[];
  targets: boolean[];
  /** Counts down after all three drop targets fall, then they pop back up. */
  bankReset: number;
  standups: boolean[];
  lockLit: boolean;
  locks: number;
  multiball: boolean;
  bonusMultiplier: number;
  /** Points collected this ball for the end-of-ball bonus (before the multiplier). */
  bonus: number;
  mission: MissionId;
  missionProgress: number;
  missionsDone: MissionId[];
  extraBallLit: boolean;
  ballSaveUntil: number;
  skillLane: number;
  skillUntil: number;
  tilted: boolean;
  tiltMeter: number;
  superSpinnerUntil: number;
  spinner: { angle: number; speed: number };
  /** When each bumper, sling, lane and target was last hit (for flashing lights). */
  flash: { bumpers: number[]; slings: number[]; lanes: number[]; targets: number[]; standups: number[]; hole: number; orbit: number };
  /** Balls waiting to be fired automatically into play (ball saves and multiball). */
  autoLaunches: number;
  autoLaunchTimer: number;
  /** The bonus count-down pause between balls. */
  bonusTimer: number;
  /** Every switch's "not again until" time, so one roll over a switch counts once. */
  cooldowns: Map<string, number>;
  /** Whether the ball in the lane has been launched yet this ball (ball save starts then). */
  launchedThisBall: boolean;
  previous: { left: boolean; right: boolean; plunger: boolean };
  events: GameEvent[];
  /** Tests switch off the random bits they are not about. */
  random: () => number;
}

// ---------- Colliders built from the table ----------

type Role = "wall" | "rubber" | "bumper" | "sling" | "target" | "standup" | "plunger";

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  dx: number;
  dy: number;
  length: number;
  /** The left-hand normal (looking from a to b). */
  nx: number;
  ny: number;
  bounce: number;
  oneWay: boolean;
  role: Role;
  index: number;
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

function segment(ax: number, ay: number, bx: number, by: number, bounce: number, role: Role, index = 0, oneWay = false): Segment {
  const length = Math.hypot(bx - ax, by - ay);
  const dx = (bx - ax) / length;
  const dy = (by - ay) / length;
  const pad = BALL_RADIUS + 0.05;
  return {
    ax, ay, bx, by, dx, dy, length, nx: -dy, ny: dx, bounce, oneWay, role, index,
    minX: Math.min(ax, bx) - pad, maxX: Math.max(ax, bx) + pad, minY: Math.min(ay, by) - pad, maxY: Math.max(ay, by) + pad,
  };
}

const SEGMENTS: Segment[] = [];
const CIRCLES: Circle[] = [];

for (const wall of WALLS) {
  for (let i = 0; i + 1 < wall.points.length; i += 1) {
    const a = wall.points[i];
    const b = wall.points[i + 1];
    SEGMENTS.push(segment(a.x, a.y, b.x, b.y, wall.bounce, "wall", 0, wall.oneWay ?? false));
  }
}
for (const post of POSTS) CIRCLES.push({ x: post.x, y: post.y, r: post.r, bounce: post.rubber ? 0.72 : 0.45, role: post.rubber ? "rubber" : "wall", index: 0 });
BUMPERS.forEach((bumper, index) => CIRCLES.push({ x: bumper.x, y: bumper.y, r: bumper.r, bounce: 0.6, role: "bumper", index }));
SLINGS.forEach((sling, index) => {
  // The kicking face, oriented so its normal points out towards the middle of the table.
  const kick = segment(sling.top.x, sling.top.y, sling.foot.x, sling.foot.y, 0.7, "sling", index);
  const facesMiddle = sling.side === "left" ? kick.nx > 0 : kick.nx < 0;
  SEGMENTS.push(facesMiddle ? kick : segment(sling.foot.x, sling.foot.y, sling.top.x, sling.top.y, 0.7, "sling", index));
  SEGMENTS.push(segment(sling.top.x, sling.top.y, sling.back.x, sling.back.y, 0.65, "rubber"));
  SEGMENTS.push(segment(sling.back.x, sling.back.y, sling.foot.x, sling.foot.y, 0.5, "rubber"));
  // Round rubber corners.
  for (const corner of [sling.top, sling.back, sling.foot]) CIRCLES.push({ x: corner.x, y: corner.y, r: 0.09, bounce: 0.7, role: "rubber", index: 0 });
});
DROP_TARGETS.forEach((target, index) => {
  SEGMENTS.push(segment(target.x, target.y - DROP_TARGET_HALF, target.x, target.y + DROP_TARGET_HALF, 0.35, "target", index));
});
STANDUPS.forEach((target, index) => {
  SEGMENTS.push(segment(target.x, target.y + STANDUP_HALF, target.x, target.y - STANDUP_HALF, 0.5, "standup", index));
});

// ---------- Setting up ----------

function newFlippers(): FlipperState[] {
  return FLIPPERS.map((def) => ({ def, angle: (def.restAngle * Math.PI) / 180, speed: 0, held: false }));
}

function laneBall(id: number): Ball {
  return {
    id,
    x: LANE_X,
    y: PLUNGER_REST + BALL_RADIUS + 0.001,
    vx: 0,
    vy: 0,
    state: "lane",
    holeTime: 0,
    ignoreHoleUntil: 0,
    stillTime: 0,
    spin: 0,
  };
}

export function newGame(random: () => number = Math.random): Game {
  const game: Game = {
    time: 0,
    phase: "play",
    balls: [],
    nextBallId: 1,
    flippers: newFlippers(),
    plunger: { pull: 0, held: false },
    score: 0,
    ballNumber: 1,
    extraBalls: 0,
    lanes: [false, false, false],
    targets: [false, false, false],
    bankReset: 0,
    standups: [false, false],
    lockLit: false,
    locks: 0,
    multiball: false,
    bonusMultiplier: 1,
    bonus: 0,
    mission: MISSIONS[Math.floor(random() * MISSIONS.length)].id,
    missionProgress: 0,
    missionsDone: [],
    extraBallLit: false,
    ballSaveUntil: 0,
    skillLane: 0,
    skillUntil: 0,
    tilted: false,
    tiltMeter: 0,
    superSpinnerUntil: 0,
    spinner: { angle: 0, speed: 0 },
    flash: { bumpers: [-9, -9, -9], slings: [-9, -9], lanes: [-9, -9, -9], targets: [-9, -9, -9], standups: [-9, -9], hole: -9, orbit: -9 },
    autoLaunches: 0,
    autoLaunchTimer: 0,
    bonusTimer: 0,
    cooldowns: new Map(),
    launchedThisBall: false,
    previous: { left: false, right: false, plunger: false },
    events: [],
    random,
  };
  serveBall(game, false);
  game.events.push({ kind: "missionStart", id: game.mission });
  return game;
}

/** Puts a new ball on the plunger for the player to launch. */
function serveBall(game: Game, shootAgain: boolean) {
  game.balls.push(laneBall(game.nextBallId++));
  game.launchedThisBall = false;
  game.skillLane = Math.floor(game.random() * 3);
  game.skillUntil = Infinity;
  game.bonus = 0;
  game.bonusMultiplier = 1;
  game.tilted = false;
  game.tiltMeter = 0;
  game.events.push({ kind: "newBall", number: game.ballNumber, shootAgain });
}

// ---------- Scoring helpers ----------

function award(game: Game, points: number, bonus = 0) {
  if (game.tilted) return;
  game.score += points;
  game.bonus += bonus;
}

function ready(game: Game, key: string, gap: number): boolean {
  const until = game.cooldowns.get(key) ?? -1;
  if (game.time < until) return false;
  game.cooldowns.set(key, game.time + gap);
  return true;
}

function endSkillShot(game: Game) {
  game.skillUntil = 0;
}

function advanceMission(game: Game, id: MissionId, amount = 1) {
  if (game.tilted || game.mission !== id) return;
  const mission = MISSIONS.find((entry) => entry.id === id)!;
  game.missionProgress += amount;
  if (game.missionProgress < mission.goal) return;
  game.missionsDone.push(id);
  const value = 250_000 * game.missionsDone.length;
  award(game, value, 25_000);
  game.events.push({ kind: "missionDone", id, value });
  if (game.missionsDone.length === 3 && !game.extraBallLit) {
    game.extraBallLit = true;
    game.events.push({ kind: "extraBallLit" });
  }
  let left = MISSIONS.filter((entry) => !game.missionsDone.includes(entry.id));
  if (left.length === 0) {
    award(game, POINTS.galaxyMaster);
    game.events.push({ kind: "galaxyMaster", value: POINTS.galaxyMaster });
    game.missionsDone = [];
    left = MISSIONS.filter((entry) => entry.id !== id);
  }
  game.mission = left[Math.floor(game.random() * left.length)].id;
  game.missionProgress = 0;
  game.events.push({ kind: "missionStart", id: game.mission });
}

// ---------- Physics ----------

/** Pushes a ball out of a surface and bounces it. Returns how hard it hit (approach speed). */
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
  // A real hit loses a little sideways speed to friction; a gentle roll along a wall keeps it all.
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

function flipperTip(flipper: FlipperState) {
  const { pivot, length } = flipper.def;
  return { x: pivot.x + Math.cos(flipper.angle) * length, y: pivot.y + Math.sin(flipper.angle) * length };
}

function moveFlippers(game: Game, dt: number) {
  for (const flipper of game.flippers) {
    const { restAngle, upAngle } = flipper.def;
    const rest = (restAngle * Math.PI) / 180;
    const up = (upAngle * Math.PI) / 180;
    const target = flipper.held && !game.tilted ? up : rest;
    const speed = (flipper.held && !game.tilted ? FLIPPER_UP_SPEED : FLIPPER_DOWN_SPEED) * Math.sign(target - flipper.angle);
    let next = flipper.angle + speed * dt;
    // Stop exactly at the end of the swing.
    const low = Math.min(rest, up);
    const high = Math.max(rest, up);
    if ((speed > 0 && next > target) || (speed < 0 && next < target)) next = target;
    next = Math.min(high, Math.max(low, next));
    flipper.speed = (next - flipper.angle) / dt;
    flipper.angle = next;
  }
}

function collideFlipper(game: Game, ball: Ball, flipper: FlipperState) {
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
  // The speed of the flipper's surface where the ball touches it.
  const cx = qx + nx * radius - pivot.x;
  const cy = qy + ny * radius - pivot.y;
  const svx = -flipper.speed * cy;
  const svy = flipper.speed * cx;
  const impact = bounce(ball, nx, ny, overlap, FLIPPER_BOUNCE, svx, svy);
  if (impact > 4 && ready(game, `flip-hit-${flipper.def.side}`, 0.08)) game.events.push({ kind: "flipperHit", impact });
}

function hitSegment(game: Game, ball: Ball, s: Segment) {
  if (ball.x < s.minX || ball.x > s.maxX || ball.y < s.minY || ball.y > s.maxY) return;
  if (s.role === "target" && game.targets[s.index]) return;
  const px = ball.x - s.ax;
  const py = ball.y - s.ay;
  // A one-way wall only stops a ball that is on its front and moving into it.
  if (s.oneWay && (px * s.nx + py * s.ny < 0 || ball.vx * s.nx + ball.vy * s.ny > 0)) return;
  const t = Math.min(s.length, Math.max(0, px * s.dx + py * s.dy));
  const qx = s.ax + s.dx * t;
  const qy = s.ay + s.dy * t;
  let nx = ball.x - qx;
  let ny = ball.y - qy;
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
      // Only the flat face kicks, not its rounded ends.
      const onFace = t > 0.15 && t < s.length - 0.15 && nx * s.nx + ny * s.ny > 0.9;
      if (onFace && impact > 0.6 && !game.tilted && ready(game, `sling-${s.index}`, 0.18)) {
        // A real slingshot never kicks exactly the same way twice.
        const turn = (game.random() - 0.5) * 0.2;
        const kx = s.nx * Math.cos(turn) - s.ny * Math.sin(turn);
        const ky = s.nx * Math.sin(turn) + s.ny * Math.cos(turn);
        kickOut(ball, kx, ky, SLING_KICK * (0.88 + game.random() * 0.2));
        award(game, POINTS.sling, 100);
        game.flash.slings[s.index] = game.time;
        game.events.push({ kind: "sling", index: s.index });
        endSkillShot(game);
      } else if (impact > 3) game.events.push({ kind: "wall", impact, rubber: true });
      break;
    }
    case "target":
      if (impact > 2.2) dropTarget(game, s.index);
      break;
    case "standup":
      if (impact > 1.8 && ready(game, `standup-${s.index}`, 0.3)) hitStandup(game, s.index);
      break;
    default:
      if (impact > 3 && ready(game, "wall-sound", 0.04)) game.events.push({ kind: "wall", impact, rubber: s.role === "rubber" });
  }
}

function hitCircle(game: Game, ball: Ball, c: Circle) {
  let nx = ball.x - c.x;
  let ny = ball.y - c.y;
  const reach = c.r + BALL_RADIUS;
  if (Math.abs(nx) > reach || Math.abs(ny) > reach) return;
  const distance = Math.hypot(nx, ny);
  if (distance >= reach) return;
  if (distance < 1e-6) {
    nx = 0;
    ny = 1;
  } else {
    nx /= distance;
    ny /= distance;
  }
  const impact = bounce(ball, nx, ny, reach - distance, c.bounce);
  if (c.role === "bumper") {
    if (!game.tilted && ready(game, `bumper-${c.index}`, 0.06)) {
      kickOut(ball, nx, ny, BUMPER_KICK);
      {
        award(game, POINTS.bumper, 100);
        game.flash.bumpers[c.index] = game.time;
        game.events.push({ kind: "bumper", index: c.index });
        advanceMission(game, "asteroids");
        endSkillShot(game);
      }
    }
  } else if (impact > 3 && ready(game, "wall-sound", 0.04)) {
    game.events.push({ kind: "wall", impact, rubber: c.role === "rubber" });
  }
}

function collideBalls(game: Game) {
  const live = game.balls.filter((ball) => ball.state !== "hole");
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

// ---------- Targets, lanes and the black hole ----------

function dropTarget(game: Game, index: number) {
  if (game.targets[index] || game.bankReset > 0) return;
  game.targets[index] = true;
  game.flash.targets[index] = game.time;
  award(game, POINTS.target, 1_000);
  game.events.push({ kind: "target", index });
  endSkillShot(game);
  if (game.targets.every(Boolean)) {
    award(game, POINTS.bankComplete, 5_000);
    game.bankReset = 1.2;
    game.events.push({ kind: "bankComplete" });
    advanceMission(game, "moon");
    if (!game.multiball && !game.lockLit) game.lockLit = true;
  }
}

function hitStandup(game: Game, index: number) {
  game.flash.standups[index] = game.time;
  game.standups[index] = true;
  award(game, POINTS.standup, 1_000);
  game.events.push({ kind: "standup", index });
  endSkillShot(game);
  if (game.standups.every(Boolean)) {
    game.standups = [false, false];
    award(game, POINTS.comets, 5_000);
    game.superSpinnerUntil = game.time + SUPER_SPINNER_TIME;
    game.events.push({ kind: "comets" });
  }
}

function rollOverLane(game: Game, index: number) {
  game.flash.lanes[index] = game.time;
  if (game.time < game.skillUntil && index === game.skillLane) {
    award(game, POINTS.skillShot, 10_000);
    game.events.push({ kind: "skillShot", value: POINTS.skillShot });
  }
  endSkillShot(game);
  award(game, POINTS.lane, 1_000);
  game.lanes[index] = true;
  game.events.push({ kind: "lane", index });
  if (game.lanes.every(Boolean)) {
    game.lanes = [false, false, false];
    game.bonusMultiplier = Math.min(6, game.bonusMultiplier + 1);
    award(game, POINTS.lanesComplete, 5_000);
    game.events.push({ kind: "lanesComplete", multiplier: game.bonusMultiplier });
    advanceMission(game, "flare");
  }
}

/** Rollover switches, the spinner and the orbit. */
function checkSwitches(game: Game, ball: Ball) {
  const near = (point: { x: number; y: number }, reach: number) => (ball.x - point.x) ** 2 + (ball.y - point.y) ** 2 < reach * reach;
  TOP_LANES.forEach((lane, index) => {
    if (near(lane, 0.35) && ready(game, `lane-${index}`, 0.5)) rollOverLane(game, index);
  });
  INLANES.forEach((lane, index) => {
    if (near(lane, 0.4) && ball.vy < 0 && ready(game, `inlane-${index}`, 0.8)) {
      award(game, POINTS.inlane, 1_000);
      game.events.push({ kind: "inlane", index });
    }
  });
  OUTLANES.forEach((lane, index) => {
    if (near(lane, 0.4) && ball.vy < 0 && ready(game, `outlane-${index}`, 1)) {
      award(game, POINTS.outlane, 2_000);
      game.events.push({ kind: "outlane", index });
    }
  });
  // The spinner: passing under it sets it spinning, faster balls spin it longer.
  if (ball.x > SPINNER.left && ball.x < SPINNER.right && Math.abs(ball.y - SPINNER.y) < 0.15 && ready(game, `spinner-${ball.id}`, 0.25)) {
    const spins = Math.max(1, Math.round(Math.abs(ball.vy) * 0.55));
    game.spinner.speed = Math.sign(ball.vy || 1) * Math.abs(ball.vy) * 3;
    const value = game.time < game.superSpinnerUntil ? POINTS.superSpin : POINTS.spin;
    award(game, value * spins, 20 * spins);
    game.events.push({ kind: "spinner", spins });
    advanceMission(game, "comet", spins);
    endSkillShot(game);
  }
  if (near(ORBIT_SWITCH, 0.6) && ball.vy > 3 && ready(game, "orbit", 1)) {
    game.flash.orbit = game.time;
    award(game, POINTS.orbit, 5_000);
    game.events.push({ kind: "orbit" });
    advanceMission(game, "mercury");
    if (game.multiball) {
      award(game, POINTS.jackpot);
      game.events.push({ kind: "jackpot", value: POINTS.jackpot });
    }
    endSkillShot(game);
  }
}

function pullIntoHole(game: Game, ball: Ball, dt: number) {
  if (game.time < ball.ignoreHoleUntil) return;
  const dx = BLACK_HOLE.x - ball.x;
  const dy = BLACK_HOLE.y - ball.y;
  const distance = Math.hypot(dx, dy);
  if (distance > BLACK_HOLE.pull) return;
  if (distance < BLACK_HOLE.capture && Math.hypot(ball.vx, ball.vy) < HOLE_SWALLOW_SPEED) {
    swallow(game, ball);
    return;
  }
  const strength = HOLE_PULL * (1 - distance / BLACK_HOLE.pull) ** 1.5;
  ball.vx += (dx / Math.max(distance, 0.05)) * strength * dt;
  ball.vy += (dy / Math.max(distance, 0.05)) * strength * dt;
}

function swallow(game: Game, ball: Ball) {
  ball.state = "hole";
  ball.holeTime = 0;
  ball.vx = 0;
  ball.vy = 0;
  game.flash.hole = game.time;
  endSkillShot(game);
  if (game.tilted) return;
  award(game, POINTS.hole, 5_000);
  game.events.push({ kind: "hole" });
  advanceMission(game, "dive");
  if (game.multiball) {
    award(game, POINTS.superJackpot);
    game.events.push({ kind: "superJackpot", value: POINTS.superJackpot });
  }
  if (game.extraBallLit) {
    game.extraBallLit = false;
    game.extraBalls += 1;
    award(game, POINTS.extraBall);
    game.events.push({ kind: "extraBall" });
  }
  if (game.lockLit && !game.multiball) {
    game.lockLit = false;
    game.locks += 1;
    award(game, POINTS.lock, 10_000);
    game.events.push({ kind: "lock", count: game.locks });
    if (game.locks >= 2) {
      // Multiball: the locked ball comes back out of the hole a second after this one,
      // and a third ball is fired from the plunger.
      game.locks = 0;
      game.multiball = true;
      game.events.push({ kind: "multiball" });
      const freed = laneBall(game.nextBallId++);
      freed.state = "hole";
      freed.x = BLACK_HOLE.x;
      freed.y = BLACK_HOLE.y;
      freed.holeTime = -1;
      game.balls.push(freed);
      game.autoLaunches += 1;
      game.autoLaunchTimer = 0.4;
      game.ballSaveUntil = game.time + BALL_SAVE_TIME;
    } else {
      // The ball stays locked inside the hole and a new one is put on the plunger.
      game.balls = game.balls.filter((other) => other !== ball);
      game.balls.push(laneBall(game.nextBallId++));
    }
  }
}

function updateHole(game: Game, ball: Ball, dt: number) {
  ball.holeTime += dt;
  // The ball spirals in while it sinks.
  if (ball.holeTime >= 0 && ball.holeTime < HOLE_SINK_TIME) {
    const turn = ball.holeTime * 18;
    const radius = BLACK_HOLE.capture * (1 - ball.holeTime / HOLE_SINK_TIME);
    ball.x = BLACK_HOLE.x + Math.cos(turn) * radius;
    ball.y = BLACK_HOLE.y + Math.sin(turn) * radius;
    return;
  }
  ball.x = BLACK_HOLE.x;
  ball.y = BLACK_HOLE.y;
  if (ball.holeTime < HOLE_SINK_TIME + HOLE_HOLD_TIME) return;
  ejectFromHole(game, ball);
}

function ejectFromHole(game: Game, ball: Ball) {
  // Spat out down towards one of the flippers.
  const angle = ((game.random() < 0.5 ? -115 : -65) + (game.random() - 0.5) * 14) * (Math.PI / 180);
  const speed = 8.5 + game.random() * 1.5;
  ball.state = "play";
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.x = BLACK_HOLE.x + Math.cos(angle) * 0.35;
  ball.y = BLACK_HOLE.y + Math.sin(angle) * 0.35;
  ball.ignoreHoleUntil = game.time + 0.6;
  game.events.push({ kind: "holeEject" });
}

// ---------- The plunger ----------

function plungerTop(game: Game) {
  return PLUNGER_REST - PLUNGER_TRAVEL * game.plunger.pull;
}

function inLane(ball: Ball) {
  return ball.x > FIELD_RIGHT && ball.y < LANE_TOP;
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
  ball.vy -= GRAVITY * dt;
  const damping = 1 - ROLLING * dt;
  ball.vx *= damping;
  ball.vy *= damping;
  if (ball.state === "play") pullIntoHole(game, ball, dt);
  if (ball.state !== "play" && ball.state !== "lane") return;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > MAX_SPEED) {
    ball.vx *= MAX_SPEED / speed;
    ball.vy *= MAX_SPEED / speed;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += ball.vy * dt;

  for (const s of SEGMENTS) hitSegment(game, ball, s);
  for (const c of CIRCLES) hitCircle(game, ball, c);
  for (const flipper of game.flippers) collideFlipper(game, ball, flipper);

  // The plunger's tip holds a ball in the lane.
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
  const cradled = ball.y < 3.4 && game.flippers.some((flipper) => flipper.held);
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
    return;
  }
  if (game.multiball && remaining <= 1) game.multiball = false;
  if (remaining === 0) endBall(game);
}

function endBall(game: Game) {
  const bonus = game.tilted ? 0 : game.bonus * game.bonusMultiplier;
  game.score += bonus;
  game.events.push({ kind: "ballOver", bonus, multiplier: game.bonusMultiplier, tilted: game.tilted });
  game.phase = "bonus";
  game.bonusTimer = 2.6;
  game.multiball = false;
  game.superSpinnerUntil = 0;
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
  game.flippers[0].held = input.left;
  game.flippers[1].held = input.right;
  if (!game.tilted) {
    if (input.left && !previous.left) {
      game.events.push({ kind: "flip", side: "left" });
      game.lanes = [game.lanes[1], game.lanes[2], game.lanes[0]];
    }
    if (input.right && !previous.right) {
      game.events.push({ kind: "flip", side: "right" });
      game.lanes = [game.lanes[2], game.lanes[0], game.lanes[1]];
    }
  }

  // The plunger: hold to pull back, let go to fire.
  if (input.plunger) game.plunger.pull = Math.min(1, game.plunger.pull + PULL_RATE * STEP);
  else if (previous.plunger && game.plunger.pull > 0.05) {
    fire(game, game.plunger.pull);
    game.plunger.pull = 0;
  } else game.plunger.pull = 0;

  // Automatic launches (ball saves and multiball) fire from the plunger by themselves.
  if (game.autoLaunches > 0) {
    game.autoLaunchTimer -= STEP;
    const laneFree = !game.balls.some((ball) => ball.state !== "hole" && inLane(ball) && ball.y < PLUNGER_REST + 1.5);
    if (game.autoLaunchTimer <= 0 && laneFree) {
      const ball = laneBall(game.nextBallId++);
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
    } else if (game.tiltMeter > TILT_WARN) game.events.push({ kind: "tiltWarning" });
  }
  game.tiltMeter = Math.max(0, game.tiltMeter - STEP * 0.5);

  for (let slice = 0; slice < SLICES; slice += 1) {
    moveFlippers(game, SLICE);
    for (const ball of game.balls) moveBall(game, ball, SLICE);
    if (game.balls.length > 1) collideBalls(game);
  }
  for (const ball of game.balls) {
    if (ball.state === "play") checkSwitches(game, ball);
    checkStuck(game, ball, STEP);
  }
  drainBalls(game);

  if (game.bankReset > 0) {
    game.bankReset -= STEP;
    if (game.bankReset <= 0) game.targets = [false, false, false];
  }
  game.spinner.angle += game.spinner.speed * STEP;
  game.spinner.speed *= 1 - 1.6 * STEP;

  game.previous = { left: input.left, right: input.right, plunger: input.plunger };
  return game;
}

// ---------- For the screen ----------

export function missionInfo(id: MissionId) {
  return MISSIONS.find((entry) => entry.id === id)!;
}

export function ballsInPlay(game: Game): number {
  return game.balls.length;
}

export { flipperTip, inLane, plungerTop };

/** For the tests: the table's walls as the physics sees them. */
export const COLLIDERS = { segments: SEGMENTS, circles: CIRCLES };
