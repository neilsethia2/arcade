/**
 * The rules of Block Blast: an endless block puzzle on an 8 by 8 board.
 *
 * Three pieces are dealt at a time. Drag each onto the board in any order;
 * pieces never rotate. Filling a whole row or column clears it (rows and
 * columns clear together, so one piece can clear several lines). When all
 * three are placed, three more are dealt. The game ends when none of the
 * pieces left can fit anywhere.
 *
 * Scoring follows the game as it is usually described:
 *   each square placed: 1 point
 *   clearing lines: 10 points for each square cleared, times 1, 3, 6, 10,
 *     15 or 21 for one to six lines at once
 *   a combo (clears on placements close together) multiplies that: the
 *     combo grows with every placement that clears, and survives up to two
 *     placements that clear nothing; the third ends it
 *   emptying the whole board: 300 points times the number of lines cleared
 */

export const SIZE = 8;

export type Shape = ReadonlyArray<readonly [number, number]>;

export interface Piece {
  /** Which shape, for colour and testing. */
  id: string;
  cells: Shape;
  color: number;
}

export interface BlastState {
  /** board[row][col]: 0 for empty, otherwise the colour number (1 to 7). */
  board: number[][];
  /** The three pieces on offer; null once placed. */
  tray: Array<Piece | null>;
  score: number;
  /** Placements in a row that cleared at least one line (0 when no combo). */
  combo: number;
  /** Placements since the last clear, to know when a combo ends. */
  sinceClear: number;
  lines: number;
  over: boolean;
}

// ---------- Shapes ----------

const line = (length: number, across: boolean): Shape => Array.from({ length }, (_, i): [number, number] => (across ? [0, i] : [i, 0]));
const rect = (rows: number, cols: number): Shape => {
  const cells: Array<[number, number]> = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) cells.push([r, c]);
  return cells;
};

/** Every shape, with how often it is dealt (bigger number, more often). */
export const SHAPES: Array<{ id: string; cells: Shape; weight: number }> = [
  { id: "dot", cells: [[0, 0]], weight: 2 },
  { id: "i2h", cells: line(2, true), weight: 3 },
  { id: "i2v", cells: line(2, false), weight: 3 },
  { id: "i3h", cells: line(3, true), weight: 3 },
  { id: "i3v", cells: line(3, false), weight: 3 },
  { id: "i4h", cells: line(4, true), weight: 2 },
  { id: "i4v", cells: line(4, false), weight: 2 },
  { id: "i5h", cells: line(5, true), weight: 1.5 },
  { id: "i5v", cells: line(5, false), weight: 1.5 },
  { id: "o2", cells: rect(2, 2), weight: 3 },
  { id: "o3", cells: rect(3, 3), weight: 1.2 },
  { id: "r23", cells: rect(2, 3), weight: 1.5 },
  { id: "r32", cells: rect(3, 2), weight: 1.5 },
  { id: "l3a", cells: [[0, 0], [1, 0], [1, 1]], weight: 2 },
  { id: "l3b", cells: [[0, 0], [0, 1], [1, 0]], weight: 2 },
  { id: "l3c", cells: [[0, 0], [0, 1], [1, 1]], weight: 2 },
  { id: "l3d", cells: [[0, 1], [1, 0], [1, 1]], weight: 2 },
  { id: "l4a", cells: [[0, 0], [1, 0], [2, 0], [2, 1]], weight: 1.2 },
  { id: "l4b", cells: [[0, 0], [0, 1], [0, 2], [1, 0]], weight: 1.2 },
  { id: "l4c", cells: [[0, 0], [0, 1], [1, 1], [2, 1]], weight: 1.2 },
  { id: "l4d", cells: [[0, 2], [1, 0], [1, 1], [1, 2]], weight: 1.2 },
  { id: "j4a", cells: [[0, 1], [1, 1], [2, 0], [2, 1]], weight: 1.2 },
  { id: "j4b", cells: [[0, 0], [1, 0], [1, 1], [1, 2]], weight: 1.2 },
  { id: "j4c", cells: [[0, 0], [0, 1], [1, 0], [2, 0]], weight: 1.2 },
  { id: "j4d", cells: [[0, 0], [0, 1], [0, 2], [1, 2]], weight: 1.2 },
  { id: "t4a", cells: [[0, 0], [0, 1], [0, 2], [1, 1]], weight: 1.2 },
  { id: "t4b", cells: [[0, 1], [1, 0], [1, 1], [1, 2]], weight: 1.2 },
  { id: "t4c", cells: [[0, 0], [1, 0], [1, 1], [2, 0]], weight: 1.2 },
  { id: "t4d", cells: [[0, 1], [1, 0], [1, 1], [2, 1]], weight: 1.2 },
  { id: "s4h", cells: [[0, 1], [0, 2], [1, 0], [1, 1]], weight: 1 },
  { id: "s4v", cells: [[0, 0], [1, 0], [1, 1], [2, 1]], weight: 1 },
  { id: "z4h", cells: [[0, 0], [0, 1], [1, 1], [1, 2]], weight: 1 },
  { id: "z4v", cells: [[0, 1], [1, 0], [1, 1], [2, 0]], weight: 1 },
  { id: "l5a", cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], weight: 1 },
  { id: "l5b", cells: [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]], weight: 1 },
  { id: "l5c", cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], weight: 1 },
  { id: "l5d", cells: [[0, 2], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 1 },
];

