import { describe, expect, it } from "vitest";
import {
  LINES,
  bestMoves,
  chooseMove,
  emptyBoard,
  emptySquares,
  other,
  outcomeOf,
  play,
  type AiLevel,
  type Board,
  type Mark,
} from "./engine";

function seeded(seed = 1): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Builds a board from a nine-character picture, e.g. "XO. .X. ..O" (spaces ignored). */
function board(picture: string): Board {
  return [...picture.replace(/\s/g, "")].map((char) => (char === "X" || char === "O" ? char : null));
}

describe("rules", () => {
  it("detects a win on every row, column and diagonal", () => {
    expect(LINES).toHaveLength(8);
    for (const line of LINES) {
      for (const mark of ["X", "O"] as const) {
        const squares = emptyBoard();
        for (const index of line) squares[index] = mark;
        expect(outcomeOf(squares)).toEqual({ kind: "win", winner: mark, line });
      }
    }
  });

  it("detects a draw only when the board is full with no winner", () => {
    expect(outcomeOf(board("XOX XOO OXX"))).toEqual({ kind: "draw" });
    expect(outcomeOf(board("XOX XOO OX."))).toBeNull();
    expect(outcomeOf(emptyBoard())).toBeNull();
  });

  it("calls a full board with three in a row a win, not a draw", () => {
    expect(outcomeOf(board("XXX OOX XOO"))?.kind).toBe("win");
  });

  it("refuses a move on a taken square", () => {
    expect(() => play(board("X.. ... ..."), 0, "O")).toThrow();
    expect(() => play(emptyBoard(), 9, "O")).toThrow();
  });

  it("does not change the board it was given", () => {
    const before = emptyBoard();
    const after = play(before, 4, "X");
    expect(before[4]).toBeNull();
    expect(after[4]).toBe("X");
  });
});

describe("computer on easy", () => {
  it("always picks a free square", () => {
    const random = seeded(5);
    const squares = board("XO. .X. O..");
    for (let i = 0; i < 100; i++) {
      expect(emptySquares(squares)).toContain(chooseMove(squares, "O", "easy", random));
    }
  });

  it("does not always take a win that is on offer", () => {
    const random = seeded(9);
    const squares = board("OO. X.X ...");
    const choices = new Set<number>();
    for (let i = 0; i < 200; i++) choices.add(chooseMove(squares, "O", "easy", random));
    expect(choices.size).toBeGreaterThan(1);
  });
});

describe("computer on medium", () => {
  it("takes a win when it has one", () => {
    expect(chooseMove(board("OO. X.X ..."), "O", "medium", seeded())).toBe(2);
  });

  it("prefers winning to blocking", () => {
    // Both sides have two in a row. The computer should finish its own.
    expect(chooseMove(board("OO. XX. ..."), "O", "medium", seeded())).toBe(2);
  });

  it("blocks when the player is about to win", () => {
    expect(chooseMove(board("XX. .O. ..."), "O", "medium", seeded())).toBe(2);
    expect(chooseMove(board("X.. .X. ..."), "O", "medium", seeded())).toBe(8);
  });

  it("can be beaten by setting up two threats at once", () => {
    // X holds two opposite corners and takes a third: two ways to win, one block.
    let squares = board("X.. .O. ..X");
    squares = play(squares, 6, "X"); // threatens 3 (left column) and 7 (bottom row)
    const reply = chooseMove(squares, "O", "medium", seeded());
    squares = play(squares, reply, "O");
    const finishing = [3, 7].find((index) => squares[index] === null) as number;
    expect(outcomeOf(play(squares, finishing, "X"))).toMatchObject({ kind: "win", winner: "X" });
  });
});

describe("computer on hard (minimax)", () => {
  it("takes an immediate win", () => {
    expect(chooseMove(board("OO. X.X ..."), "O", "hard", seeded())).toBe(2);
  });

  it("blocks an immediate loss", () => {
    expect(chooseMove(board("XX. .O. ..."), "O", "hard", seeded())).toBe(2);
  });

  it("answers a corner opening with the centre, the only reply that does not lose", () => {
    expect(bestMoves(board("X.. ... ..."), "O")).toEqual([4]);
  });

  it("never loses, whatever the opponent plays, going first or second", () => {
    let gamesChecked = 0;

    /** Tries every possible opponent move at every turn and follows the computer's reply. */
    function explore(squares: Board, toMove: Mark, computer: Mark): void {
      const result = outcomeOf(squares);
      if (result !== null) {
        gamesChecked++;
        if (result.kind === "win") expect(result.winner).toBe(computer);
        return;
      }
      if (toMove === computer) {
        // Check every move the computer might choose, not just one of them.
        for (const move of bestMoves(squares, computer)) {
          explore(play(squares, move, computer), other(toMove), computer);
        }
      } else {
        for (const move of emptySquares(squares)) {
          explore(play(squares, move, toMove), other(toMove), computer);
        }
      }
    }

    explore(emptyBoard(), "X", "X");
    explore(emptyBoard(), "X", "O");
    expect(gamesChecked).toBeGreaterThan(500);
  });

  it("beats the easy computer or draws, over many games", () => {
    const random = seeded(42);
    const results = { hard: 0, easy: 0, draw: 0 };
    for (let game = 0; game < 200; game++) {
      const hardMark: Mark = game % 2 === 0 ? "X" : "O";
      let squares = emptyBoard();
      let toMove: Mark = "X";
      let result = outcomeOf(squares);
      while (result === null) {
        const level: AiLevel = toMove === hardMark ? "hard" : "easy";
        squares = play(squares, chooseMove(squares, toMove, level, random), toMove);
        toMove = other(toMove);
        result = outcomeOf(squares);
      }
      if (result.kind === "draw") results.draw++;
      else if (result.winner === hardMark) results.hard++;
      else results.easy++;
    }
    expect(results.easy).toBe(0);
    expect(results.hard).toBeGreaterThan(100);
  });
});
