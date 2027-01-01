/**
 * The rules of Connect 4 and the computer opponent.
 *
 * Seven columns, six rows. Players take turns dropping a disc into a
 * column; it falls to the lowest empty space. Four in a row across, down
 * or diagonally wins. A full board with no four is a draw.
 *
 * The board is a plain object that is never changed in place, so games
 * can be replayed, tested, or later sent between two laptops.
 */

export const COLS = 7;
export const ROWS = 6;

export type Disc = 1 | 2;
export type Level = "easy" | "medium" | "hard";

export interface C4State {
  /** cells[row][col]; row 0 is the bottom row. 0 is empty. */
  cells: Array<Array<0 | Disc>>;
  turn: Disc;
  moves: number;
  winner: Disc | null;
  /** The four (or more) winning cells as [row, col], once someone has won. */
  line: Array<[number, number]>;
  last: [number, number] | null;
}

export function newGame(first: Disc = 1): C4State {
  return {
    cells: Array.from({ length: ROWS }, () => Array<0 | Disc>(COLS).fill(0)),
    turn: first,
    moves: 0,
    winner: null,
    line: [],
    last: null,
  };
}

export function isFull(state: C4State): boolean {
  return state.moves >= ROWS * COLS;
}

export function isOver(state: C4State): boolean {
  return state.winner !== null || isFull(state);
}

/** The row a disc dropped in this column would land on, or -1 if the column is full. */
export function landingRow(state: C4State, col: number): number {
  for (let row = 0; row < ROWS; row += 1) if (state.cells[row][col] === 0) return row;
  return -1;
}

export function legalColumns(state: C4State): number[] {
  if (isOver(state)) return [];
  const result: number[] = [];
  for (let col = 0; col < COLS; col += 1) if (state.cells[ROWS - 1][col] === 0) result.push(col);
  return result;
}

const DIRECTIONS: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

/** All cells in a row of four or more through (row, col) for this disc, or an empty list. */
function winningLine(cells: C4State["cells"], row: number, col: number, disc: Disc): Array<[number, number]> {
  for (const [dr, dc] of DIRECTIONS) {
    const line: Array<[number, number]> = [[row, col]];
    for (const sign of [1, -1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && cells[r][c] === disc) {
        line.push([r, c]);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length >= 4) return line;
  }
  return [];
}

/** Drops a disc for whoever's turn it is. Returns the same state if the move is not allowed. */
export function drop(state: C4State, col: number): C4State {
  if (isOver(state) || col < 0 || col >= COLS) return state;
  const row = landingRow(state, col);
  if (row < 0) return state;
  const cells = state.cells.map((line) => line.slice());
  cells[row][col] = state.turn;
  const line = winningLine(cells, row, col, state.turn);
  return {
    cells,
    turn: state.turn === 1 ? 2 : 1,
    moves: state.moves + 1,
    winner: line.length > 0 ? state.turn : null,
    line,
    last: [row, col],
  };
}

// ---------- The computer opponent ----------

/** Columns tried from the middle outwards: middle columns are worth more, and good moves found early speed up the search. */
const ORDER = [3, 2, 4, 1, 5, 0, 6];

/** A quick score of the position for `me`: rows of four that are still possible, weighted by how full they are. */
function evaluate(cells: C4State["cells"], me: Disc): number {
  const them: Disc = me === 1 ? 2 : 1;
  let score = 0;
  for (let row = 0; row < ROWS; row += 1) if (cells[row][3] === me) score += 3;
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      for (const [dr, dc] of DIRECTIONS) {
        const endRow = row + dr * 3;
        const endCol = col + dc * 3;
        if (endRow < 0 || endRow >= ROWS || endCol < 0 || endCol >= COLS) continue;
        let mine = 0;
        let theirs = 0;
        for (let i = 0; i < 4; i += 1) {
          const cell = cells[row + dr * i][col + dc * i];
          if (cell === me) mine += 1;
          else if (cell === them) theirs += 1;
        }
        if (mine > 0 && theirs > 0) continue;
        if (mine === 3) score += 6;
        else if (mine === 2) score += 2;
        if (theirs === 3) score -= 8;
        else if (theirs === 2) score -= 2;
      }
    }
  }
  return score;
}

