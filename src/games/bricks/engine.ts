/**
 * Brick Breaker: the 1976 arcade brick-breaking rules, grown into ten levels.
 *
 * Kept from the arcade game: the paddle angle depends on where the ball
 * lands, the ball speeds up after the 4th and 12th hits and when it first
 * reaches the upper rows, and the paddle shrinks to half once the ball
 * breaks through to the top wall. Three balls.
 *
 * Added on top: level 1 is the classic eight-row wall; levels 2 to 10 each
 * pick a layout (pyramid, diamond, invaders, fortress and more) at random,
 * flip it at random, and sprinkle in special bricks that get more common
 * level by level:
 *   tough    takes 2 hits (silver), 3 hits from level 6 (dark silver)
 *   steel    cannot be broken (gold); not needed to clear the level
 *   bomb     explodes and breaks the bricks around it
 *   prize    drops a capsule: Wide paddle, Multi-ball, Slow, Fireball, Extra ball
 * Past level 10 the levels keep coming, each a new random mix.
 */

export const WIDTH = 448;
export const HEIGHT = 520;
export const COLUMNS = 14;
export const MAX_ROWS = 12;
export const ROWS = 8;
export const WALL_GAP = 4;
export const BRICK_WIDTH = (WIDTH - WALL_GAP * 2) / COLUMNS;
export const BRICK_HEIGHT = 14;
export const BRICKS_TOP = 70;
export const PADDLE_Y = HEIGHT - 40;
export const PADDLE_HEIGHT = 10;
export const PADDLE_WIDTH = 64;
export const BALL_SIZE = 7;
export const BALLS = 3;
export const LEVELS = 10;
/** Faster than the arcade's speeds, which felt sluggish on a big screen. */
export const STEP_SPEEDS = [4.6, 5.5, 6.4, 7.2, 8.0];
const LEVEL_BONUS = 0.22;
const MAX_BOUNCE = (60 * Math.PI) / 180;
const CAPSULE_SPEED = 2.2;

export type Colour = "red" | "orange" | "green" | "yellow";
export const ROW_COLOURS: Colour[] = ["red", "red", "orange", "orange", "green", "green", "yellow", "yellow"];
export const ROW_POINTS: Record<Colour, number> = { red: 7, orange: 5, green: 3, yellow: 1 };

export type BrickKind = "normal" | "tough" | "steel" | "bomb" | "prize";
export type Power = "wide" | "multi" | "slow" | "fire" | "life";
export const POWERS: Power[] = ["wide", "multi", "slow", "fire", "life"];
export const POWER_LABELS: Record<Power, string> = { wide: "Wide paddle", multi: "Multi-ball", slow: "Slow ball", fire: "Fireball", life: "Extra ball" };

