/**
 * Brick Breaker: the rules of the 1976 arcade brick-breaking game, no drawing.
 *
 * Eight rows of fourteen bricks, two rows each of red, orange, green and
 * yellow from the top. Yellow bricks score 1, green 3, orange 5 and red 7.
 * The ball speeds up after the 4th and 12th hits and the first time it
 * reaches the orange and the red rows. Once the ball breaks through and
 * hits the top wall, the paddle shrinks to half size. Three balls. Clear a
 * wall and a fresh one appears; here the walls keep coming.
 */

export const WIDTH = 448;
export const HEIGHT = 520;
export const COLUMNS = 14;
export const ROWS = 8;
export const WALL_GAP = 4;
export const BRICK_WIDTH = (WIDTH - WALL_GAP * 2) / COLUMNS;
export const BRICK_HEIGHT = 14;
export const BRICKS_TOP = 80;
export const PADDLE_Y = HEIGHT - 40;
export const PADDLE_HEIGHT = 10;
export const PADDLE_WIDTH = 64;
export const BALL_SIZE = 7;
export const BALLS = 3;
const STEP_SPEEDS = [3.4, 4.3, 5.2, 6.0, 6.8];
const MAX_BOUNCE = (60 * Math.PI) / 180;

export type Colour = "red" | "orange" | "green" | "yellow";
export const ROW_COLOURS: Colour[] = ["red", "red", "orange", "orange", "green", "green", "yellow", "yellow"];
export const ROW_POINTS: Record<Colour, number> = { red: 7, orange: 5, green: 3, yellow: 1 };

export interface Brick {
  row: number;
  col: number;
  alive: boolean;
}

export interface BricksState {
  bricks: Brick[];
  ball: { x: number; y: number; vx: number; vy: number } | null;
  paddleX: number;
  paddleWidth: number;
  score: number;
  ballsLeft: number;
  wall: number;
  hits: number;
  speedLevel: number;
  reachedOrange: boolean;
  reachedRed: boolean;
  shrunk: boolean;
  /** Frames until the next serve after losing a ball or clearing a wall. */
  serveIn: number;
  over: boolean;
}

export type BricksEvent =
  | { kind: "paddle" }
  | { kind: "wall" }
  | { kind: "brick"; row: number; col: number; colour: Colour; points: number }
  | { kind: "faster" }
  | { kind: "shrink" }
  | { kind: "lost" }
  | { kind: "cleared"; wall: number }
  | { kind: "over" };

export function freshWall(): Brick[] {
  const bricks: Brick[] = [];
  for (let row = 0; row < ROWS; row += 1) for (let col = 0; col < COLUMNS; col += 1) bricks.push({ row, col, alive: true });
  return bricks;
}

export function brickRect(brick: Brick) {
  return { x: WALL_GAP + brick.col * BRICK_WIDTH, y: BRICKS_TOP + brick.row * BRICK_HEIGHT, w: BRICK_WIDTH, h: BRICK_HEIGHT };
}

export function newGame(): BricksState {
  return {
    bricks: freshWall(),
    ball: null,
    paddleX: WIDTH / 2,
    paddleWidth: PADDLE_WIDTH,
    score: 0,
    ballsLeft: BALLS,
    wall: 1,
    hits: 0,
    speedLevel: 0,
    reachedOrange: false,
    reachedRed: false,
    shrunk: false,
    serveIn: 50,
    over: false,
  };
}

/** A serve comes down from just under the bricks at a random angle, either way. */
export function serve(state: BricksState, random: () => number = Math.random) {
  const angle = ((20 + random() * 30) * Math.PI) / 180 * (random() < 0.5 ? -1 : 1);
  const speed = STEP_SPEEDS[0];
  state.ball = { x: WIDTH * (0.25 + random() * 0.5), y: BRICKS_TOP + ROWS * BRICK_HEIGHT + 30, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed };
  state.hits = 0;
  state.speedLevel = 0;
  state.reachedOrange = false;
  state.reachedRed = false;
}

function setSpeed(state: BricksState, level: number, events: BricksEvent[]) {
  if (level <= state.speedLevel || !state.ball) return;
  state.speedLevel = Math.min(level, STEP_SPEEDS.length - 1);
  const ball = state.ball;
  const current = Math.hypot(ball.vx, ball.vy);
  const next = STEP_SPEEDS[state.speedLevel];
  ball.vx *= next / current;
  ball.vy *= next / current;
  events.push({ kind: "faster" });
}

