import { describe, expect, it } from "vitest";
import {
  BALL,
  HEIGHT,
  PADDLE_HEIGHT,
  PADDLE_INSET,
  PADDLE_WIDTH,
  WIDTH,
  WINNING_SCORE,
  computerInput,
  newBrain,
  newMatch,
  paddlePart,
  predictY,
  speedAfter,
  step,
  type Level,
  type PongState,
  type Side,
} from "./engine";

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

function inPlay(overrides: Partial<PongState> = {}): PongState {
  return { ...newMatch(seeded(1)), serveIn: 0, ...overrides };
}

describe("the ball", () => {
  it("bounces off the top and bottom walls", () => {
    const state = inPlay({ ball: { x: 150, y: 1, vx: 2, vy: -3 } });
    const { state: next, events } = step(state, 0, 0);
    expect(events.wall).toBe(true);
    expect(next.ball.vy).toBeGreaterThan(0);
    expect(next.ball.y).toBeGreaterThanOrEqual(0);
    const low = inPlay({ ball: { x: 150, y: HEIGHT - BALL - 1, vx: 2, vy: 3 } });
    expect(step(low, 0, 0).state.ball.vy).toBeLessThan(0);
  });

  it("comes off the middle of a paddle flat and off the ends steep", () => {
    const paddleTop = 80;
    const face = PADDLE_INSET + PADDLE_WIDTH;
    const hitAt = (y: number) => step(inPlay({ left: paddleTop, ball: { x: face + 1, y, vx: -3, vy: 0 } }), 0, 0);
    const middle = hitAt(paddleTop + PADDLE_HEIGHT / 2 - BALL / 2 + 1);
    const top = hitAt(paddleTop - 2);
    const bottom = hitAt(paddleTop + PADDLE_HEIGHT - 2);
    expect(middle.events.paddle).toBe("left");
    expect(middle.state.ball.vx).toBeGreaterThan(0);
    expect(Math.abs(middle.state.ball.vy)).toBeLessThan(0.6);
    expect(top.state.ball.vy).toBeLessThan(-2);
    expect(bottom.state.ball.vy).toBeGreaterThan(2);
    expect(paddlePart(paddleTop, paddleTop - 10)).toBe(0);
    expect(paddlePart(paddleTop, paddleTop + 100)).toBe(7);
  });

  it("does not pass through a paddle even at top speed", () => {
    const face = WIDTH - PADDLE_INSET - PADDLE_WIDTH;
    const state = inPlay({ right: 90, ball: { x: face - BALL - 0.5, y: 100, vx: 5.6, vy: 0 } });
    expect(step(state, 0, 0).events.paddle).toBe("right");
  });

  it("speeds up after the 4th and 12th hits and then every 8, up to a top speed", () => {
    expect(speedAfter(3)).toBe(speedAfter(0));
    expect(speedAfter(4)).toBeGreaterThan(speedAfter(3));
    expect(speedAfter(12)).toBeGreaterThan(speedAfter(11));
    expect(speedAfter(19)).toBe(speedAfter(12));
    expect(speedAfter(20)).toBeGreaterThan(speedAfter(19));
    expect(speedAfter(500)).toBe(speedAfter(1000));
  });
});

describe("scoring", () => {
  it("gives the point to the other side and serves towards the side that lost it", () => {
    const state = inPlay({ left: 0, ball: { x: 1, y: 180, vx: -3, vy: 0 } });
    let next = state;
    let scored: Side | undefined;
    for (let i = 0; i < 5 && !scored; i += 1) {
      const result = step(next, 0, 0);
      next = result.state;
      scored = result.events.point;
    }
    expect(scored).toBe("right");
    expect(next.score).toEqual({ left: 0, right: 1 });
    expect(next.serveTo).toBe("left");
    expect(next.serveIn).toBeGreaterThan(0);
  });

  it("serves after a short pause", () => {
    let state = newMatch(seeded(3));
    expect(state.ball.vx).toBe(0);
    while (state.serveIn > 0) state = step(state, 0, 0).state;
    expect(Math.abs(state.ball.vx)).toBeGreaterThan(0);
  });

  it("ends the match at 11", () => {
    const state = inPlay({ score: { left: WINNING_SCORE - 1, right: 4 }, right: 0, ball: { x: WIDTH - 2, y: 190, vx: 3, vy: 0 } });
    let next = state;
    for (let i = 0; i < 5; i += 1) next = step(next, 0, 0).state;
    expect(next.winner).toBe("left");
    expect(step(next, 1, 1).state).toBe(next);
  });
});

describe("the computer", () => {
  it("works out where the ball will reach, bounces included", () => {
    const y = predictY({ x: 100, y: 100, vx: 2, vy: 2 }, 300);
    // 100 steps: 200 down from 100 would be 300, folded off the bottom wall.
    expect(y).toBeCloseTo(2 * (HEIGHT - BALL) - 300 + BALL / 2, 5);
    expect(predictY({ x: 100, y: 100, vx: -2, vy: 0 }, 300)).toBeNull();
  });

  function match(leftLevel: Level, rightLevel: Level, random: () => number): Side {
    let state = newMatch(random);
    const brains = { left: newBrain(), right: newBrain() };
    let steps = 0;
    while (!state.winner && steps < 200000) {
      const l = computerInput(state, "left", leftLevel, brains.left, random);
      const r = computerInput(state, "right", rightLevel, brains.right, random);
      state = step(state, l, r, random).state;
      steps += 1;
    }
    return state.winner!;
  }

  it("is stronger at each level, and Hard can still be beaten", () => {
    const random = seeded(11);
    let mediumWins = 0;
    let hardWins = 0;
    for (let i = 0; i < 10; i += 1) if (match("medium", "easy", random) === "left") mediumWins += 1;
    for (let i = 0; i < 10; i += 1) if (match("hard", "medium", random) === "left") hardWins += 1;
    expect(mediumWins).toBeGreaterThanOrEqual(8);
    expect(hardWins).toBeGreaterThanOrEqual(7);
    // Hard against Hard must still end: it misses sometimes.
    expect(["left", "right"]).toContain(match("hard", "hard", random));
  });

  it("never moves faster than a paddle can", () => {
    const random = seeded(5);
    let state = inPlay({ ball: { x: 160, y: 20, vx: 4, vy: 3 } });
    const brain = newBrain();
    for (let i = 0; i < 300; i += 1) {
      const before = state.right;
      state = step(state, 0, computerInput(state, "right", "hard", brain, random), random).state;
      expect(Math.abs(state.right - before)).toBeLessThanOrEqual(3.2 + 1e-9);
    }
  });
});
