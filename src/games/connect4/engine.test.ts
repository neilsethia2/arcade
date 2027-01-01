import { describe, expect, it } from "vitest";
import { COLS, ROWS, chooseColumn, drop, isFull, landingRow, legalColumns, newGame, type C4State, type Disc, type Level } from "./engine";

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

const play = (moves: number[], first: Disc = 1): C4State => moves.reduce((state, col) => drop(state, col), newGame(first));

describe("the rules", () => {
  it("drops discs to the lowest empty space and alternates turns", () => {
    const game = play([3, 3]);
    expect(game.cells[0][3]).toBe(1);
    expect(game.cells[1][3]).toBe(2);
    expect(game.turn).toBe(1);
    expect(landingRow(game, 3)).toBe(2);
  });

  it("refuses a full column", () => {
    const game = play([0, 0, 0, 0, 0, 0]);
    expect(landingRow(game, 0)).toBe(-1);
    expect(drop(game, 0)).toBe(game);
    expect(legalColumns(game)).not.toContain(0);
  });

  it("wins with four across, down and both diagonals", () => {
    expect(play([0, 0, 1, 1, 2, 2, 3]).winner).toBe(1);
    expect(play([0, 1, 0, 1, 0, 1, 0]).winner).toBe(1);
    // Rising diagonal for player 1: (0,0) (1,1) (2,2) (3,3).
    expect(play([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]).winner).toBe(1);
    // Falling diagonal for player 1: (3,0) (2,1) (1,2) (0,3).
    expect(play([3, 2, 2, 1, 1, 0, 1, 0, 0, 6, 0]).winner).toBe(1);
  });

  it("marks the winning cells", () => {
    const game = play([0, 0, 1, 1, 2, 2, 3]);
    expect(game.line.map(([r, c]) => `${r},${c}`).sort()).toEqual(["0,0", "0,1", "0,2", "0,3"]);
  });

  it("stops after a win", () => {
    const game = play([0, 0, 1, 1, 2, 2, 3]);
    expect(drop(game, 5)).toBe(game);
    expect(legalColumns(game)).toEqual([]);
  });

  it("knows a full board is a draw", () => {
    // A known drawn filling pattern: columns filled in a pairing that never makes four.
    const order = [0, 1, 0, 1, 0, 1, 2, 3, 2, 3, 2, 3, 1, 0, 1, 0, 1, 0, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 6, 4, 5, 4, 5, 4, 5, 6, 6, 6, 6, 6];
    let game = newGame();
    for (const col of order) game = drop(game, col);
    expect(game.moves).toBe(ROWS * COLS);
    expect(isFull(game)).toBe(true);
    expect(game.winner).toBeNull();
  });
});

describe("the computer", () => {
  it("takes a win rather than blocking", () => {
    // Player 1 has three up column 6; player 2 threatens column 3. Player 1 to move wins.
    const game = play([6, 0, 6, 1, 6, 2]);
    expect(game.turn).toBe(1);
    for (const level of ["medium", "hard"] as Level[]) expect(chooseColumn(game, level)).toBe(6);
  });

  it("blocks an open three on Medium and Hard", () => {
    const game = play([0, 6, 1, 6, 2]);
    for (const level of ["medium", "hard"] as Level[]) expect(chooseColumn(game, level)).toBe(3);
  });

  it("opens in the middle on Hard", () => {
    expect(chooseColumn(newGame(), "hard", () => 0.9)).toBe(3);
  });

  function match(first: Level, second: Level, random: () => number): Disc | null {
    let game = newGame(random() < 0.5 ? 1 : 2);
    const levels: Record<Disc, Level> = { 1: first, 2: second };
    // Fixed depths with no clock, so the result does not depend on how busy the computer is:
    // Medium looks 4 moves ahead as in the app; Hard gets 8 here (the app gives it up to 12).
    while (game.winner === null && !isFull(game)) {
      const level = levels[game.turn];
      const depth = level === "hard" ? 8 : level === "medium" ? 4 : undefined;
      game = drop(game, chooseColumn(game, level, random, Infinity, depth));
    }
    return game.winner;
  }

  it("Medium beats Easy almost always", () => {
    const random = seeded(4);
    let wins = 0;
    for (let i = 0; i < 20; i += 1) if (match("medium", "easy", random) === 1) wins += 1;
    expect(wins).toBeGreaterThanOrEqual(18);
  });

  it("Hard beats Medium most of the time", () => {
    const random = seeded(8);
    let hard = 0;
    let medium = 0;
    for (let i = 0; i < 6; i += 1) {
      const winner = match("hard", "medium", random);
      if (winner === 1) hard += 1;
      if (winner === 2) medium += 1;
    }
    expect(hard).toBeGreaterThan(medium);
  }, 30000);

  it("always plays a legal column", () => {
    const random = seeded(12);
    let game = newGame();
    while (game.winner === null && !isFull(game)) {
      const col = chooseColumn(game, "easy", random);
      expect(legalColumns(game)).toContain(col);
      game = drop(game, col);
    }
  });
});

it("uses a 7 by 6 board", () => {
  expect(COLS).toBe(7);
  expect(ROWS).toBe(6);
});
