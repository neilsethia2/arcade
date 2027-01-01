/**
 * The rules of Pong, worked out step by step (60 steps a second).
 *
 * Two paddles, one ball, a wall along the top and the bottom. Miss the
 * ball and the other side scores. First to 11 wins.
 *
 * As in the arcade game, each paddle is split into eight parts: the ball
 * comes off the middle almost flat and off the ends at a steep angle, so
 * where you hit it is how you aim. The ball also speeds up as a rally goes
 * on: after the 4th hit, after the 12th, and then every 8 hits, up to a
 * top speed. After a point the ball is served from the middle towards the
 * side that lost it.
 */

export const WIDTH = 320;
export const HEIGHT = 200;
export const PADDLE_HEIGHT = 24;
export const PADDLE_WIDTH = 4;
export const BALL = 4;
/** The paddles' distance from the side edges. */
export const PADDLE_INSET = 14;
export const WINNING_SCORE = 11;
/** How far a paddle moves in one step when held. */
export const PADDLE_SPEED = 3.2;

const START_SPEED = 2.4;
const SPEED_STEP = 0.45;
const TOP_SPEED = 5.6;
/** How steeply the ball leaves each of the paddle's eight parts, as up/down speed for each unit of sideways speed. */
const ANGLES = [-1.05, -0.75, -0.45, -0.18, 0.18, 0.45, 0.75, 1.05];
/** Steps of pause before a serve. */
export const SERVE_DELAY = 60;

export type Side = "left" | "right";
export type Level = "easy" | "medium" | "hard";

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface PongState {
  ball: Ball;
  /** Top edge of each paddle. */
  left: number;
  right: number;
  score: { left: number; right: number };
  /** Hits in the current rally. */
  hits: number;
  /** Sideways speed for the current rally. */
  speed: number;
  /** Steps left before the ball is served, or 0 while it is in play. */
  serveIn: number;
  /** Which way the next serve goes. */
  serveTo: Side;
  winner: Side | null;
}

/** What each paddle is asked to do this step: -1 up, 1 down, 0 still, or a y to move towards (for the mouse and the computer). */
export type PaddleInput = number | { toward: number };

export interface StepEvents {
  paddle?: Side;
  wall?: boolean;
  point?: Side;
}

export function centredPaddle(): number {
  return (HEIGHT - PADDLE_HEIGHT) / 2;
}

export function newMatch(random: () => number = Math.random): PongState {
  return {
    ball: restingBall(),
    left: centredPaddle(),
    right: centredPaddle(),
    score: { left: 0, right: 0 },
    hits: 0,
    speed: START_SPEED,
    serveIn: SERVE_DELAY,
    serveTo: random() < 0.5 ? "left" : "right",
    winner: null,
  };
}

function restingBall(): Ball {
  return { x: (WIDTH - BALL) / 2, y: (HEIGHT - BALL) / 2, vx: 0, vy: 0 };
}

/** The ball's speed for a rally that has had this many hits. */
export function speedAfter(hits: number): number {
  let steps = 0;
  if (hits >= 4) steps += 1;
  if (hits >= 12) steps += 1 + Math.floor((hits - 12) / 8);
  return Math.min(TOP_SPEED, START_SPEED + steps * SPEED_STEP);
}

/** Which of the paddle's eight parts the ball touched (0 is the top). */
export function paddlePart(paddleTop: number, ballY: number): number {
  const centre = ballY + BALL / 2;
  const part = Math.floor(((centre - paddleTop) / PADDLE_HEIGHT) * ANGLES.length);
  return Math.max(0, Math.min(ANGLES.length - 1, part));
}

function movePaddle(top: number, input: PaddleInput): number {
  let next = top;
  if (typeof input === "number") {
    next += Math.sign(input) * PADDLE_SPEED;
  } else {
    const target = input.toward - PADDLE_HEIGHT / 2;
    const gap = target - top;
    next += Math.max(-PADDLE_SPEED, Math.min(PADDLE_SPEED, gap));
  }
  return Math.max(0, Math.min(HEIGHT - PADDLE_HEIGHT, next));
}

function serve(state: PongState, random: () => number): Ball {
  const direction = state.serveTo === "left" ? -1 : 1;
  // Serve at a gentle random angle, from a random height near the middle.
  const slope = (random() * 2 - 1) * 0.5;
  return {
    x: (WIDTH - BALL) / 2,
    y: HEIGHT / 2 - BALL / 2 + (random() * 2 - 1) * 40,
    vx: direction * START_SPEED,
    vy: slope * START_SPEED,
  };
}