export interface Brick {
  row: number;
  col: number;
  alive: boolean;
  kind: BrickKind;
  /** Hits left before it breaks (steel never does), and how many it started with. */
  hp: number;
  max: number;
  colour: Colour;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Capsule {
  x: number;
  y: number;
  power: Power;
}

export interface BricksState {
  bricks: Brick[];
  balls: Ball[];
  capsules: Capsule[];
  paddleX: number;
  paddleWidth: number;
  score: number;
  ballsLeft: number;
  level: number;
  /** The name of this level's layout, shown when it starts. */
  layout: string;
  /** Layouts already played this game, so they don't repeat too soon. */
  used: string[];
  hits: number;
  speedLevel: number;
  reachedOrange: boolean;
  reachedRed: boolean;
  shrunk: boolean;
  /** Frames left on each timed power. */
  wideFor: number;
  slowFor: number;
  fireFor: number;
  /** Frames since any ball last touched the paddle, to knock a stuck ball loose. */
  sincePaddle: number;
  /** Frames until the next serve after losing a ball or clearing a level. */
  serveIn: number;
  over: boolean;
}

export type BricksEvent =
  | { kind: "paddle" }
  | { kind: "wall" }
  | { kind: "brick"; row: number; col: number; colour: Colour; points: number; brick: BrickKind }
  | { kind: "dent"; row: number; col: number }
  | { kind: "steel"; row: number; col: number }
  | { kind: "bomb"; row: number; col: number }
  | { kind: "capsule"; power: Power }
  | { kind: "faster" }
  | { kind: "shrink" }
  | { kind: "lost" }
  | { kind: "cleared"; level: number }
  | { kind: "champion" }
  | { kind: "over" };

// ---------------------------------------------------------------- layouts

type Pattern = (row: number, col: number, random: () => number) => boolean;

interface Layout {
  name: string;
  rows: number;
  shape: Pattern;
}

const mid = (COLUMNS - 1) / 2;

export const LAYOUTS: Layout[] = [
  { name: "Pyramid", rows: 10, shape: (r, c) => Math.abs(c - mid) <= r * 0.75 + 0.5 },
  { name: "Diamond", rows: 11, shape: (r, c) => Math.abs(c - mid) + Math.abs(r - 5) * 1.25 <= 7 },
  { name: "Checkers", rows: 10, shape: (r, c) => (r + c) % 2 === 0 },
  { name: "Stripes", rows: 11, shape: (r) => r % 2 === 0 },
  { name: "Columns", rows: 10, shape: (_r, c) => c % 3 !== 2 },
  { name: "Zigzag", rows: 10, shape: (r, c) => (c + Math.floor(r / 2) * 2) % 6 < 3 },
  {
    name: "Invader",
    rows: 8,
    shape: (r, c) =>
      ["..X......X..", "...X....X...", "..XXXXXXXX..", ".XX.XXXX.XX.", "XXXXXXXXXXXX", "X.XXXXXXXX.X", "X.X......X.X", "...XX..XX..."][r]?.[c - 1] === "X",
  },
  { name: "Fortress", rows: 11, shape: (r, c) => r < 2 || c < 2 || c > 11 || (r > 4 && r < 7) || (c > 4 && c < 9 && r > 7) },
  { name: "Heart", rows: 10, shape: (r, c) => ["..XX....XX..", ".XXXX..XXXX.", "XXXXXXXXXXXX", "XXXXXXXXXXXX", "XXXXXXXXXXXX", ".XXXXXXXXXX.", "..XXXXXXXX..", "...XXXXXX...", "....XXXX....", ".....XX....."][r]?.[c - 1] === "X" },
  { name: "Tunnels", rows: 11, shape: (r, c) => c !== 3 && c !== 10 && !(r === 10 && c > 4 && c < 9) },
  { name: "Scatter", rows: 11, shape: (_r, _c, random) => random() < 0.55 },
  { name: "Arches", rows: 10, shape: (r, c) => Math.hypot(((c % 7) - 3) * 1.1, r - 6) > 3.2 || r < 2 },
];

function classicLayout(): Layout {
  return { name: "Classic", rows: ROWS, shape: () => true };
}

/** The colour band a row gets, top to bottom: red, orange, green, yellow, spread over however many rows there are. */
function rowColour(row: number, rows: number): Colour {
  return ROW_COLOURS[Math.min(7, Math.floor((row / rows) * 8))];
}

function neighbours(a: { row: number; col: number }, b: { row: number; col: number }) {
  return Math.abs(a.row - b.row) <= 1 && Math.abs(a.col - b.col) <= 1;
}

/** Builds a level. Level 1 is always the classic wall; later levels are random layouts with special bricks. */
export function buildLevel(level: number, random: () => number = Math.random, used: string[] = []): { bricks: Brick[]; layout: string } {
  let layout = classicLayout();
  if (level > 1) {
    // No layout repeats until every one has been played.
    const fresh = LAYOUTS.filter((choice) => !used.includes(choice.name));
    const pool = fresh.length ? fresh : LAYOUTS.filter((choice) => choice.name !== used[used.length - 1]);
    layout = pool[Math.floor(random() * pool.length)];
  }
  const flip = random() < 0.5;
  const bricks: Brick[] = [];
  for (let row = 0; row < layout.rows; row += 1) {
    for (let col = 0; col < COLUMNS; col += 1) {
      const sourceCol = flip ? COLUMNS - 1 - col : col;
      if (!layout.shape(row, sourceCol, random)) continue;
      bricks.push({ row, col, alive: true, kind: "normal", hp: 1, max: 1, colour: rowColour(row, layout.rows) });
    }
  }
  if (level > 1) {
    const stage = Math.min(level, LEVELS);
    const chance = { tough: 0.06 + stage * 0.025, bomb: 0.02 + stage * 0.006, prize: 0.07, steel: level >= 3 ? 0.02 + stage * 0.006 : 0 };
    const steel: Brick[] = [];
    for (const brick of bricks) {
      const roll = random();
      // Steel only where no other steel touches it, so it can never wall bricks in.
      if (roll < chance.steel && !steel.some((other) => neighbours(other, brick))) {
        brick.kind = "steel";
        brick.hp = Infinity;
        steel.push(brick);
      } else if (roll < chance.steel + chance.tough) {
        brick.kind = "tough";
        brick.hp = stage >= 6 && random() < 0.5 ? 3 : 2;
        brick.max = brick.hp;
      } else if (roll < chance.steel + chance.tough + chance.bomb) brick.kind = "bomb";
      else if (roll < chance.steel + chance.tough + chance.bomb + chance.prize) brick.kind = "prize";
    }
    // Every level from 2 on has at least two prizes.
    const plain = bricks.filter((brick) => brick.kind === "normal");
    for (let i = bricks.filter((brick) => brick.kind === "prize").length; i < 2 && plain.length; i += 1) {
      plain.splice(Math.floor(random() * plain.length), 1)[0].kind = "prize";
    }
  }
  return { bricks, layout: layout.name };
}

export function brickRect(brick: { row: number; col: number }) {
  return { x: WALL_GAP + brick.col * BRICK_WIDTH, y: BRICKS_TOP + brick.row * BRICK_HEIGHT, w: BRICK_WIDTH, h: BRICK_HEIGHT };
}

export function brickPoints(brick: Brick): number {
  if (brick.kind === "tough") return 15;
  if (brick.kind === "bomb") return 5;
  return ROW_POINTS[brick.colour];
}

/** Bricks that must be broken to clear the level (steel doesn't count). */
export const breakable = (brick: Brick) => brick.alive && brick.kind !== "steel";

export function newGame(random: () => number = Math.random): BricksState {
  const { bricks, layout } = buildLevel(1, random);
  return {
    bricks,
    balls: [],
    capsules: [],
    paddleX: WIDTH / 2,
    paddleWidth: PADDLE_WIDTH,
    score: 0,
    ballsLeft: BALLS,
    level: 1,
    layout,
    used: [layout],
    hits: 0,
    speedLevel: 0,
    reachedOrange: false,
    reachedRed: false,
    shrunk: false,
    wideFor: 0,
    slowFor: 0,
    fireFor: 0,
    sincePaddle: 0,
    serveIn: 50,
    over: false,
  };
}

/** The speed the balls should travel at right now. */
export function currentSpeed(state: BricksState): number {
  const base = STEP_SPEEDS[state.speedLevel] + (Math.min(state.level, 14) - 1) * LEVEL_BONUS;
  return state.slowFor > 0 ? Math.max(STEP_SPEEDS[0] * 0.8, base * 0.65) : base;
}

function resize(state: BricksState) {
  const speed = currentSpeed(state);
  for (const ball of state.balls) {
    const now = Math.hypot(ball.vx, ball.vy) || 1;
    ball.vx *= speed / now;
    ball.vy *= speed / now;
  }
}

/** A serve comes down from just under the bricks at a random angle, either way. */
export function serve(state: BricksState, random: () => number = Math.random) {
  state.hits = 0;
  state.speedLevel = 0;
  state.reachedOrange = false;
  state.reachedRed = false;
  state.sincePaddle = 0;
  const angle = ((20 + random() * 30) * Math.PI) / 180 * (random() < 0.5 ? -1 : 1);
  const speed = currentSpeed(state);
  const lowest = Math.max(...state.bricks.map((brick) => brick.row), 0);
  state.balls = [{ x: WIDTH * (0.25 + random() * 0.5), y: BRICKS_TOP + (lowest + 1) * BRICK_HEIGHT + 30, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed }];
}

function setSpeed(state: BricksState, level: number, events: BricksEvent[]) {
  if (level <= state.speedLevel) return;
  state.speedLevel = Math.min(level, STEP_SPEEDS.length - 1);
  resize(state);
  events.push({ kind: "faster" });
}

function paddleFull(state: BricksState) {
  return (state.wideFor > 0 ? PADDLE_WIDTH * 1.5 : PADDLE_WIDTH) * (state.shrunk ? 0.5 : 1);
}

function breakBrick(state: BricksState, brick: Brick, events: BricksEvent[], random: () => number, fire: boolean) {
  if (!brick.alive || brick.kind === "steel") return;
  brick.hp -= fire ? brick.hp : 1;
  if (brick.hp > 0) {
    events.push({ kind: "dent", row: brick.row, col: brick.col });
    return;
  }
  brick.alive = false;
  const points = brickPoints(brick);
  state.score += points;
  events.push({ kind: "brick", row: brick.row, col: brick.col, colour: brick.colour, points, brick: brick.kind });
  if (brick.kind === "prize") {
    const rect = brickRect(brick);
    state.capsules.push({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, power: POWERS[Math.floor(random() * POWERS.length)] });
  }
  if (brick.kind === "bomb") {
    events.push({ kind: "bomb", row: brick.row, col: brick.col });
    for (const other of state.bricks) if (other !== brick && other.alive && neighbours(other, brick)) breakBrick(state, other, events, random, true);
  }
}

function applyPower(state: BricksState, power: Power, random: () => number) {
  switch (power) {
    case "wide":
      state.wideFor = 60 * 15;
      break;
    case "slow":
      state.slowFor = 60 * 10;
      resize(state);
      break;
    case "fire":
      state.fireFor = 60 * 8;
      break;
    case "life":
      state.ballsLeft += 1;
      break;
    case "multi": {
      const extra: Ball[] = [];
      for (const ball of state.balls.slice(0, 4)) {
        for (const turn of [-0.45, 0.45]) {
          const cos = Math.cos(turn);
          const sin = Math.sin(turn);
          extra.push({ x: ball.x, y: ball.y, vx: ball.vx * cos - ball.vy * sin, vy: -Math.abs(ball.vx * sin + ball.vy * cos) - random() * 0.01 });
        }
      }
      state.balls.push(...extra);
      break;
    }
    default:
  }
}

/** Moves one ball a fraction of a frame. Returns false once it has dropped past the paddle. */
function moveBall(state: BricksState, ball: Ball, fraction: number, events: BricksEvent[], random: () => number): boolean {
  const r = BALL_SIZE / 2;
  ball.x += ball.vx * fraction;
  ball.y += ball.vy * fraction;
  if (ball.x - r < 0) {
    ball.x = r;
    ball.vx = Math.abs(ball.vx);
    events.push({ kind: "wall" });
  } else if (ball.x + r > WIDTH) {
    ball.x = WIDTH - r;
    ball.vx = -Math.abs(ball.vx);
    events.push({ kind: "wall" });
  }
  if (ball.y - r < 48) {
    ball.y = 48 + r;
    ball.vy = Math.abs(ball.vy);
    events.push({ kind: "wall" });
    if (!state.shrunk) {
      state.shrunk = true;
      events.push({ kind: "shrink" });
    }
  }
  const fire = state.fireFor > 0;
  for (const brick of state.bricks) {
    if (!brick.alive) continue;
    const rect = brickRect(brick);
    if (ball.x + r < rect.x || ball.x - r > rect.x + rect.w || ball.y + r < rect.y || ball.y - r > rect.y + rect.h) continue;
    // A fireball ploughs straight through anything but steel.
    const bounce = !fire || brick.kind === "steel";
    if (brick.kind === "steel") events.push({ kind: "steel", row: brick.row, col: brick.col });
    else breakBrick(state, brick, events, random, fire);
    if (bounce) {
      const overlapX = Math.min(ball.x + r - rect.x, rect.x + rect.w - (ball.x - r));
      const overlapY = Math.min(ball.y + r - rect.y, rect.y + rect.h - (ball.y - r));
      if (overlapX < overlapY) {
        ball.vx = ball.x < rect.x + rect.w / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx);
        ball.x += ball.vx > 0 ? overlapX : -overlapX;
      } else {
        ball.vy = ball.y < rect.y + rect.h / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy);
        ball.y += ball.vy > 0 ? overlapY : -overlapY;
      }
    }
    if (brick.kind !== "steel") {
      state.hits += 1;
      if (state.hits === 4) setSpeed(state, 1, events);
      if (state.hits === 12) setSpeed(state, 2, events);
      const upper = brick.row / Math.max(1, ...state.bricks.map((b) => b.row + 1));
      if (upper < 0.5 && !state.reachedOrange) {
        state.reachedOrange = true;
        setSpeed(state, state.speedLevel + 1, events);
      }
      if (upper < 0.25 && !state.reachedRed) {
        state.reachedRed = true;
        setSpeed(state, state.speedLevel + 1, events);
      }
    }
    if (bounce) break;
  }
  // The paddle: where the ball lands on it sets the angle it goes back up at.
  if (ball.vy > 0 && ball.y + r >= PADDLE_Y && ball.y + r <= PADDLE_Y + PADDLE_HEIGHT + ball.vy * fraction && Math.abs(ball.x - state.paddleX) <= state.paddleWidth / 2 + r) {
    const offset = Math.max(-1, Math.min(1, (ball.x - state.paddleX) / (state.paddleWidth / 2)));
    const speed = currentSpeed(state);
    const angle = offset * MAX_BOUNCE;
    ball.vx = Math.sin(angle) * speed;
    ball.vy = -Math.max(Math.cos(angle), 0.35) * speed;
    ball.y = PADDLE_Y - r;
    state.sincePaddle = 0;
    events.push({ kind: "paddle" });
  }
  return ball.y - r <= HEIGHT;
}

