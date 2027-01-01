import { describe, expect, it } from "vitest";
import { BlocksEngine } from "./blocks/engine";
import { DIFFICULTIES, MinesweeperEngine } from "./minesweeper/engine";
import { SnakeEngine } from "./snake/engine";
import { chooseMove, emptyBoard, play } from "./tictactoe/engine";

/**
 * Every game must come out differently each time it is played. These
 * tests use the real random numbers the app uses (no fixed seed) and check
 * that many games in a row are not copies of each other.
 *
 * Each check allows for coincidence, but only by an amount so small that a
 * real repeat would be noticed: for example two identical Minesweeper
 * boards out of twenty has odds far below one in a trillion.
 */

const distinct = (values: string[]) => new Set(values).size;

describe("every game is different each time", () => {
  it("Tetris deals a different order of pieces in every new game", () => {
    const orders: string[] = [];
    for (let i = 0; i < 30; i++) {
      const game = new BlocksEngine();
      orders.push([game.active?.type, ...game.queue].join("").slice(0, 14));
    }
    expect(distinct(orders)).toBe(30);
  });

  it("Tetris deals a different order again after restarting", () => {
    const game = new BlocksEngine();
    const orders: string[] = [];
    for (let i = 0; i < 30; i++) {
      orders.push([game.active?.type, ...game.queue].join("").slice(0, 14));
      game.reset();
    }
    expect(distinct(orders)).toBe(30);
  });

  it("Minesweeper lays the mines differently in every game, even with the same first click", () => {
    for (const settings of Object.values(DIFFICULTIES)) {
      const layouts: string[] = [];
      for (let i = 0; i < 20; i++) {
        const game = new MinesweeperEngine(settings);
        game.reveal(4, 4);
        layouts.push(game.cells.map((cell) => (cell.mine ? "*" : ".")).join(""));
      }
      expect(distinct(layouts)).toBe(20);
    }
  });

  it("Minesweeper lays new mines after New game", () => {
    const game = new MinesweeperEngine(DIFFICULTIES.intermediate);
    const layouts: string[] = [];
    for (let i = 0; i < 20; i++) {
      game.reset();
      game.reveal(8, 8);
      layouts.push(game.cells.map((cell) => (cell.mine ? "*" : ".")).join(""));
    }
    expect(distinct(layouts)).toBe(20);
  });

  it("Snake puts the apples in different places in every game", () => {
    const routes: string[] = [];
    for (let i = 0; i < 20; i++) {
      const game = new SnakeEngine();
      const spots: string[] = [];
      // Record where the first five apples appear by eating each one on the spot.
      for (let apple = 0; apple < 5; apple++) {
        spots.push(`${game.food.x},${game.food.y}`);
        game.snake[0] = { ...game.food };
        // Move the food elsewhere the same way the game does after a meal.
        (game as unknown as { placeFood(): void }).placeFood();
      }
      routes.push(spots.join(" "));
    }
    expect(distinct(routes)).toBe(20);
  });

  it("the Tic Tac Toe computer opens differently from game to game on every level", () => {
    for (const level of ["easy", "medium", "hard"] as const) {
      const openings = new Set<number>();
      for (let i = 0; i < 60; i++) openings.add(chooseMove(emptyBoard(), "X", level));
      expect(openings.size).toBeGreaterThanOrEqual(4);
    }
  });

  it("the hard Tic Tac Toe computer varies its replies too, not just its openings", () => {
    const board = play(emptyBoard(), 4, "X");
    const replies = new Set<number>();
    for (let i = 0; i < 60; i++) replies.add(chooseMove(board, "O", "hard"));
    // After X takes the centre, all four corners are equally good for O.
    expect([...replies].sort()).toEqual([0, 2, 6, 8]);
  });
});
