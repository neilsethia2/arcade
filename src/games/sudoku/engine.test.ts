import { describe, expect, it } from "vitest";
import {
  PEERS,
  UNITS,
  candidates,
  conflicts,
  countSolutions,
  grade,
  isSolved,
  makePuzzle,
  nextStep,
  randomSolution,
  solve,
  type Difficulty,
  type Grid,
} from "./engine";

const parse = (text: string): Grid => [...text.replace(/\s/g, "")].map((ch) => (ch === "." ? 0 : Number(ch)));

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

// A well-known easy puzzle that needs only singles.
const EASY = parse(`
53..7....
6..195...
.98....6.
8...6...3
4..8.3..1
7...2...6
.6....28.
...419..5
....8..79`);

describe("the board", () => {
  it("has 27 groups of 9 and 20 peers per square", () => {
    expect(UNITS).toHaveLength(27);
    expect(UNITS.every((unit) => unit.length === 9 && new Set(unit).size === 9)).toBe(true);
    expect(PEERS.every((peers) => peers.length === 20)).toBe(true);
  });

  it("spots clashes", () => {
    const grid = EASY.slice();
    grid[2] = 5; // another 5 in the top row
    expect(conflicts(grid)).toEqual(new Set([0, 2]));
    expect(conflicts(EASY).size).toBe(0);
  });
});

describe("solving", () => {
  it("solves a puzzle and counts its one solution", () => {
    const answer = solve(EASY);
    expect(answer).not.toBeNull();
    expect(isSolved(answer!)).toBe(true);
    expect(countSolutions(EASY)).toBe(1);
    // Every given number is kept.
    EASY.forEach((value, cell) => {
      if (value) expect(answer![cell]).toBe(value);
    });
  });

  it("sees when a puzzle has more than one answer", () => {
    expect(countSolutions(new Array(81).fill(0), 2)).toBe(2);
  });

  it("finds no answer for a broken puzzle", () => {
    const broken = EASY.slice();
    broken[2] = 5;
    expect(countSolutions(broken)).toBe(0);
  });

  it("makes a different full grid each time", () => {
    const random = seeded(3);
    const a = randomSolution(random);
    const b = randomSolution(random);
    expect(isSolved(a)).toBe(true);
    expect(isSolved(b)).toBe(true);
    expect(a.join("")).not.toBe(b.join(""));
  });
});

describe("solving like a person", () => {
  it("grades a singles-only puzzle as easy", () => {
    expect(grade(EASY)).toBe("easy");
  });

  it("gives a hint that is always right", () => {
    const answer = solve(EASY)!;
    const step = nextStep(EASY, candidates(EASY));
    expect(step).not.toBeNull();
    expect(step!.cell).toBeDefined();
    expect(answer[step!.cell!]).toBe(step!.value);
  });

  it("grades a famously hard puzzle as expert", () => {
    // Arto Inkala's puzzle, built to defeat simple techniques.
    const hard = parse(`
8........
..36.....
.7..9.2..
.5...7...
....457..
...1...3.
..1....68
..85...1.
.9....4..`);
    expect(countSolutions(hard)).toBe(1);
    expect(grade(hard)).toBe("expert");
  });
});

describe("making puzzles", () => {
  const levels: Difficulty[] = ["easy", "medium", "hard", "expert"];

  for (const level of levels) {
    it(`makes a ${level} puzzle with exactly one answer`, () => {
      const random = seeded(level.length * 97);
      const started = performance.now();
      const made = makePuzzle(level, random);
      const took = performance.now() - started;
      expect(countSolutions(made.puzzle)).toBe(1);
      expect(isSolved(made.solution)).toBe(true);
      expect(grade(made.puzzle)).toBe(made.difficulty);
      made.puzzle.forEach((value, cell) => {
        if (value) expect(made.solution[cell]).toBe(value);
      });
      expect(took).toBeLessThan(6000);
    });
  }

  it("hits the chosen difficulty most of the time", () => {
    const random = seeded(42);
    for (const level of levels) {
      let hits = 0;
      for (let i = 0; i < 4; i += 1) if (makePuzzle(level, random).difficulty === level) hits += 1;
      expect(hits).toBeGreaterThanOrEqual(3);
    }
  });

  it("leaves more numbers showing on easier puzzles", () => {
    const random = seeded(8);
    const clues = (grid: Grid) => grid.filter(Boolean).length;
    const easy = clues(makePuzzle("easy", random).puzzle);
    const hard = clues(makePuzzle("hard", random).puzzle);
    expect(easy).toBeGreaterThan(hard);
  });
});