/** Moves everything on by one step. Returns the new state and what happened (for sounds). */
export function step(state: PongState, left: PaddleInput, right: PaddleInput, random: () => number = Math.random): { state: PongState; events: StepEvents } {
  if (state.winner) return { state, events: {} };
  const events: StepEvents = {};
  const next: PongState = { ...state, score: { ...state.score }, left: movePaddle(state.left, left), right: movePaddle(state.right, right) };

  if (state.serveIn > 0) {
    next.serveIn = state.serveIn - 1;
    if (next.serveIn === 0) {
      next.ball = serve(state, random);
      next.hits = 0;
      next.speed = START_SPEED;
    }
    return { state: next, events };
  }

  const ball = { ...state.ball };
  const fromX = ball.x;
  const fromY = ball.y;
  ball.x += ball.vx;
  ball.y += ball.vy;

  // Walls.
  if (ball.y < 0) {
    ball.y = -ball.y;
    ball.vy = Math.abs(ball.vy);
    events.wall = true;
  } else if (ball.y > HEIGHT - BALL) {
    ball.y = 2 * (HEIGHT - BALL) - ball.y;
    ball.vy = -Math.abs(ball.vy);
    events.wall = true;
  }

  // Paddles: if the ball crossed a paddle's face during this step, work out
  // how high it was at the moment it crossed, and check that against the paddle.
  const leftFace = PADDLE_INSET + PADDLE_WIDTH;
  const rightFace = WIDTH - PADDLE_INSET - PADDLE_WIDTH;
  const heightAt = (t: number) => Math.max(0, Math.min(HEIGHT - BALL, fromY + state.ball.vy * t));
  const overlaps = (top: number, y: number) => y + BALL > top && y < top + PADDLE_HEIGHT;
  if (ball.vx < 0 && fromX >= leftFace && ball.x <= leftFace) {
    const y = heightAt((fromX - leftFace) / (fromX - ball.x));
    if (overlaps(next.left, y)) {
      ball.y = y;
      bounce(next, ball, "left");
      events.paddle = "left";
    }
  } else if (ball.vx > 0 && fromX + BALL <= rightFace && ball.x + BALL >= rightFace) {
    const y = heightAt((rightFace - BALL - fromX) / (ball.x - fromX));
    if (overlaps(next.right, y)) {
      ball.y = y;
      bounce(next, ball, "right");
      events.paddle = "right";
    }
  }

  // Out at either side: a point.
  if (ball.x + BALL < 0 || ball.x > WIDTH) {
    const scorer: Side = ball.x > WIDTH ? "left" : "right";
    next.score[scorer] += 1;
    events.point = scorer;
    next.ball = restingBall();
    next.hits = 0;
    next.serveTo = scorer === "left" ? "right" : "left";
    if (next.score[scorer] >= WINNING_SCORE) next.winner = scorer;
    else next.serveIn = SERVE_DELAY;
    return { state: next, events };
  }

  next.ball = ball;
  return { state: next, events };
}

function bounce(state: PongState, ball: Ball, side: Side): void {
  const top = side === "left" ? state.left : state.right;
  state.hits += 1;
  state.speed = speedAfter(state.hits);
  const slope = ANGLES[paddlePart(top, ball.y)];
  const direction = side === "left" ? 1 : -1;
  ball.vx = direction * state.speed;
  ball.vy = slope * state.speed;
  ball.x = side === "left" ? PADDLE_INSET + PADDLE_WIDTH : WIDTH - PADDLE_INSET - PADDLE_WIDTH - BALL;
}

// ---------- The computer player ----------

export interface Brain {
  /** Where this computer paddle is trying to put its middle. */
  aim: number;
  /** A fresh mistake is picked each time the ball changes direction. */
  error: number;
  lastDirection: number;
  /** Steps left before it reacts to a change. */
  delay: number;
}

export function newBrain(): Brain {
  return { aim: HEIGHT / 2, error: 0, lastDirection: 0, delay: 0 };
}

const SKILL: Record<Level, { speed: number; error: number; delay: number; predicts: boolean; reactsFrom: number }> = {
  easy: { speed: 1.7, error: 18, delay: 14, predicts: false, reactsFrom: 0.55 },
  medium: { speed: 2.5, error: 12, delay: 8, predicts: false, reactsFrom: 0.75 },
  hard: { speed: 2.9, error: 12, delay: 6, predicts: true, reactsFrom: 1 },
};

/** Where the ball will cross the line x, bouncing off the walls, or null if it is going the other way. */
export function predictY(ball: Ball, x: number): number | null {
  if (ball.vx === 0 || Math.sign(x - ball.x) !== Math.sign(ball.vx)) return null;
  const steps = (x - ball.x) / ball.vx;
  const span = HEIGHT - BALL;
  let y = ball.y + ball.vy * steps;
  // Fold the straight-line path back into the court, as the walls would.
  y = ((y % (2 * span)) + 2 * span) % (2 * span);
  if (y > span) y = 2 * span - y;
  return y + BALL / 2;
}

/**
 * What the computer does this step with the paddle on `side`. It is not
 * perfect on purpose: it reacts late, moves at a capped speed and aims a
 * little off, by more on easier levels.
 */
export function computerInput(state: PongState, side: Side, level: Level, brain: Brain, random: () => number = Math.random): PaddleInput {
  const skill = SKILL[level];
  const top = side === "left" ? state.left : state.right;
  const middle = top + PADDLE_HEIGHT / 2;
  const coming = side === "left" ? state.ball.vx < 0 : state.ball.vx > 0;
  const direction = Math.sign(state.ball.vx);
  if (direction !== brain.lastDirection) {
    brain.lastDirection = direction;
    brain.delay = skill.delay;
    // Usually small, sometimes large, so even Hard misses now and then.
    const spread = (random() + random() + random() - 1.5) / 1.5;
    brain.error = spread * skill.error * 1.6;
  }
  if (brain.delay > 0) {
    brain.delay -= 1;
    return 0;
  }
  const faceX = side === "left" ? PADDLE_INSET + PADDLE_WIDTH : WIDTH - PADDLE_INSET - PADDLE_WIDTH - BALL;
  const distance = side === "left" ? state.ball.x / WIDTH : 1 - state.ball.x / WIDTH;
  if (state.serveIn > 0 || !coming) {
    brain.aim = HEIGHT / 2;
  } else if (distance <= skill.reactsFrom) {
    const landing = skill.predicts ? predictY(state.ball, faceX) : state.ball.y + BALL / 2;
    brain.aim = (landing ?? HEIGHT / 2) + brain.error;
  }
  const gap = brain.aim - middle;
  if (Math.abs(gap) < 2) return 0;
  // Move at this level's speed, not the full paddle speed.
  return { toward: middle + Math.sign(gap) * Math.min(Math.abs(gap), skill.speed) };
}
