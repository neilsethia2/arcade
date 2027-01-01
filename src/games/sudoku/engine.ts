/**
 * Sudoku: making puzzles, checking them and grading them.
 *
 * A grid is 81 numbers, row by row, with 0 for an empty square.
 *
 * New puzzles are made by filling a whole grid at random, then emptying
 * squares one at a time in random order, putting a number back whenever
 * removing it would allow a second answer. So every puzzle has exactly one
 * solution, and every new game is different.
 *
 * A puzzle's difficulty is decided by how a person would solve it: the
 * hardest technique a step-by-step solver needs.
 *   Easy     only "this is the one number left for this square" and
 *            "this is the one square left for this number"
 *   Medium   also pairs and "pointing" (a number in one box confined to one row)
 *   Hard     also triples, hidden pairs and X-wings
 *   Expert   needs more than all of that
 */

export type Grid = number[];
export type Difficulty = "easy" | "medium" | "hard" | "expert";

export const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard", "expert"];

const ALL = 0x3fe; // bits 1 to 9

export const rowOf = (cell: number) => Math.floor(cell / 9);
export const colOf = (cell: number) => cell % 9;
export const boxOf = (cell: number) => Math.floor(rowOf(cell) / 3) * 3 + Math.floor(colOf(cell) / 3);

/** The 27 groups (9 rows, 9 columns, 9 boxes), each a list of 9 squares. */
export const UNITS: number[][] = (() => {
  const units: number[][] = [];
  for (let i = 0; i < 9; i += 1) {
    units.push(Array.from({ length: 9 }, (_, j) => i * 9 + j));
    units.push(Array.from({ length: 9 }, (_, j) => j * 9 + i));
    const top = Math.floor(i / 3) * 27 + (i % 3) * 3;
    units.push(Array.from({ length: 9 }, (_, j) => top + Math.floor(j / 3) * 9 + (j % 3)));
  }
  return units;
})();

/** For each square, every other square sharing its row, column or box. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, cell) => {
  const peers = new Set<number>();
  for (let i = 0; i < 81; i += 1) {
    if (i !== cell && (rowOf(i) === rowOf(cell) || colOf(i) === colOf(cell) || boxOf(i) === boxOf(cell))) peers.add(i);
  }
  return [...peers];
});

function bitCount(mask: number): number {
  let count = 0;
  let m = mask;
  while (m) {
    m &= m - 1;
    count += 1;
  }
  return count;
}

function digitsOf(mask: number): number[] {
  const digits: number[] = [];
  for (let d = 1; d <= 9; d += 1) if (mask & (1 << d)) digits.push(d);
  return digits;
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ---------- Checking ----------

/** Squares whose number clashes with another square in the same row, column or box. */
export function conflicts(grid: Grid): Set<number> {
  const bad = new Set<number>();
  for (let cell = 0; cell < 81; cell += 1) {
    const value = grid[cell];
    if (!value) continue;
    for (const peer of PEERS[cell]) if (grid[peer] === value) bad.add(cell);
  }
  return bad;
}

export function isSolved(grid: Grid): boolean {
  return grid.every((value) => value >= 1 && value <= 9) && conflicts(grid).size === 0;
}

// ---------- Solving by search (for making puzzles) ----------

/**
 * Counts solutions, stopping once it reaches `limit`. Picks the square with
 * the fewest options each time, which keeps the search fast.
 */