/** Moves the paddle (to a target x) and the ball by one frame (1/60 s). */
export function step(state: BricksState, paddleTarget: number, random: () => number = Math.random): BricksEvent[] {
  const events: BricksEvent[] = [];
  if (state.over) return events;
  const half = state.paddleWidth / 2;
  state.paddleX = Math.max(half, Math.min(WIDTH - half, paddleTarget));

  if (!state.ball) {
    state.serveIn -= 1;
    if (state.serveIn <= 0) serve(state, random);
    return events;
  }

  // Move in a few small slices so the ball never skips over a brick.
  const ball = state.ball;
  const slices = 4;
  for (let i = 0; i < slices && state.ball; i += 1) {
    ball.x += ball.vx / slices;
    ball.y += ball.vy / slices;
    const r = BALL_SIZE / 2;
    if (ball.x - r < 0) {
      ball.x = r;
      ball.vx = Math.abs(ball.vx);
      events.push({ kind: "wall" });
    } else if (ball.x + r > WIDTH) {
      ball.x = WIDTH - r;
      ball.vx = -Math.abs(ball.vx);
      events.push({ kind: "wall" });
    }
    if (ball.y - r < 0) {
      ball.y = r;
      ball.vy = Math.abs(ball.vy);
      events.push({ kind: "wall" });
      // Breaking through to the top wall halves the paddle, once per ball.
      if (!state.shrunk) {
        state.shrunk = true;
        state.paddleWidth = PADDLE_WIDTH / 2;
        events.push({ kind: "shrink" });
      }
    }
    // Bricks: the ball bounces off the first one it touches.
    for (const brick of state.bricks) {
      if (!brick.alive) continue;
      const rect = brickRect(brick);
      if (ball.x + r < rect.x || ball.x - r > rect.x + rect.w || ball.y + r < rect.y || ball.y - r > rect.y + rect.h) continue;
      brick.alive = false;
      const colour = ROW_COLOURS[brick.row];
      state.score += ROW_POINTS[colour];
      events.push({ kind: "brick", row: brick.row, col: brick.col, colour, points: ROW_POINTS[colour] });
      // Bounce off the side it came in through.
      const overlapX = Math.min(ball.x + r - rect.x, rect.x + rect.w - (ball.x - r));
      const overlapY = Math.min(ball.y + r - rect.y, rect.y + rect.h - (ball.y - r));
      if (overlapX < overlapY) ball.vx = -ball.vx;
      else ball.vy = -ball.vy;
      state.hits += 1;
      if (state.hits === 4) setSpeed(state, 1, events);
      if (state.hits === 12) setSpeed(state, 2, events);
      if (colour === "orange" && !state.reachedOrange) {
        state.reachedOrange = true;
        setSpeed(state, state.speedLevel + 1, events);
      }
      if (colour === "red" && !state.reachedRed) {
        state.reachedRed = true;
        setSpeed(state, state.speedLevel + 1, events);
      }
      break;
    }
    // The paddle: where the ball lands on it sets the angle it goes back up at.
    if (ball.vy > 0 && ball.y + r >= PADDLE_Y && ball.y + r <= PADDLE_Y + PADDLE_HEIGHT + ball.vy && Math.abs(ball.x - state.paddleX) <= state.paddleWidth / 2 + r) {
      const offset = Math.max(-1, Math.min(1, (ball.x - state.paddleX) / (state.paddleWidth / 2)));
      const speed = Math.hypot(ball.vx, ball.vy);
      const angle = offset * MAX_BOUNCE;
      ball.vx = Math.sin(angle) * speed;
      ball.vy = -Math.max(Math.cos(angle), 0.35) * speed;
      ball.y = PADDLE_Y - r;
      events.push({ kind: "paddle" });
    }
    if (ball.y - r > HEIGHT) {
      state.ball = null;
      state.ballsLeft -= 1;
      events.push({ kind: "lost" });
      if (state.ballsLeft <= 0) {
        state.over = true;
        events.push({ kind: "over" });
      } else {
        state.serveIn = 60;
        state.paddleWidth = PADDLE_WIDTH;
        state.shrunk = false;
      }
      return events;
    }
  }

  if (state.bricks.every((brick) => !brick.alive)) {
    events.push({ kind: "cleared", wall: state.wall });
    state.wall += 1;
    state.bricks = freshWall();
    state.ball = null;
    state.serveIn = 80;
    state.paddleWidth = PADDLE_WIDTH;
    state.shrunk = false;
  }
  return events;
}
