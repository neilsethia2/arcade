import { describe, expect, it } from "vitest";
import {
  SHAPES,
  SIZE,
  comboFactor,
  dealTray,
  emptyBoard,
  fits,
  fitsAnywhere,
  isValidSave,
  newGame,
  place,
  praise,
  restoreSave,
  type BlastState,
  type Piece,
} from "./engine";

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

const piece = (id: string, color = 1): Piece => ({ id, cells: SHAPES.find((s) => s.id === id)!.cells, color });

function withTray(state: BlastState, ids: string[]): BlastState {
  return { ...state, tray: ids.map((id) => piece(id)) };
}

describe("pieces and the board", () => {
  it("has the classic shapes, none wider or taller than 5", () => {
    expect(SHAPES.length).toBeGreaterThan(30);
    for (const shape of SHAPES) {
      for (const [r, c] of shape.cells) {
        expect(r).toBeLessThan(5);
        expect(c).toBeLessThan(5);
      }
    }
    expect(new Set(SHAPES.map((s) => s.id)).size).toBe(SHAPES.length);
  });

  it("places only on empty squares inside the board", () => {
    const board = emptyBoard();
    expect(fits(board, piece("o3").cells, 5, 5)).toBe(true);
    expect(fits(board, piece("o3").cells, 6, 5)).toBe(false);
    board[0][0] = 3;
    expect(fits(board, piece("dot").cells, 0, 0)).toBe(false);
  });

  it("deals three pieces, at least one of which fits", () => {
    const random = seeded(2);
    for (let i = 0; i < 50; i += 1) {
      const board = emptyBoard();
      for (let r = 0; r < SIZE; r += 1) for (let c = 0; c < SIZE; c += 1) if ((r + c) % 3 !== 0) board[r][c] = 1;
      const tray = dealTray(board, random);
      expect(tray).toHaveLength(3);
      expect(tray.some((p) => fitsAnywhere(board, p.cells))).toBe(true);
    }
  });
});

