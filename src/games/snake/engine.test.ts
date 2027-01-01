import { describe, expect, it } from "vitest";
import { COLS, MODES, ROWS, SnakeEngine } from "./engine";

function seeded(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function newGame(mode: "classic" | "fast" = "classic"): SnakeEngine {
  return new SnakeEngine(mode, seeded());
}

/** Moves the food far from the action so a test can steer without eating by accident. */
function parkFood(game: SnakeEngine): void {
  game.food = { x: COLS - 1, y: ROWS - 1 };
}

describe("starting", () => {
  it("starts as a four-square snake facing right, waiting for a key", () => {
    const game = newGame();
    expect(game.snake).toHaveLength(4);
    expect(game.direction).toBe("right");
    expect(game.status).toBe("ready");
    expect(game.tick(10_000)).toBe(0);
  });

  it("puts the first food on an empty square inside the field", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const game = new SnakeEngine("classic", seeded(seed));
      expect(game.food.x).toBeGreaterThanOrEqual(0);
      expect(game.food.x).toBeLessThan(COLS);
      expect(game.food.y).toBeGreaterThanOrEqual(0);
      expect(game.food.y).toBeLessThan(ROWS);
      expect(game.snake.some((p) => p.x === game.food.x && p.y === game.food.y)).toBe(false);
    }
  });

  it("starts moving on the first turn", () => {
    const game = newGame();
    game.turn("up");
    expect(game.status).toBe("playing");
  });

  it("does not start by turning straight back on itself", () => {
    const game = newGame();
    game.turn("left");
    expect(game.status).toBe("ready");
  });
});

describe("moving", () => {
  it("moves one square per step and keeps its length", () => {
    const game = newGame();
    parkFood(game);
    const head = { ...game.snake[0] };
    game.start();
    game.step();
    expect(game.snake[0]).toEqual({ x: head.x + 1, y: head.y });
    expect(game.snake).toHaveLength(4);
  });

  it("steps once per interval of time", () => {
    const game = newGame();
    parkFood(game);
    game.start();
    expect(game.tick(game.interval - 1)).toBe(0);
    expect(game.tick(1)).toBe(1);
    expect(game.tick(game.interval * 3)).toBe(3);
  });

  it("turns on the next step", () => {
    const game = newGame();
    parkFood(game);
    const head = { ...game.snake[0] };
    game.turn("down");
    game.step();
    expect(game.snake[0]).toEqual({ x: head.x, y: head.y + 1 });
  });

  it("ignores a turn straight back on itself", () => {
    const game = newGame();
    parkFood(game);
    game.start();
    game.turn("left");
    game.step();
    expect(game.direction).toBe("right");
    expect(game.status).toBe("playing");
  });

  it("remembers two quick turns and applies them one step at a time", () => {
    const game = newGame();
    parkFood(game);
    const head = { ...game.snake[0] };
    game.turn("up");
    game.turn("left");
    game.step();
    expect(game.snake[0]).toEqual({ x: head.x, y: head.y - 1 });
    game.step();
    expect(game.snake[0]).toEqual({ x: head.x - 1, y: head.y - 1 });
    expect(game.status).toBe("playing");
  });

  it("cannot be tricked into reversing with two quick turns", () => {
    const game = newGame();
    parkFood(game);
    game.start();
    // Up then down in the same instant must not become "down, into itself".
    game.turn("up");
    game.turn("down");
    game.step();
    game.step();
    expect(game.direction).toBe("up");
    expect(game.status).toBe("playing");
  });
});

describe("eating", () => {
  it("grows by one, scores and gets new food", () => {
    const game = newGame();
    const head = game.snake[0];
    game.food = { x: head.x + 1, y: head.y };
    game.start();
    expect(game.step()).toBe(true);
    expect(game.snake).toHaveLength(5);
    expect(game.score).toBe(MODES.classic.pointsPerFood);
    expect(game.snake.some((p) => p.x === game.food.x && p.y === game.food.y)).toBe(false);
  });

  it("speeds up as it eats, down to a limit", () => {
    const game = newGame();
    const start = game.interval;
    game.eaten = 5;
    expect(game.interval).toBe(start - 5 * MODES.classic.speedUp);
    game.eaten = 1000;
    expect(game.interval).toBe(MODES.classic.minInterval);
  });

  it("is quicker and worth more in fast mode", () => {
    expect(newGame("fast").interval).toBeLessThan(newGame("classic").interval);
    expect(MODES.fast.pointsPerFood).toBeGreaterThan(MODES.classic.pointsPerFood);
  });
});

describe("dying", () => {
  it("dies on hitting a wall", () => {
    const game = newGame();
    parkFood(game);
    game.turn("up");
    for (let i = 0; i < ROWS; i++) game.step();
    expect(game.status).toBe("over");
    expect(game.causeOfDeath).toBe("wall");
    // The snake stays where it was when it died, inside the field.
    expect(game.snake.every((p) => p.y >= 0 && p.y < ROWS)).toBe(true);
  });

  it("dies on running into its own body", () => {
    const game = newGame();
    parkFood(game);
    // A long snake curled so that turning down, left, up bites its own side.
    game.snake = [
      { x: 10, y: 5 },
      { x: 9, y: 5 },
      { x: 8, y: 5 },
      { x: 8, y: 6 },
      { x: 8, y: 7 },
      { x: 9, y: 7 },
      { x: 10, y: 7 },
      { x: 11, y: 7 },
    ];
    game.start();
    game.turn("down");
    game.step();
    game.turn("left");
    game.step();
    game.turn("up");
    game.step();
    expect(game.status).toBe("over");
    expect(game.causeOfDeath).toBe("self");
  });

  it("may move into the square its tail is leaving", () => {
    const game = newGame();
    parkFood(game);
    // A 2x2 loop: the head is about to step where the tail currently is.
    game.snake = [
      { x: 5, y: 5 },
      { x: 5, y: 6 },
      { x: 6, y: 6 },
      { x: 6, y: 5 },
    ];
    game.direction = "up";
    game.start();
    game.turn("right");
    game.step();
    expect(game.status).toBe("playing");
    expect(game.snake[0]).toEqual({ x: 6, y: 5 });
  });

  it("ignores input and time once dead, and restarts cleanly", () => {
    const game = newGame();
    parkFood(game);
    game.turn("up");
    for (let i = 0; i < ROWS; i++) game.step();
    const frozen = JSON.stringify(game.snake);
    game.turn("left");
    game.tick(5000);
    expect(JSON.stringify(game.snake)).toBe(frozen);

    game.reset();
    expect(game.status).toBe("ready");
    expect(game.score).toBe(0);
    expect(game.snake).toHaveLength(4);
  });
});