const LINE_MULTIPLIER = [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78, 91, 105, 120, 136];
const COMBO_GRACE = 2;
const ALL_CLEAR_BONUS = 300;
export const COLORS = 7;

export function shapeSize(cells: Shape): { rows: number; cols: number } {
  return {
    rows: Math.max(...cells.map(([r]) => r)) + 1,
    cols: Math.max(...cells.map(([, c]) => c)) + 1,
  };
}

function randomPiece(random: () => number): Piece {
  const total = SHAPES.reduce((sum, shape) => sum + shape.weight, 0);
  let roll = random() * total;
  for (const shape of SHAPES) {
    roll -= shape.weight;
    if (roll <= 0) return { id: shape.id, cells: shape.cells, color: 1 + Math.floor(random() * COLORS) };
  }
  const last = SHAPES[SHAPES.length - 1];
  return { id: last.id, cells: last.cells, color: 1 };
}

// ---------- Board ----------

export function emptyBoard(): number[][] {
  return Array.from({ length: SIZE }, () => Array<number>(SIZE).fill(0));
}

export function fits(board: number[][], cells: Shape, row: number, col: number): boolean {
  return cells.every(([r, c]) => {
    const rr = row + r;
    const cc = col + c;
    return rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && board[rr][cc] === 0;
  });
}

export function fitsAnywhere(board: number[][], cells: Shape): boolean {
  for (let row = 0; row < SIZE; row += 1) for (let col = 0; col < SIZE; col += 1) if (fits(board, cells, row, col)) return true;
  return false;
}

/** The rows and columns that would be full after placing these cells (without changing the board). */
export function linesCompletedBy(board: number[][], cells: Shape, row: number, col: number): { rows: number[]; cols: number[] } {
  const filled = new Set(cells.map(([r, c]) => `${row + r},${col + c}`));
  const isFilled = (r: number, c: number) => board[r][c] !== 0 || filled.has(`${r},${c}`);
  const rows: number[] = [];
  const cols: number[] = [];
  for (let r = 0; r < SIZE; r += 1) if (Array.from({ length: SIZE }, (_, c) => c).every((c) => isFilled(r, c))) rows.push(r);
  for (let c = 0; c < SIZE; c += 1) if (Array.from({ length: SIZE }, (_, r) => r).every((r) => isFilled(r, c))) cols.push(c);
  return { rows, cols };
}

/**
 * Deals three new pieces. The deal is checked so that at least one piece
 * can be placed; a board can still fill up, but the game never deals a
 * hand with no move at all while a move was possible.
 */
export function dealTray(board: number[][], random: () => number = Math.random): Piece[] {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const tray = [randomPiece(random), randomPiece(random), randomPiece(random)];
    if (tray.some((piece) => fitsAnywhere(board, piece.cells))) return tray;
  }
  // Nothing dealt fits: offer the smallest piece, which ends the game only if the board is completely full.
  return [{ id: "dot", cells: [[0, 0]], color: 1 }, randomPiece(random), randomPiece(random)];
}

export function newGame(random: () => number = Math.random): BlastState {
  const board = emptyBoard();
  return { board, tray: dealTray(board, random), score: 0, combo: 0, sinceClear: 0, lines: 0, over: false };
}

