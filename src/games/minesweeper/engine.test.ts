import { describe, expect, it } from "vitest";
import { DIFFICULTIES, MinesweeperEngine } from "./engine";

function seeded(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/**
 * Builds a board with mines exactly where the picture says. "*" is a mine
 * and "." is empty. The game is put straight into play, skipping the
 * random mine laying.
 */
function boardFrom(picture: string[]): MinesweeperEngine {
  const rows = picture.length;
  const cols = picture[0].length;
  const mines = picture.join("").split("*").length - 1;
  const game = new MinesweeperEngine({ cols, rows, mines });
  picture.forEach((line, y) =>
    [...line].forEach((char, x) => {
      game.cell(x, y).mine = char === "*";
    }),
  );
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      game.cell(x, y).adjacent = game.neighbours(x, y).filter(([nx, ny]) => game.cell(nx, ny).mine).length;
    }
  }
  game.status = "playing";
  return game;
}

describe("difficulty levels", () => {
  it("uses the standard board sizes and mine counts", () => {
    expect(DIFFICULTIES.beginner).toMatchObject({ cols: 9, rows: 9, mines: 10 });
    expect(DIFFICULTIES.intermediate).toMatchObject({ cols: 16, rows: 16, mines: 40 });
    expect(DIFFICULTIES.expert).toMatchObject({ cols: 30, rows: 16, mines: 99 });
  });

  it("lays exactly the right number of mines", () => {
    for (const settings of Object.values(DIFFICULTIES)) {
      const game = new MinesweeperEngine(settings, seeded(3));
      game.reveal(4, 4);
      expect(game.cells.filter((cell) => cell.mine)).toHaveLength(settings.mines);
    }
  });
});

describe("first click", () => {
  it("is never a mine, wherever it lands and whatever the shuffle", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const game = new MinesweeperEngine(DIFFICULTIES.expert, seeded(seed));
      const x = seed % 30;
      const y = seed % 16;
      game.reveal(x, y);
      expect(game.status).not.toBe("lost");
      expect(game.cell(x, y).mine).toBe(false);
    }
  });

  it("opens an area, because the squares around it are kept clear too", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const game = new MinesweeperEngine(DIFFICULTIES.beginner, seeded(seed));
      const uncovered = game.reveal(4, 4);
      expect(game.cell(4, 4).adjacent).toBe(0);
      expect(uncovered.length).toBeGreaterThanOrEqual(9);
    }
  });

  it("still works on a board almost full of mines", () => {
    const game = new MinesweeperEngine({ cols: 3, rows: 3, mines: 8 }, seeded());
    game.reveal(1, 1);
    expect(game.cell(1, 1).mine).toBe(false);
    expect(game.cells.filter((cell) => cell.mine)).toHaveLength(8);
    expect(game.status).toBe("won");
  });

  it("does not lay mines until the first reveal, so flags placed first are harmless", () => {
    const game = new MinesweeperEngine(DIFFICULTIES.beginner, seeded());
    game.toggleFlag(0, 0);
    expect(game.status).toBe("ready");
    expect(game.cells.some((cell) => cell.mine)).toBe(false);
  });
});

describe("numbers", () => {
  it("counts the mines in the eight surrounding squares", () => {
    const game = boardFrom(["*..", "...", "..*"]);
    expect(game.cell(1, 1).adjacent).toBe(2);
    expect(game.cell(1, 0).adjacent).toBe(1);
    expect(game.cell(2, 0).adjacent).toBe(0);
    expect(game.cell(0, 2).adjacent).toBe(0);
  });

  it("counts up to eight", () => {
    const game = boardFrom(["***", "*.*", "***"]);
    expect(game.cell(1, 1).adjacent).toBe(8);
  });
});

