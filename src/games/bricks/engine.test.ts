import { describe, expect, it } from "vitest";
import { BALLS, BRICKS_TOP, BRICK_HEIGHT, PADDLE_WIDTH, PADDLE_Y, ROW_POINTS, WIDTH, brickRect, newGame, serve, step, type BricksEvent, type BricksState } from "./engine";

const half = () => 0.5;

function playing(): BricksState {
  const state = newGame();
  serve(state, half);
  return state;
}

function run(state: BricksState, frames: number, paddle = WIDTH / 2): BricksEvent[] {
  const events: BricksEvent[] = [];
  for (let i = 0; i < frames; i += 1) events.push(...step(state, paddle, half));
  return events;
}

describe("Brick Breaker", () => {
  it("starts with 112 bricks in eight rows: red, orange, green and yellow from the top", () => {
    const state = newGame();
    expect(state.bricks).toHaveLength(112);
    expect(state.ballsLeft).toBe(BALLS);
  });

  it("scores 1 for yellow, 3 for green, 5 for orange and 7 for red", () => {
    expect(ROW_POINTS).toEqual({ yellow: 1, green: 3, orange: 5, red: 7 });
  });

  it("knocks out a brick it touches and bounces back", () => {
    const state = playing();
    const target = state.bricks.find((brick) => brick.row === 7 && brick.col === 5)!;
    const rect = brickRect(target);
    state.ball = { x: rect.x + rect.w / 2, y: rect.y + rect.h + 10, vx: 0, vy: -4 };
    const events = run(state, 5);
    expect(target.alive).toBe(false);
    expect(events.some((event) => event.kind === "brick" && event.points === 1)).toBe(true);
    expect(state.ball!.vy).toBeGreaterThan(0);
  });

  it("speeds up after the 4th hit", () => {
    const state = playing();
    const before = Math.hypot(state.ball!.vx, state.ball!.vy);
    state.hits = 3;
    const target = state.bricks.find((brick) => brick.row === 7)!;
    const rect = brickRect(target);
    state.ball = { x: rect.x + rect.w / 2, y: rect.y + rect.h + 6, vx: 0, vy: -before };
    const events = run(state, 4);
    expect(events.map((event) => event.kind)).toContain("faster");
    expect(Math.hypot(state.ball!.vx, state.ball!.vy)).toBeGreaterThan(before);
  });

  it("the edge of the paddle sends the ball off at a steeper angle than the middle", () => {
    const angleFrom = (offset: number) => {
      const state = playing();
      state.ball = { x: WIDTH / 2 + offset, y: PADDLE_Y - 8, vx: 0, vy: 4 };
      run(state, 3);
      return Math.abs(state.ball!.vx);
    };
    expect(angleFrom(PADDLE_WIDTH / 2 - 2)).toBeGreaterThan(angleFrom(0) + 2);
  });

  it("shrinks the paddle to half once the ball reaches the top wall", () => {
    const state = playing();
    state.bricks.forEach((brick) => (brick.alive = brick.col !== 3));
    state.ball = { x: brickRect(state.bricks[3]).x + 10, y: BRICKS_TOP + BRICK_HEIGHT * 8 + 20, vx: 0, vy: -5 };
    const events = run(state, 80);
    expect(events.map((event) => event.kind)).toContain("shrink");
    expect(state.paddleWidth).toBe(PADDLE_WIDTH / 2);
  });

  it("loses a ball past the paddle, and ends after three", () => {
    const state = playing();
    const events: BricksEvent[] = [];
    for (let ball = 0; ball < BALLS; ball += 1) {
      state.ball = { x: 20, y: PADDLE_Y + 20, vx: 0, vy: 5 };
      events.push(...run(state, 90, WIDTH - 40));
    }
    expect(events.filter((event) => event.kind === "lost")).toHaveLength(3);
    expect(state.over).toBe(true);
  });

  it("puts up a fresh wall when every brick is gone", () => {
    const state = playing();
    state.bricks.forEach((brick, i) => (brick.alive = i === 105));
    const rect = brickRect(state.bricks[105]);
    state.ball = { x: rect.x + rect.w / 2, y: rect.y + rect.h + 6, vx: 0, vy: -4 };
    const events = run(state, 5);
    expect(events.map((event) => event.kind)).toContain("cleared");
    expect(state.wall).toBe(2);
    expect(state.bricks.every((brick) => brick.alive)).toBe(true);
  });
});
