import { describe, expect, it } from "vitest";
import {
  BlocksEngine,
  COLS,
  HIDDEN_ROWS,
  PIECE_TYPES,
  ROWS,
  SHAPES,
  fallInterval,
  type ActivePiece,
  type PieceType,
} from "./engine";

/** A repeatable stand-in for Math.random, so every test run deals the same pieces. */
function seeded(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function newGame(seed = 1): BlocksEngine {
  return new BlocksEngine(seeded(seed));
}

const VISIBLE = ROWS - HIDDEN_ROWS;

/** Fills a row completely except for the given columns. Row 0 here means the floor. */
function fillRowFromFloor(game: BlocksEngine, fromFloor: number, gaps: number[]): void {
  const row = ROWS - 1 - fromFloor;
  for (let col = 0; col < COLS; col++) {
    game.board[row][col] = gaps.includes(col) ? null : "J";
  }
}

function place(game: BlocksEngine, piece: ActivePiece): void {
  game.active = piece;
}

/** A vertical long bar standing in the given column, high above the stack. */
function verticalBar(col: number): ActivePiece {
  // In rotation 1 the bar occupies the third column of its box.
  return { type: "I", rotation: 1, x: col - 2, y: HIDDEN_ROWS };
}

const sortCells = (cells: Array<[number, number]>) => [...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0]);

describe("pieces", () => {
  it("has seven pieces of four squares in every rotation", () => {
    expect(PIECE_TYPES).toHaveLength(7);
    for (const type of PIECE_TYPES) {
      expect(SHAPES[type]).toHaveLength(4);
      for (const rotation of SHAPES[type]) expect(rotation).toHaveLength(4);
    }
  });

  it("returns to the same squares after four quarter turns", () => {
    const game = newGame();
    place(game, { type: "T", rotation: 0, x: 3, y: HIDDEN_ROWS + 5 });
    const before = sortCells(game.cellsFor(game.active as ActivePiece));
    for (let i = 0; i < 4; i++) expect(game.rotate(1)).toBe(true);
    expect(sortCells(game.cellsFor(game.active as ActivePiece))).toEqual(before);
  });

  it("rotates both ways", () => {
    const game = newGame();
    place(game, { type: "L", rotation: 0, x: 3, y: HIDDEN_ROWS + 5 });
    game.rotate(1);
    expect(game.active?.rotation).toBe(1);
    game.rotate(-1);
    game.rotate(-1);
    expect(game.active?.rotation).toBe(3);
  });

  it("does not rotate the square piece", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: HIDDEN_ROWS + 5 });
    expect(game.rotate(1)).toBe(false);
  });
});

describe("seven-bag dealing", () => {
  it("deals each of the seven pieces exactly once in the first seven", () => {
    for (const seed of [1, 2, 3, 99]) {
      const game = newGame(seed);
      const firstSeven = [(game.active as ActivePiece).type, ...game.queue.slice(0, 6)];
      expect([...firstSeven].sort()).toEqual([...PIECE_TYPES].sort());
    }
  });

  it("deals every piece equally often over many bags", () => {
    const game = newGame(7);
    const counts = Object.fromEntries(PIECE_TYPES.map((type) => [type, 0])) as Record<PieceType, number>;
    for (let i = 0; i < 70; i++) {
      counts[(game.active as ActivePiece).type]++;
      game.hardDrop();
      // Keep the field empty so the game never ends during the count.
      for (const row of game.board) row.fill(null);
    }
    for (const type of PIECE_TYPES) expect(counts[type]).toBe(10);
  });

  it("shows the next five pieces", () => {
    const game = newGame();
    expect(game.preview).toHaveLength(5);
    const upcoming = game.preview[0];
    game.hardDrop();
    expect(game.active?.type).toBe(upcoming);
  });
});