export function countSolutions(grid: Grid, limit = 2, random?: () => number, found?: Grid[]): number {
  const cells = grid.slice();
  const rows = new Array(9).fill(0);
  const cols = new Array(9).fill(0);
  const boxes = new Array(9).fill(0);
  for (let cell = 0; cell < 81; cell += 1) {
    const value = cells[cell];
    if (!value) continue;
    const bit = 1 << value;
    if (rows[rowOf(cell)] & bit || cols[colOf(cell)] & bit || boxes[boxOf(cell)] & bit) return 0;
    rows[rowOf(cell)] |= bit;
    cols[colOf(cell)] |= bit;
    boxes[boxOf(cell)] |= bit;
  }
  let count = 0;
  const solve = (): boolean => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let cell = 0; cell < 81; cell += 1) {
      if (cells[cell]) continue;
      const mask = ALL & ~(rows[rowOf(cell)] | cols[colOf(cell)] | boxes[boxOf(cell)]);
      const options = bitCount(mask);
      if (options < bestCount) {
        best = cell;
        bestMask = mask;
        bestCount = options;
        if (options <= 1) break;
      }
    }
    if (best === -1) {
      count += 1;
      if (found) found.push(cells.slice());
      return count >= limit;
    }
    if (bestCount === 0) return false;
    const digits = random ? shuffled(digitsOf(bestMask), random) : digitsOf(bestMask);
    const r = rowOf(best);
    const c = colOf(best);
    const b = boxOf(best);
    for (const d of digits) {
      const bit = 1 << d;
      cells[best] = d;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      if (solve()) return true;
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
    }
    cells[best] = 0;
    return false;
  };
  solve();
  return count;
}

export function solve(grid: Grid): Grid | null {
  const found: Grid[] = [];
  countSolutions(grid, 1, undefined, found);
  return found[0] ?? null;
}

/** A complete, valid grid, different every time. */
export function randomSolution(random: () => number = Math.random): Grid {
  const found: Grid[] = [];
  countSolutions(new Array(81).fill(0), 1, random, found);
  return found[0];
}

// ---------- Solving like a person (for grading and hints) ----------

export type Technique =
  | "nakedSingle"
  | "hiddenSingle"
  | "nakedPair"
  | "pointing"
  | "boxLine"
  | "hiddenPair"
  | "nakedTriple"
  | "xWing";

const LEVEL_OF: Record<Technique, Difficulty> = {
  nakedSingle: "easy",
  hiddenSingle: "easy",
  nakedPair: "medium",
  pointing: "medium",
  boxLine: "medium",
  hiddenPair: "hard",
  nakedTriple: "hard",
  xWing: "hard",
};

/** One step a person could take, used for hints. */
export interface Step {
  technique: Technique;
  /** For singles: the square and number to write in. */
  cell?: number;
  value?: number;
  /** For eliminations: squares and the numbers ruled out of them. */
  removals?: Array<{ cell: number; digit: number }>;
  /** The squares that justify the step, to highlight. */
  because: number[];
}

/** Each square's still-possible numbers, as bit masks, taking the filled squares into account. */
export function candidates(grid: Grid): number[] {
  return grid.map((value, cell) => {
    if (value) return 0;
    let used = 0;
    for (const peer of PEERS[cell]) if (grid[peer]) used |= 1 << grid[peer];
    return ALL & ~used;
  });
}

