import { describe, expect, it } from "vitest";
import {
  BALLS,
  BRICKS_TOP,
  BRICK_HEIGHT,
  COLUMNS,
  LAYOUTS,
  LEVELS,
  PADDLE_WIDTH,
  PADDLE_Y,
  ROW_POINTS,
  STEP_SPEEDS,
  WIDTH,
  brickRect,
  buildLevel,
  breakable,
  currentSpeed,
  newGame,
  serve,
  step,
  type BricksEvent,
  type BricksState,
} from "./engine";

const half = () => 0.5;

function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };
}

function playing(): BricksState {
  const state = newGame(half);
  serve(state, half);
  return state;
}

function run(state: BricksState, frames: number, paddle = WIDTH / 2, random = half): BricksEvent[] {
  const events: BricksEvent[] = [];
  for (let i = 0; i < frames; i += 1) events.push(...step(state, paddle, random));
  return events;
}

describe("Brick Breaker", () => {
  it("level 1 is the classic wall: 112 bricks in eight rows, red, orange, green and yellow from the top", () => {
    const state = newGame();
    expect(state.bricks).toHaveLength(112);
    expect(state.bricks.every((brick) => brick.kind === "normal")).toBe(true);
    expect(state.bricks.filter((brick) => brick.row === 0).every((brick) => brick.colour === "red")).toBe(true);
    expect(state.bricks.filter((brick) => brick.row === 7).every((brick) => brick.colour === "yellow")).toBe(true);
    expect(state.ballsLeft).toBe(BALLS);
  });

  it("scores 1 for yellow, 3 for green, 5 for orange and 7 for red", () => {
    expect(ROW_POINTS).toEqual({ yellow: 1, green: 3, orange: 5, red: 7 });
  });

  it("the ball starts faster than the arcade's and gets faster each level", () => {
    const one = newGame(half);
    expect(currentSpeed(one)).toBe(STEP_SPEEDS[0]);
    expect(STEP_SPEEDS[0]).toBeGreaterThan(4);
    const five = newGame(half);
    five.level = 5;
    expect(currentSpeed(five)).toBeGreaterThan(currentSpeed(one) + 0.5);
  });

  it("knocks out a brick it touches and bounces back", () => {
    const state = playing();
    const target = state.bricks.find((brick) => brick.row === 7 && brick.col === 5)!;
    const rect = brickRect(target);
    state.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 10, vx: 0, vy: -4 }];
    const events = run(state, 5);
    expect(target.alive).toBe(false);
    expect(events.some((event) => event.kind === "brick" && event.points === 1)).toBe(true);
    expect(state.balls[0].vy).toBeGreaterThan(0);
  });

  it("speeds up after the 4th hit", () => {
    const state = playing();
    const before = Math.hypot(state.balls[0].vx, state.balls[0].vy);
    state.hits = 3;
    const target = state.bricks.find((brick) => brick.row === 7)!;
    const rect = brickRect(target);
    state.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 6, vx: 0, vy: -before }];
    const events = run(state, 4);
    expect(events.map((event) => event.kind)).toContain("faster");
    expect(Math.hypot(state.balls[0].vx, state.balls[0].vy)).toBeGreaterThan(before);
  });

  it("the edge of the paddle sends the ball off at a steeper angle than the middle", () => {
    const angleFrom = (offset: number) => {
      const state = playing();
      state.balls = [{ x: WIDTH / 2 + offset, y: PADDLE_Y - 8, vx: 0, vy: 4 }];
      run(state, 3);
      return Math.abs(state.balls[0].vx);
    };
    expect(angleFrom(PADDLE_WIDTH / 2 - 2)).toBeGreaterThan(angleFrom(0) + 2);
  });

  it("shrinks the paddle to half once the ball reaches the top wall", () => {
    const state = playing();
    state.bricks.forEach((brick) => (brick.alive = brick.col !== 3));
    state.balls = [{ x: brickRect({ row: 0, col: 3 }).x + 10, y: BRICKS_TOP + BRICK_HEIGHT * 8 + 20, vx: 0, vy: -5 }];
    const events = run(state, 80);
    expect(events.map((event) => event.kind)).toContain("shrink");
    expect(state.paddleWidth).toBe(PADDLE_WIDTH / 2);
  });

  it("loses a ball past the paddle, and ends after three", () => {
    const state = playing();
    const events: BricksEvent[] = [];
    for (let ball = 0; ball < BALLS; ball += 1) {
      state.balls = [{ x: 20, y: PADDLE_Y + 20, vx: 0, vy: 5 }];
      events.push(...run(state, 90, WIDTH - 40));
    }
    expect(events.filter((event) => event.kind === "lost")).toHaveLength(3);
    expect(state.over).toBe(true);
  });

  it("clearing a level builds the next one with a new layout", () => {
    const state = playing();
    state.bricks.forEach((brick, i) => (brick.alive = i === 105));
    const rect = brickRect(state.bricks[105]);
    state.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 6, vx: 0, vy: -4 }];
    const events = run(state, 5);
    expect(events.map((event) => event.kind)).toContain("cleared");
    expect(state.level).toBe(2);
    expect(state.layout).not.toBe("Classic");
    expect(state.bricks.some(breakable)).toBe(true);
  });

  it("there are more than ten different layouts, and later levels have more special bricks", () => {
    expect(LAYOUTS.length).toBeGreaterThanOrEqual(LEVELS);
    const specials = (level: number) => {
      let total = 0;
      for (let seed = 1; seed <= 40; seed += 1) total += buildLevel(level, seeded(seed)).bricks.filter((brick) => brick.kind === "tough" || brick.kind === "steel").length;
      return total;
    };
    expect(specials(9)).toBeGreaterThan(specials(2) * 1.5);
    expect(specials(2)).toBeGreaterThan(0);
  });

  it("every level from 2 to 10 can be cleared: steel never touches other steel, and every layout has bricks to break", () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      for (let level = 2; level <= LEVELS; level += 1) {
        const { bricks } = buildLevel(level, seeded(seed * 31 + level));
        expect(bricks.filter(breakable).length).toBeGreaterThan(15);
        const steel = bricks.filter((brick) => brick.kind === "steel");
        for (const a of steel) for (const b of steel) if (a !== b) expect(Math.abs(a.row - b.row) > 1 || Math.abs(a.col - b.col) > 1).toBe(true);
        expect(bricks.every((brick) => brick.col >= 0 && brick.col < COLUMNS)).toBe(true);
        expect(bricks.filter((brick) => brick.kind === "prize").length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("a tough brick takes two hits and steel never breaks", () => {
    const state = playing();
    const tough = state.bricks.find((brick) => brick.row === 7 && brick.col === 4)!;
    tough.kind = "tough";
    tough.hp = 2;
    tough.max = 2;
    const rect = brickRect(tough);
    state.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 6, vx: 0, vy: -4 }];
    const first = run(state, 4);
    expect(first.map((event) => event.kind)).toContain("dent");
    expect(tough.alive).toBe(true);
    state.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 6, vx: 0, vy: -4 }];
    run(state, 4);
    expect(tough.alive).toBe(false);

    const steel = state.bricks.find((brick) => brick.row === 7 && brick.col === 9)!;
    steel.kind = "steel";
    steel.hp = Infinity;
    const steelRect = brickRect(steel);
    for (let i = 0; i < 5; i += 1) {
      state.balls = [{ x: steelRect.x + steelRect.w / 2, y: steelRect.y + steelRect.h + 6, vx: 0, vy: -4 }];
      run(state, 4);
    }
    expect(steel.alive).toBe(true);
  });

  it("a bomb brick breaks the bricks around it", () => {
    const state = playing();
    const bomb = state.bricks.find((brick) => brick.row === 7 && brick.col === 6)!;
    bomb.kind = "bomb";
    const rect = brickRect(bomb);
    state.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 6, vx: 0, vy: -4 }];
    const events = run(state, 4);
    expect(events.map((event) => event.kind)).toContain("bomb");
    const around = state.bricks.filter((brick) => Math.abs(brick.row - 7) <= 1 && Math.abs(brick.col - 6) <= 1);
    expect(around.every((brick) => !brick.alive)).toBe(true);
  });

  it("a prize brick drops a capsule, and Multi-ball gives three balls", () => {
    const state = playing();
    const prize = state.bricks.find((brick) => brick.row === 7 && brick.col === 2)!;
    prize.kind = "prize";
    const rect = brickRect(prize);
    state.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 6, vx: 0, vy: -4 }];
    run(state, 4);
    expect(state.capsules).toHaveLength(1);
    state.capsules[0].power = "multi";
    state.capsules[0].x = WIDTH / 2;
    state.balls = [{ x: WIDTH / 2, y: 300, vx: 0, vy: -4 }];
    const events = run(state, 300, WIDTH / 2);
    expect(events.find((event) => event.kind === "capsule")).toMatchObject({ power: "multi" });
    expect(events.filter((event) => event.kind === "lost")).toHaveLength(0);
  });

  it("losing one of several balls doesn't cost a life", () => {
    const state = playing();
    state.balls = [
      { x: 20, y: PADDLE_Y + 20, vx: 0, vy: 5 },
      { x: 200, y: 300, vx: 1, vy: -4 },
    ];
    const events = run(state, 20, WIDTH - 40);
    expect(events.map((event) => event.kind)).not.toContain("lost");
    expect(state.ballsLeft).toBe(BALLS);
    expect(state.balls).toHaveLength(1);
  });

  it("an auto-player clears several levels without the ball getting stuck or escaping", () => {
    const random = seeded(7);
    const state = newGame(random);
    state.ballsLeft = 99;
    let frames = 0;
    let aim = 0;
    const layouts = new Set<string>();
    while (state.level <= 4 && frames < 60 * 60 * 20) {
      layouts.add(state.layout);
      // Like a person, it hits the ball with a different part of the paddle each time.
      const target = state.balls.length ? state.balls.reduce((low, ball) => (ball.y > low.y ? ball : low)).x + aim : WIDTH / 2;
      if (step(state, target, random).some((event) => event.kind === "paddle")) aim = (random() - 0.5) * state.paddleWidth * 0.8;
      for (const ball of state.balls) {
        expect(ball.x).toBeGreaterThanOrEqual(0);
        expect(ball.x).toBeLessThanOrEqual(WIDTH);
        expect(ball.y).toBeGreaterThan(40);
      }
      frames += 1;
    }
    expect(state.level).toBeGreaterThan(4);
    expect(layouts.size).toBe(4);
  }, 60_000);
});