function checkOver(state: BlastState): boolean {
  return state.tray.every((piece) => piece === null || !fitsAnywhere(state.board, piece.cells));
}

export interface PlaceResult {
  state: BlastState;
  /** Lines cleared by this placement. */
  cleared: { rows: number[]; cols: number[] };
  points: number;
  allClear: boolean;
}

/** Places tray piece `slot` with its top-left at (row, col). Returns null if it does not fit. */
export function place(state: BlastState, slot: number, row: number, col: number, random: () => number = Math.random): PlaceResult | null {
  const piece = state.tray[slot];
  if (state.over || !piece || !fits(state.board, piece.cells, row, col)) return null;

  const board = state.board.map((line) => line.slice());
  for (const [r, c] of piece.cells) board[row + r][col + c] = piece.color;
  const { rows, cols } = linesCompletedBy(state.board, piece.cells, row, col);
  // Count the squares cleared (a square where a row and column cross counts once).
  const clearedCells = new Set<string>();
  for (const r of rows) for (let c = 0; c < SIZE; c += 1) clearedCells.add(`${r},${c}`);
  for (const c of cols) for (let r = 0; r < SIZE; r += 1) clearedCells.add(`${r},${c}`);
  for (const key of clearedCells) {
    const [r, c] = key.split(",").map(Number);
    board[r][c] = 0;
  }

  const lines = rows.length + cols.length;
  let points = piece.cells.length;
  let combo = state.combo;
  let sinceClear = state.sinceClear;
  if (lines > 0) {
    combo += 1;
    sinceClear = 0;
    const multiplier = LINE_MULTIPLIER[Math.min(lines, LINE_MULTIPLIER.length - 1)];
    points += Math.round(clearedCells.size * 10 * multiplier * comboFactor(combo));
  } else {
    sinceClear += 1;
    if (sinceClear > COMBO_GRACE) combo = 0;
  }
  const allClear = lines > 0 && board.every((line) => line.every((cell) => cell === 0));
  if (allClear) points += ALL_CLEAR_BONUS * lines;

  let tray = state.tray.map((p, i) => (i === slot ? null : p));
  if (tray.every((p) => p === null)) tray = dealTray(board, random);

  const next: BlastState = { board, tray, score: state.score + points, combo, sinceClear, lines: state.lines + lines, over: false };
  next.over = checkOver(next);
  return { state: next, cleared: { rows, cols }, points, allClear };
}

/** How much a combo multiplies line points: 1 for the first clear, then half as much again for each clear in the combo after it. */
export function comboFactor(combo: number): number {
  return combo <= 1 ? 1 : 1 + (combo - 1) * 0.5;
}

/** The word shown for clearing this many lines at once. */
export function praise(lines: number): string | null {
  if (lines >= 6) return "Unbelievable!";
  if (lines === 5) return "Amazing!";
  if (lines === 4) return "Excellent!";
  if (lines === 3) return "Great!";
  if (lines === 2) return "Good!";
  return null;
}

// ---------- Saving a game in progress ----------

export function isValidSave(saved: unknown): saved is BlastState {
  if (typeof saved !== "object" || saved === null) return false;
  const s = saved as Partial<BlastState>;
  if (!Array.isArray(s.board) || s.board.length !== SIZE) return false;
  if (!s.board.every((row) => Array.isArray(row) && row.length === SIZE && row.every((cell) => Number.isInteger(cell) && cell >= 0 && cell <= COLORS))) return false;
  if (!Array.isArray(s.tray) || s.tray.length !== 3) return false;
  const shapeIds = new Set(SHAPES.map((shape) => shape.id));
  if (!s.tray.every((p) => p === null || (typeof p === "object" && shapeIds.has(p.id) && Number.isInteger(p.color)))) return false;
  return [s.score, s.combo, s.sinceClear, s.lines].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0) && s.over === false;
}

/** Rebuilds a saved game, taking each piece's shape from the list rather than trusting the saved copy. */
export function restoreSave(saved: BlastState): BlastState {
  const tray = saved.tray.map((p) => {
    if (!p) return null;
    const shape = SHAPES.find((candidate) => candidate.id === p.id)!;
    return { id: shape.id, cells: shape.cells, color: Math.min(COLORS, Math.max(1, p.color)) };
  });
  const state: BlastState = { ...saved, board: saved.board.map((row) => row.slice()), tray };
  return { ...state, over: checkOver(state) };
}