describe("placing and clearing", () => {
  it("scores one point per square placed", () => {
    const game = withTray(newGame(seeded(1)), ["o2", "dot", "dot"]);
    const result = place(game, 0, 0, 0)!;
    expect(result.points).toBe(4);
    expect(result.state.tray[0]).toBeNull();
  });

  it("clears a full row and a full column at the same time", () => {
    let game = withTray(newGame(seeded(1)), ["dot", "dot", "dot"]);
    const board = emptyBoard();
    for (let c = 1; c < SIZE; c += 1) board[0][c] = 2; // row 0 missing column 0
    for (let r = 1; r < SIZE; r += 1) board[r][0] = 2; // column 0 missing row 0
    board[5][5] = 4; // a spare block so the board is not emptied
    game = { ...game, board };
    const result = place(game, 0, 0, 0)!;
    expect(result.cleared).toEqual({ rows: [0], cols: [0] });
    // 15 squares cleared (they share one), two lines: 15 x 10 x 3, plus 1 for the placed square.
    expect(result.points).toBe(1 + 15 * 10 * 3);
    expect(result.state.board[0].every((cell) => cell === 0)).toBe(true);
    expect(result.state.board[5][5]).toBe(4);
    expect(praise(2)).toBe("Good!");
  });

  it("gives an all-clear bonus for emptying the board", () => {
    let game = withTray(newGame(seeded(1)), ["i4h", "dot", "dot"]);
    const board = emptyBoard();
    for (let c = 4; c < SIZE; c += 1) board[0][c] = 1;
    game = { ...game, board };
    const result = place(game, 0, 0, 0)!;
    expect(result.allClear).toBe(true);
    expect(result.points).toBe(4 + 8 * 10 * 1 + 300);
  });

  it("builds a combo over clears close together, and ends it after three misses", () => {
    let game = withTray(newGame(seeded(1)), ["dot", "dot", "dot"]);
    const fillRowButOne = (state: BlastState, row: number) => {
      const board = state.board.map((line) => line.slice());
      for (let c = 1; c < SIZE; c += 1) board[row][c] = 1;
      board[7][7] = 5;
      return { ...state, board };
    };
    game = fillRowButOne(game, 0);
    let result = place(game, 0, 0, 0)!;
    expect(result.state.combo).toBe(1);
    game = fillRowButOne(withTray(result.state, ["dot", "dot", "dot"]), 1);
    result = place(game, 0, 1, 0)!;
    expect(result.state.combo).toBe(2);
    expect(result.points).toBe(1 + Math.round(8 * 10 * comboFactor(2)));
    // Two placements without a clear keep the combo; the third ends it.
    game = withTray(result.state, ["dot", "dot", "dot"]);
    game = place(game, 0, 4, 4)!.state;
    game = place(game, 1, 4, 5)!.state;
    expect(game.combo).toBe(2);
    game = place(game, 2, 4, 6)!.state;
    expect(game.combo).toBe(0);
  });

  it("deals three new pieces when all three are placed", () => {
    let game = withTray(newGame(seeded(1)), ["dot", "dot", "dot"]);
    game = place(game, 0, 0, 0)!.state;
    game = place(game, 1, 0, 2)!.state;
    expect(game.tray.filter(Boolean)).toHaveLength(1);
    game = place(game, 2, 0, 4)!.state;
    expect(game.tray.filter(Boolean)).toHaveLength(3);
  });

  it("ends when none of the pieces left can fit", () => {
    let game = withTray(newGame(seeded(1)), ["dot", "o3", "o3"]);
    const board = emptyBoard();
    for (let r = 0; r < SIZE; r += 1) for (let c = 0; c < SIZE; c += 1) if ((r * 3 + c) % 2 === 0) board[r][c] = 1;
    game = { ...game, board };
    const result = place(game, 0, 0, 1)!;
    expect(result.state.over).toBe(true);
    expect(place(result.state, 1, 0, 0)).toBeNull();
  });

  it("refuses a piece that does not fit", () => {
    const game = withTray(newGame(seeded(1)), ["o3", "dot", "dot"]);
    expect(place(game, 0, 7, 7)).toBeNull();
  });
});

describe("saving a game in progress", () => {
  it("comes back exactly, and refuses damaged saves", () => {
    const game = place(withTray(newGame(seeded(4)), ["o2", "i3h", "l3a"]), 0, 3, 3)!.state;
    const saved = JSON.parse(JSON.stringify(game));
    expect(isValidSave(saved)).toBe(true);
    const back = restoreSave(saved);
    expect(back.board).toEqual(game.board);
    expect(back.tray.map((p) => p?.id ?? null)).toEqual(game.tray.map((p) => p?.id ?? null));
    expect(back.score).toBe(game.score);
    expect(isValidSave({ ...saved, board: [[9]] })).toBe(false);
    expect(isValidSave({ ...saved, tray: [{ id: "nope", color: 1 }, null, null] })).toBe(false);
  });
});

describe("a long game", () => {
  it("plays to the end with random legal moves and never breaks the rules", () => {
    const random = seeded(77);
    let game = newGame(random);
    let moves = 0;
    while (!game.over && moves < 2000) {
      const options: Array<[number, number, number]> = [];
      game.tray.forEach((p, slot) => {
        if (!p) return;
        for (let r = 0; r < SIZE; r += 1) for (let c = 0; c < SIZE; c += 1) if (fits(game.board, p.cells, r, c)) options.push([slot, r, c]);
      });
      expect(options.length).toBeGreaterThan(0);
      const [slot, r, c] = options[Math.floor(random() * options.length)];
      game = place(game, slot, r, c, random)!.state;
      moves += 1;
      for (let i = 0; i < SIZE; i += 1) {
        expect(game.board[i].every((cell) => cell !== 0)).toBe(false);
      }
    }
    expect(game.over).toBe(true);
    expect(game.score).toBeGreaterThan(0);
  });
});