/** Moves the paddle (to a target x), the balls and the capsules by one frame (1/60 s). */
export function step(state: BricksState, paddleTarget: number, random: () => number = Math.random): BricksEvent[] {
  const events: BricksEvent[] = [];
  if (state.over) return events;
  // The paddle eases to its full size instead of jumping.
  const full = paddleFull(state);
  state.paddleWidth += Math.sign(full - state.paddleWidth) * Math.min(Math.abs(full - state.paddleWidth), 2);
  const half = state.paddleWidth / 2;
  state.paddleX = Math.max(half, Math.min(WIDTH - half, paddleTarget));

  if (state.wideFor > 0) state.wideFor -= 1;
  if (state.fireFor > 0) state.fireFor -= 1;
  if (state.slowFor > 0) {
    state.slowFor -= 1;
    if (state.slowFor === 0) resize(state);
  }

  // Capsules fall; catch one with the paddle to get its power.
  for (const capsule of state.capsules) capsule.y += CAPSULE_SPEED;
  state.capsules = state.capsules.filter((capsule) => {
    if (capsule.y + 6 >= PADDLE_Y && capsule.y - 6 <= PADDLE_Y + PADDLE_HEIGHT && Math.abs(capsule.x - state.paddleX) <= half + 10) {
      applyPower(state, capsule.power, random);
      events.push({ kind: "capsule", power: capsule.power });
      return false;
    }
    return capsule.y < HEIGHT + 10;
  });

  if (!state.balls.length) {
    state.serveIn -= 1;
    if (state.serveIn <= 0) serve(state, random);
    return events;
  }

  // Move in small slices so a fast ball never skips over a brick.
  const slices = Math.ceil(currentSpeed(state) / 1.5);
  for (let i = 0; i < slices; i += 1) state.balls = state.balls.filter((ball) => moveBall(state, ball, 1 / slices, events, random));

  // A ball that hasn't come back to the paddle for 20 seconds gets nudged off its loop.
  state.sincePaddle += 1;
  if (state.sincePaddle > 60 * 20) {
    state.sincePaddle = 0;
    for (const ball of state.balls) {
      const turn = (random() - 0.5) * 0.6;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      [ball.vx, ball.vy] = [ball.vx * cos - ball.vy * sin, ball.vx * sin + ball.vy * cos];
      if (Math.abs(ball.vy) < 0.3 * currentSpeed(state)) ball.vy = Math.sign(ball.vy || 1) * 0.3 * currentSpeed(state);
    }
  }

  if (!state.balls.length) {
    state.ballsLeft -= 1;
    state.capsules = [];
    state.wideFor = 0;
    state.fireFor = 0;
    state.slowFor = 0;
    events.push({ kind: "lost" });
    if (state.ballsLeft <= 0) {
      state.over = true;
      events.push({ kind: "over" });
    } else {
      state.serveIn = 60;
      state.shrunk = false;
    }
    return events;
  }

  if (!state.bricks.some(breakable)) {
    events.push({ kind: "cleared", level: state.level });
    if (state.level === LEVELS) events.push({ kind: "champion" });
    state.level += 1;
    if (state.used.length >= LAYOUTS.length + 1) state.used = [state.layout];
    const next = buildLevel(state.level, random, state.used);
    state.bricks = next.bricks;
    state.layout = next.layout;
    state.used.push(next.layout);
    state.balls = [];
    state.capsules = [];
    state.serveIn = 100;
    state.shrunk = false;
    state.wideFor = 0;
    state.fireFor = 0;
    state.slowFor = 0;
  }
  return events;
}