const WIN = 1_000_000;

interface Search {
  deadline: number;
  nodes: number;
  timedOut: boolean;
  table: Map<string, { depth: number; value: number }>;
}

function keyOf(cells: C4State["cells"]): string {
  let key = "";
  for (const row of cells) key += row.join("");
  return key;
}

/** Negamax with alpha-beta: the best score the player to move can force, searching `depth` moves ahead. */
function negamax(state: C4State, depth: number, alpha: number, beta: number, search: Search): number {
  search.nodes += 1;
  if ((search.nodes & 1023) === 0 && performance.now() > search.deadline) search.timedOut = true;
  if (search.timedOut) return 0;
  if (state.winner !== null) return -(WIN + depth); // the player who just moved has won
  if (isFull(state)) return 0;
  if (depth === 0) return evaluate(state.cells, state.turn);

  const key = keyOf(state.cells);
  const known = search.table.get(key);
  if (known && known.depth >= depth) return known.value;

  let best = -Infinity;
  for (const col of ORDER) {
    if (state.cells[ROWS - 1][col] !== 0) continue;
    const value = -negamax(drop(state, col), depth - 1, -beta, -alpha, search);
    if (value > best) best = value;
    if (value > alpha) alpha = value;
    if (alpha >= beta) break;
  }
  if (!search.timedOut) search.table.set(key, { depth, value: best });
  return best;
}

const DEPTH: Record<Level, number> = { easy: 1, medium: 4, hard: 12 };
const THINK_MS: Record<Level, number> = { easy: 50, medium: 200, hard: 900 };

/**
 * The computer's column. Easy takes a win or blocks one only some of the
 * time and otherwise plays at random; Medium looks four moves ahead; Hard
 * looks as far as it can in under a second.
 */
export function chooseColumn(
  state: C4State,
  level: Level,
  random: () => number = Math.random,
  thinkMs = THINK_MS[level],
  maxDepth = DEPTH[level],
): number {
  const legal = legalColumns(state);
  if (legal.length === 0) return -1;
  const me = state.turn;
  const them: Disc = me === 1 ? 2 : 1;

  const winsNow = legal.filter((col) => drop(state, col).winner === me);
  const blocks = legal.filter((col) => drop({ ...state, turn: them }, col).winner === them);

  if (level === "easy") {
    if (winsNow.length > 0 && random() < 0.6) return winsNow[0];
    if (blocks.length > 0 && random() < 0.5) return blocks[0];
    return legal[Math.floor(random() * legal.length)];
  }

  if (winsNow.length > 0) return winsNow[0];
  if (blocks.length === 1) return blocks[0];

  const search: Search = { deadline: performance.now() + thinkMs, nodes: 0, timedOut: false, table: new Map() };
  let bestCols = legal;
  // Iterative deepening: search one move deeper each time until the time runs out, keeping the last full answer.
  for (let depth = 1; depth <= maxDepth; depth += 1) {
    let bestValue = -Infinity;
    let candidates: number[] = [];
    for (const col of ORDER) {
      if (!legal.includes(col)) continue;
      const value = -negamax(drop(state, col), depth - 1, -Infinity, Infinity, search);
      if (search.timedOut) break;
      if (value > bestValue) {
        bestValue = value;
        candidates = [col];
      } else if (value === bestValue) candidates.push(col);
    }
    if (search.timedOut) break;
    bestCols = candidates;
    if (bestValue >= WIN) break; // a forced win is found
  }
  // Among equally good columns, vary the choice so games differ, leaning to the middle.
  if (bestCols.length > 1 && random() < 0.5) return bestCols[Math.floor(random() * bestCols.length)];
  return bestCols[0];
}