/** Finds the easiest next step, or null if none of the known techniques applies. */
export function nextStep(grid: Grid, marks: number[]): Step | null {
  // Naked single: a square with one possible number.
  for (let cell = 0; cell < 81; cell += 1) {
    if (!grid[cell] && bitCount(marks[cell]) === 1) {
      return { technique: "nakedSingle", cell, value: digitsOf(marks[cell])[0], because: PEERS[cell].filter((p) => grid[p]) };
    }
  }
  // Hidden single: a number with one possible square in a group.
  for (const unit of UNITS) {
    for (let d = 1; d <= 9; d += 1) {
      const bit = 1 << d;
      if (unit.some((cell) => grid[cell] === d)) continue;
      const spots = unit.filter((cell) => !grid[cell] && marks[cell] & bit);
      if (spots.length === 1) return { technique: "hiddenSingle", cell: spots[0], value: d, because: unit };
    }
  }

  const removalsFor = (cells: number[], mask: number) => {
    const removals: Array<{ cell: number; digit: number }> = [];
    for (const cell of cells) {
      if (grid[cell]) continue;
      for (const digit of digitsOf(marks[cell] & mask)) removals.push({ cell, digit });
    }
    return removals;
  };

  // Naked pair: two squares in a group with the same two options.
  for (const unit of UNITS) {
    const open = unit.filter((cell) => !grid[cell]);
    for (let i = 0; i < open.length; i += 1) {
      if (bitCount(marks[open[i]]) !== 2) continue;
      for (let j = i + 1; j < open.length; j += 1) {
        if (marks[open[j]] !== marks[open[i]]) continue;
        const removals = removalsFor(
          open.filter((cell) => cell !== open[i] && cell !== open[j]),
          marks[open[i]],
        );
        if (removals.length > 0) return { technique: "nakedPair", removals, because: [open[i], open[j]] };
      }
    }
  }

  // Pointing: in a box, a number's spots all sit in one row or column; remove it from the rest of that line.
  // Box-line: in a row or column, a number's spots all sit in one box; remove it from the rest of that box.
  for (let d = 1; d <= 9; d += 1) {
    const bit = 1 << d;
    for (const unit of UNITS) {
      const spots = unit.filter((cell) => !grid[cell] && marks[cell] & bit);
      if (spots.length < 2) continue;
      const isBox = unit.every((cell) => boxOf(cell) === boxOf(unit[0]));
      if (isBox) {
        for (const sameLine of [rowOf, colOf]) {
          if (spots.every((cell) => sameLine(cell) === sameLine(spots[0]))) {
            const line = UNITS.find(
              (other) => other !== unit && other.every((cell) => sameLine(cell) === sameLine(spots[0])),
            )!;
            const removals = removalsFor(
              line.filter((cell) => boxOf(cell) !== boxOf(spots[0])),
              bit,
            );
            if (removals.length > 0) return { technique: "pointing", removals, because: spots };
          }
        }
      } else if (spots.every((cell) => boxOf(cell) === boxOf(spots[0]))) {
        const box = UNITS.find((other) => other.every((cell) => boxOf(cell) === boxOf(spots[0])))!;
        const removals = removalsFor(
          box.filter((cell) => !unit.includes(cell)),
          bit,
        );
        if (removals.length > 0) return { technique: "boxLine", removals, because: spots };
      }
    }
  }

  // Hidden pair: two numbers that fit only the same two squares of a group.
  for (const unit of UNITS) {
    const spotsOf = (d: number) => unit.filter((cell) => !grid[cell] && marks[cell] & (1 << d));
    for (let a = 1; a <= 9; a += 1) {
      const spotsA = spotsOf(a);
      if (spotsA.length !== 2) continue;
      for (let b = a + 1; b <= 9; b += 1) {
        const spotsB = spotsOf(b);
        if (spotsB.length !== 2 || spotsB[0] !== spotsA[0] || spotsB[1] !== spotsA[1]) continue;
        const keep = (1 << a) | (1 << b);
        const removals = removalsFor(spotsA, ALL & ~keep);
        if (removals.length > 0) return { technique: "hiddenPair", removals, because: spotsA };
      }
    }
  }

  // Naked triple: three squares in a group whose options together are only three numbers.
  for (const unit of UNITS) {
    const open = unit.filter((cell) => !grid[cell] && bitCount(marks[cell]) <= 3);
    for (let i = 0; i < open.length; i += 1) {
      for (let j = i + 1; j < open.length; j += 1) {
        for (let k = j + 1; k < open.length; k += 1) {
          const union = marks[open[i]] | marks[open[j]] | marks[open[k]];
          if (bitCount(union) !== 3) continue;
          const trio = [open[i], open[j], open[k]];
          const removals = removalsFor(
            unit.filter((cell) => !trio.includes(cell)),
            union,
          );
          if (removals.length > 0) return { technique: "nakedTriple", removals, because: trio };
        }
      }
    }
  }

  // X-wing: a number fits exactly two squares in each of two rows, in the same two columns (or the other way round).
  for (let d = 1; d <= 9; d += 1) {
    const bit = 1 << d;
    for (const [lineOf, crossOf] of [
      [rowOf, colOf],
      [colOf, rowOf],
    ] as const) {
      const positions: number[][] = [];
      for (let line = 0; line < 9; line += 1) {
        const spots: number[] = [];
        for (let cell = 0; cell < 81; cell += 1) {
          if (lineOf(cell) === line && !grid[cell] && marks[cell] & bit) spots.push(cell);
        }
        positions.push(spots);
      }
      for (let a = 0; a < 9; a += 1) {
        if (positions[a].length !== 2) continue;
        for (let b = a + 1; b < 9; b += 1) {
          if (positions[b].length !== 2) continue;
          const crossA = positions[a].map(crossOf);
          const crossB = positions[b].map(crossOf);
          if (crossA[0] !== crossB[0] || crossA[1] !== crossB[1]) continue;
          const corners = [...positions[a], ...positions[b]];
          const others: number[] = [];
          for (let cell = 0; cell < 81; cell += 1) {
            if (crossA.includes(crossOf(cell)) && !corners.includes(cell)) others.push(cell);
          }
          const removals = removalsFor(others, bit);
          if (removals.length > 0) return { technique: "xWing", removals, because: corners };
        }
      }
    }
  }
  return null;
}