describe("moving", () => {
  it("starts each piece in the middle, at the top of the field", () => {
    const game = newGame();
    const cells = game.cellsFor(game.active as ActivePiece);
    for (const [x, y] of cells) {
      expect(x).toBeGreaterThanOrEqual(3);
      expect(x).toBeLessThanOrEqual(6);
      expect(y).toBeLessThanOrEqual(HIDDEN_ROWS + 1);
    }
    // At least part of the new piece is already visible.
    expect(cells.some(([, y]) => y >= HIDDEN_ROWS)).toBe(true);
  });

  it("stops at the left and right walls", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: HIDDEN_ROWS + 5 });
    let moves = 0;
    while (game.move(-1)) moves++;
    expect(moves).toBe(4);
    expect(game.active?.x).toBe(0);
    moves = 0;
    while (game.move(1)) moves++;
    expect(moves).toBe(8);
    expect(game.active?.x).toBe(COLS - 2);
  });

  it("cannot move into locked squares", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: ROWS - 2 });
    game.board[ROWS - 1][3] = "J";
    expect(game.move(-1)).toBe(false);
    expect(game.move(1)).toBe(true);
  });

  it("nudges a rotating piece away from the wall (wall kick)", () => {
    const game = newGame();
    place(game, verticalBar(0));
    expect(game.rotate(1)).toBe(true);
    const columns = game
      .cellsFor(game.active as ActivePiece)
      .map(([x]) => x)
      .sort((a, b) => a - b);
    expect(columns).toEqual([0, 1, 2, 3]);
  });

  it("refuses a rotation when no nudge makes it fit", () => {
    const game = newGame();
    // A vertical bar in a one-column well with solid walls either side.
    for (let row = HIDDEN_ROWS; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) game.board[row][col] = col === 5 ? null : "J";
    }
    place(game, { type: "I", rotation: 1, x: 3, y: ROWS - 4 });
    expect(game.rotate(1)).toBe(false);
    expect(game.rotate(-1)).toBe(false);
    expect(game.active?.rotation).toBe(1);
  });
});

describe("dropping", () => {
  it("shows a ghost where the piece will land", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: HIDDEN_ROWS });
    expect(game.ghost).toEqual({ type: "O", rotation: 0, x: 4, y: ROWS - 2 });
  });

  it("hard drop lands on the ghost, locks at once and scores two points a row", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: HIDDEN_ROWS });
    const next = game.preview[0];
    game.hardDrop();
    expect(game.score).toBe((VISIBLE - 2) * 2);
    expect(game.board[ROWS - 1][4]).toBe("O");
    expect(game.board[ROWS - 2][5]).toBe("O");
    expect(game.active?.type).toBe(next);
    expect(game.lockCount).toBe(1);
  });

  it("soft drop moves one row for one point", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: HIDDEN_ROWS });
    expect(game.softDrop()).toBe(true);
    expect(game.active?.y).toBe(HIDDEN_ROWS + 1);
    expect(game.score).toBe(1);
  });

  it("soft drop does nothing once the piece is on the floor", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: ROWS - 2 });
    expect(game.softDrop()).toBe(false);
    expect(game.score).toBe(0);
  });
});

describe("gravity and locking", () => {
  it("falls one row per interval", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: HIDDEN_ROWS });
    game.tick(fallInterval(1) - 1);
    expect(game.active?.y).toBe(HIDDEN_ROWS);
    game.tick(1);
    expect(game.active?.y).toBe(HIDDEN_ROWS + 1);
  });

  it("falls faster at higher levels", () => {
    expect(fallInterval(1)).toBe(1000);
    for (let level = 1; level < 20; level++) {
      expect(fallInterval(level + 1)).toBeLessThan(fallInterval(level));
    }
    expect(fallInterval(50)).toBe(fallInterval(20));
  });

  it("waits half a second on the floor before locking", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: ROWS - 2 });
    game.tick(499);
    expect(game.lockCount).toBe(0);
    game.tick(1);
    expect(game.lockCount).toBe(1);
    expect(game.board[ROWS - 1][4]).toBe("O");
  });

  it("restarts the wait when the piece is moved", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: ROWS - 2 });
    game.tick(400);
    game.move(1);
    game.tick(400);
    expect(game.lockCount).toBe(0);
    game.tick(100);
    expect(game.lockCount).toBe(1);
    expect(game.board[ROWS - 1][5]).toBe("O");
  });

  it("stops restarting the wait after fifteen moves, so a piece cannot be stalled forever", () => {
    const game = newGame();
    place(game, { type: "O", rotation: 0, x: 4, y: ROWS - 2 });
    // Shuffle left and right far more often than the allowance permits.
    // (The first move after the test places the piece does not count,
    // because the piece has just reached a new lowest row.)
    let moves = 0;
    while (game.lockCount === 0 && moves < 100) {
      game.move(moves % 2 === 0 ? 1 : -1);
      game.tick(10);
      moves++;
    }
    expect(game.lockCount).toBe(1);
    expect(moves).toBe(16);
  });
});