describe("revealing", () => {
  it("uncovers just one square when it has mines around it", () => {
    const game = boardFrom(["*..", "...", "..."]);
    expect(game.reveal(1, 1)).toEqual([[1, 1]]);
    expect(game.revealedCount).toBe(1);
  });

  it("spreads across empty squares and stops at the numbers", () => {
    const game = boardFrom([".....", ".....", "..*..", "....."]);
    game.reveal(0, 0);
    // Everything opens except the mine itself and the square directly
    // below it, which is walled in by numbers on every side.
    expect(game.cell(2, 2).state).toBe("hidden");
    expect(game.cell(2, 3).state).toBe("hidden");
    expect(game.cell(1, 1).state).toBe("revealed");
    expect(game.cell(1, 3).state).toBe("revealed");
    expect(game.cell(3, 3).state).toBe("revealed");
    expect(game.revealedCount).toBe(18);
    expect(game.status).toBe("playing");
  });

  it("handles a very large empty area without overflowing", () => {
    const game = new MinesweeperEngine({ cols: 200, rows: 200, mines: 1 }, seeded());
    game.reveal(100, 100);
    expect(game.status).toBe("won");
    expect(game.revealedCount).toBe(200 * 200 - 1);
  });

  it("does not uncover flagged squares, even while spreading", () => {
    const game = boardFrom(["....", "....", "...*"]);
    game.toggleFlag(0, 0);
    game.reveal(0, 2);
    expect(game.cell(0, 0).state).toBe("flagged");
    expect(game.reveal(0, 0)).toEqual([]);
  });
});

describe("flags and the mine counter", () => {
  it("places and removes flags and updates the counter", () => {
    const game = boardFrom(["*.", ".."]);
    expect(game.minesLeft).toBe(1);
    expect(game.toggleFlag(0, 0)).toBe(true);
    expect(game.minesLeft).toBe(0);
    expect(game.toggleFlag(1, 0)).toBe(true);
    expect(game.minesLeft).toBe(-1);
    expect(game.toggleFlag(1, 0)).toBe(true);
    expect(game.minesLeft).toBe(0);
  });

  it("cannot flag a square that is already uncovered", () => {
    const game = boardFrom(["*.", ".."]);
    game.reveal(1, 1);
    expect(game.toggleFlag(1, 1)).toBe(false);
  });
});

describe("clicking a number (chording)", () => {
  it("uncovers the rest around a number once its flags are placed", () => {
    const game = boardFrom(["*..", "...", "..."]);
    game.reveal(1, 1);
    expect(game.chord(1, 1)).toEqual([]); // no flag placed yet
    game.toggleFlag(0, 0);
    const uncovered = game.chord(1, 1);
    expect(uncovered.length).toBe(7);
    expect(game.status).toBe("won");
  });

  it("sets off a mine if the flag was in the wrong place", () => {
    const game = boardFrom(["*..", "...", "..."]);
    game.reveal(1, 1);
    game.toggleFlag(2, 2);
    game.chord(1, 1);
    expect(game.status).toBe("lost");
    expect(game.cell(0, 0).exploded).toBe(true);
    expect(game.cell(2, 2).wrongFlag).toBe(true);
  });
});

describe("winning and losing", () => {
  it("is won when every square without a mine is uncovered, and flags the rest", () => {
    const game = boardFrom(["*.", ".."]);
    game.reveal(1, 0);
    game.reveal(0, 1);
    expect(game.status).toBe("playing");
    game.reveal(1, 1);
    expect(game.status).toBe("won");
    expect(game.cell(0, 0).state).toBe("flagged");
    expect(game.minesLeft).toBe(0);
  });

  it("is lost on uncovering a mine, and shows where all the mines were", () => {
    const game = boardFrom(["*.*", "..."]);
    game.toggleFlag(2, 0);
    game.reveal(0, 0);
    expect(game.status).toBe("lost");
    expect(game.cell(0, 0).exploded).toBe(true);
    expect(game.cell(0, 0).state).toBe("revealed");
    // A correctly flagged mine keeps its flag.
    expect(game.cell(2, 0).state).toBe("flagged");
    expect(game.cell(2, 0).wrongFlag).toBe(false);
  });

  it("ignores clicks after the game has ended, and restarts cleanly", () => {
    const game = boardFrom(["*.", ".."]);
    game.reveal(0, 0);
    expect(game.reveal(1, 1)).toEqual([]);
    expect(game.toggleFlag(1, 1)).toBe(false);

    game.reset();
    expect(game.status).toBe("ready");
    expect(game.flags).toBe(0);
    expect(game.cells.every((cell) => cell.state === "hidden" && !cell.mine)).toBe(true);
  });
});