/** Applies a step to a working copy of the grid and its pencil marks. */
export function applyStep(grid: Grid, marks: number[], step: Step): void {
  if (step.cell !== undefined && step.value !== undefined) {
    grid[step.cell] = step.value;
    marks[step.cell] = 0;
    for (const peer of PEERS[step.cell]) marks[peer] &= ~(1 << step.value);
  }
  for (const { cell, digit } of step.removals ?? []) marks[cell] &= ~(1 << digit);
}

/**
 * Solves the way a person would and reports the difficulty: the hardest
 * technique needed, or "expert" if those techniques run out.
 */
export function grade(puzzle: Grid): Difficulty {
  const grid = puzzle.slice();
  const marks = candidates(grid);
  let hardest: Difficulty = "easy";
  const rank = (level: Difficulty) => DIFFICULTIES.indexOf(level);
  for (let guard = 0; guard < 2000; guard += 1) {
    if (grid.every((value) => value)) return hardest;
    const step = nextStep(grid, marks);
    if (!step) return "expert";
    const level = LEVEL_OF[step.technique];
    if (rank(level) > rank(hardest)) hardest = level;
    applyStep(grid, marks, step);
  }
  return "expert";
}

// ---------- Making puzzles ----------

/** How many numbers to leave showing, at most, for each difficulty. */
const TARGET_CLUES: Record<Difficulty, number> = { easy: 38, medium: 30, hard: 0, expert: 0 };

/** Empties squares from a full grid in random order while the answer stays unique. */
function dig(solution: Grid, stopAt: number, random: () => number): Grid {
  const puzzle = solution.slice();
  let clues = 81;
  for (const cell of shuffled(
    Array.from({ length: 81 }, (_, i) => i),
    random,
  )) {
    if (clues <= stopAt) break;
    const saved = puzzle[cell];
    puzzle[cell] = 0;
    if (countSolutions(puzzle, 2) !== 1) puzzle[cell] = saved;
    else clues -= 1;
  }
  return puzzle;
}

export interface Puzzle {
  puzzle: Grid;
  solution: Grid;
  difficulty: Difficulty;
}

/**
 * Makes a new puzzle of the chosen difficulty. Tries a handful of times to
 * hit the difficulty exactly and otherwise returns the closest it found.
 */
export function makePuzzle(difficulty: Difficulty, random: () => number = Math.random, attempts = 60): Puzzle {
  const rank = (level: Difficulty) => DIFFICULTIES.indexOf(level);
  let closest: Puzzle | null = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const solution = randomSolution(random);
    const puzzle = dig(solution, TARGET_CLUES[difficulty], random);
    const level = grade(puzzle);
    const candidate = { puzzle, solution, difficulty: level };
    if (level === difficulty) return candidate;
    if (!closest || Math.abs(rank(level) - rank(difficulty)) < Math.abs(rank(closest.difficulty) - rank(difficulty))) {
      closest = candidate;
    }
  }
  return closest!;
}

/** The numbers a square could still be, for pencil marks and hints. */
export function possibleDigits(grid: Grid, cell: number): number[] {
  return digitsOf(candidates(grid)[cell]);
}

export { digitsOf, bitCount };