describe("clearing lines and scoring", () => {
  it("clears a full row, scores 100 and moves everything above down", () => {
    const game = newGame();
    fillRowFromFloor(game, 0, [0, 1, 2, 3]);
    game.board[ROWS - 2][9] = "Z";
    place(game, { type: "I", rotation: 0, x: 0, y: HIDDEN_ROWS });
    const dropRows = (game.ghost as ActivePiece).y - HIDDEN_ROWS;
    game.hardDrop();

    expect(game.lines).toBe(1);
    expect(game.score).toBe(dropRows * 2 + 100);
    expect(game.lastClear?.lines).toBe(1);
    expect(game.lastClear?.rows).toEqual([VISIBLE - 1]);
    // The lone square that sat one row up is now on the floor.
    expect(game.board[ROWS - 1][9]).toBe("Z");
    expect(game.board[ROWS - 1].filter((cell) => cell !== null)).toHaveLength(1);
  });

  it("scores 300, 500 and 800 for two, three and four rows at once", () => {
    for (const [rows, points] of [
      [2, 300],
      [3, 500],
      [4, 800],
    ] as const) {
      const game = newGame();
      for (let i = 0; i < rows; i++) fillRowFromFloor(game, i, [0]);
      // A spare block above, so the field is not left empty (that would be a perfect clear).
      game.board[ROWS - 1 - rows][9] = "Z";
      place(game, verticalBar(0));
      const dropRows = (game.ghost as ActivePiece).y - HIDDEN_ROWS;
      game.hardDrop();
      expect(game.lines).toBe(rows);
      expect(game.score - dropRows * 2).toBe(points);
    }
  });

  it("pays half as much again for back-to-back four-row clears", () => {
    const game = newGame();
    game.board[ROWS - 9][9] = "Z";
    for (let i = 0; i < 4; i++) fillRowFromFloor(game, i, [0]);
    place(game, verticalBar(0));
    game.hardDrop();
    expect(game.lastClear?.backToBack).toBe(false);

    for (let i = 0; i < 4; i++) fillRowFromFloor(game, i, [0]);
    place(game, verticalBar(0));
    game.hardDrop();
    expect(game.lastClear?.backToBack).toBe(true);
    // 800 x 1.5 for back-to-back, plus 50 for the second clear in a row.
    expect(game.lastClear?.points).toBe(1200 + 50);
  });

  it("ends a back-to-back run with an ordinary clear", () => {
    const game = newGame();
    for (let i = 0; i < 4; i++) fillRowFromFloor(game, i, [0]);
    place(game, verticalBar(0));
    game.hardDrop();
    expect(game.backToBack).toBe(true);

    fillRowFromFloor(game, 0, [0, 1, 2, 3]);
    place(game, { type: "I", rotation: 0, x: 0, y: HIDDEN_ROWS });
    game.hardDrop();
    expect(game.backToBack).toBe(false);
  });

  it("adds a growing bonus for clears on consecutive pieces (combo)", () => {
    const game = newGame();
    game.board[ROWS - 5][9] = "Z";
    const points: number[] = [];
    for (let i = 0; i < 3; i++) {
      fillRowFromFloor(game, 0, [0, 1, 2, 3]);
      place(game, { type: "I", rotation: 0, x: 0, y: HIDDEN_ROWS });
      game.hardDrop();
      points.push(game.lastClear?.points ?? -1);
    }
    expect(points).toEqual([100, 150, 200]);
    expect(game.combo).toBe(2);
  });

  it("resets the combo when a piece clears nothing", () => {
    const game = newGame();
    fillRowFromFloor(game, 0, [0, 1, 2, 3]);
    place(game, { type: "I", rotation: 0, x: 0, y: HIDDEN_ROWS });
    game.hardDrop();
    expect(game.combo).toBe(0);

    place(game, { type: "O", rotation: 0, x: 4, y: HIDDEN_ROWS });
    game.hardDrop();
    expect(game.combo).toBe(-1);
    expect(game.lastClear).toBeNull();
  });

  it("recognises a T-spin double and scores 1200", () => {
    const game = newGame();
    const floor = ROWS - 1;
    fillRowFromFloor(game, 0, [4]);
    fillRowFromFloor(game, 1, [3, 4, 5]);
    game.board[floor - 2][3] = "J"; // the overhang the T has to spin under

    place(game, { type: "T", rotation: 1, x: 3, y: floor - 2 });
    expect(game.rotate(1)).toBe(true);
    game.hardDrop();

    expect(game.lastClear).toMatchObject({ lines: 2, tSpin: true, points: 1200 });
    expect(game.backToBack).toBe(true);
  });

  it("does not call it a T-spin when the T was simply dropped in", () => {
    const game = newGame();
    fillRowFromFloor(game, 0, [4]);
    fillRowFromFloor(game, 1, [3, 4, 5]);
    game.board[ROWS - 3][9] = "Z";
    place(game, { type: "T", rotation: 2, x: 3, y: HIDDEN_ROWS });
    game.hardDrop();
    expect(game.lastClear).toMatchObject({ lines: 2, tSpin: false, points: 300 });
  });

  it("scores a mini T-spin single at 200 when the T's pointed side is open", () => {
    const game = newGame();
    const floor = ROWS - 1;
    fillRowFromFloor(game, 0, [4, 5]);
    fillRowFromFloor(game, 1, [3, 4, 5]);
    game.board[floor - 2][3] = "J";
    game.board[floor - 2][5] = "J";
    place(game, { type: "T", rotation: 1, x: 3, y: floor - 2 });
    expect(game.rotate(1)).toBe(true);
    game.hardDrop();
    expect(game.lastClear).toMatchObject({ lines: 1, tSpin: true, mini: true, points: 200 });
    expect(game.backToBack).toBe(true);
  });

  it("adds a perfect-clear bonus when a Tetris empties the field", () => {
    const game = newGame();
    for (let i = 0; i < 4; i++) fillRowFromFloor(game, i, [0]);
    place(game, verticalBar(0));
    game.hardDrop();
    // 800 for the Tetris plus 2000 for leaving nothing behind.
    expect(game.lastClear).toMatchObject({ lines: 4, perfectClear: true, points: 2800 });
  });

  it("multiplies line points by the level", () => {
    const game = new BlocksEngine(seeded(), 5);
    expect(game.level).toBe(5);
    game.board[ROWS - 2][9] = "Z";
    fillRowFromFloor(game, 0, [0, 1, 2, 3]);
    place(game, { type: "I", rotation: 0, x: 0, y: HIDDEN_ROWS });
    game.hardDrop();
    expect(game.lastClear?.points).toBe(500);
  });

  it("goes up a level every ten lines", () => {
    const game = newGame();
    for (let batch = 0; batch < 3; batch++) {
      for (let i = 0; i < 4; i++) fillRowFromFloor(game, i, [0]);
      place(game, verticalBar(0));
      game.hardDrop();
    }
    expect(game.lines).toBe(12);
    expect(game.level).toBe(2);
  });
});

describe("hold", () => {
  it("stores the piece and brings out the next one", () => {
    const game = newGame();
    const first = (game.active as ActivePiece).type;
    const second = game.preview[0];
    expect(game.hold()).toBe(true);
    expect(game.held).toBe(first);
    expect(game.active?.type).toBe(second);
  });

  it("can only be used once per piece", () => {
    const game = newGame();
    game.hold();
    expect(game.hold()).toBe(false);
    game.hardDrop();
    expect(game.canHold).toBe(true);
  });

  it("swaps with the held piece the second time", () => {
    const game = newGame();
    const first = (game.active as ActivePiece).type;
    game.hold();
    const second = (game.active as ActivePiece).type;
    game.hardDrop();
    for (const row of game.board) row.fill(null);
    expect(game.hold()).toBe(true);
    expect(game.active?.type).toBe(first);
    expect(game.held).not.toBe(first);
    expect(second).not.toBe(first);
  });

  it("puts a swapped-in piece back at the top", () => {
    const game = newGame();
    for (let i = 0; i < 6; i++) game.softDrop();
    game.hold();
    expect((game.active as ActivePiece).y).toBeLessThanOrEqual(HIDDEN_ROWS);
  });
});

describe("game over and restart", () => {
  it("ends when there is no room for a new piece", () => {
    const game = newGame();
    let drops = 0;
    while (game.status === "playing" && drops < 200) {
      game.hardDrop();
      drops++;
    }
    expect(game.status).toBe("over");
    expect(game.active).toBeNull();
    // Stacking pieces in the middle fills 20 rows within a few dozen drops.
    expect(drops).toBeLessThan(60);
  });

  it("ignores every action once the game is over", () => {
    const game = newGame();
    while (game.status === "playing") game.hardDrop();
    const score = game.score;
    expect(game.move(1)).toBe(false);
    expect(game.rotate(1)).toBe(false);
    expect(game.hold()).toBe(false);
    game.hardDrop();
    game.tick(5000);
    expect(game.score).toBe(score);
  });

  it("starts completely fresh on reset", () => {
    const game = newGame();
    while (game.status === "playing") game.hardDrop();
    game.reset();
    expect(game.status).toBe("playing");
    expect(game.score).toBe(0);
    expect(game.lines).toBe(0);
    expect(game.level).toBe(1);
    expect(game.held).toBeNull();
    expect(game.board.flat().every((cell) => cell === null)).toBe(true);
    expect(game.active).not.toBeNull();
  });

  it("only ever returns twenty visible rows of ten", () => {
    const game = newGame();
    expect(game.visibleBoard).toHaveLength(20);
    expect(game.visibleBoard.every((row) => row.length === 10)).toBe(true);
  });
});

describe("saving and carrying on", () => {
  it("carries on exactly where it was left", () => {
    const game = newGame(3);
    fillRowFromFloor(game, 0, [0, 1]);
    game.move(1);
    game.hold();
    game.hardDrop();
    const saved = JSON.parse(JSON.stringify(game.snapshot()));

    const later = newGame(99);
    expect(later.restore(saved)).toBe(true);
    expect(later.board).toEqual(game.board);
    expect(later.active).toEqual(game.active);
    expect(later.held).toBe(game.held);
    expect(later.preview).toEqual(game.preview);
    expect(later.score).toBe(game.score);
    expect(later.level).toBe(game.level);
    expect(later.lines).toBe(game.lines);
  });

  it("refuses damaged saved games and leaves the game as it was", () => {
    const game = newGame(4);
    const before = game.snapshot();
    expect(game.restore(null)).toBe(false);
    expect(game.restore({ ...before, board: [[1, 2, 3]] })).toBe(false);
    expect(game.restore({ ...before, queue: ["Q"] })).toBe(false);
    expect(game.restore({ ...before, score: -5 })).toBe(false);
    expect(game.snapshot()).toEqual(before);
  });
});
