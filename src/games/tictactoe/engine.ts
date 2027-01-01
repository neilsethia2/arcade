/**
 * Tic Tac Toe rules and the computer opponent. See engine.test.ts.
 *
 * The board is a list of nine squares, numbered like this:
 *
 *     0 | 1 | 2
 *     3 | 4 | 5
 *     6 | 7 | 8
 */

export type Mark = "X" | "O";
export type Square = Mark | null;
export type Board = Square[];
export type AiLevel = "easy" | "medium" | "hard";

export type Outcome = { kind: "win"; winner: Mark; line: [number, number, number] } | { kind: "draw" } | null;

export const LINES: Array<[number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function emptyBoard(): Board {
  return Array<Square>(9).fill(null);
}

export function other(mark: Mark): Mark {
  return mark === "X" ? "O" : "X";
}

export function emptySquares(board: Board): number[] {
  const result: number[] = [];
  board.forEach((square, index) => {
    if (square === null) result.push(index);
  });
  return result;
}

/** Says whether the game is won or drawn, or null if it is still going. */
export function outcomeOf(board: Board): Outcome {
  for (const line of LINES) {
    const [a, b, c] = line;
    const mark = board[a];
    if (mark !== null && mark === board[b] && mark === board[c]) {
      return { kind: "win", winner: mark, line };
    }
  }
  return board.every((square) => square !== null) ? { kind: "draw" } : null;
}

/** Returns a new board with the mark placed. Throws if the square is taken. */
export function play(board: Board, index: number, mark: Mark): Board {
  if (index < 0 || index > 8 || board[index] !== null) {
    throw new Error(`Square ${index} is not free.`);
  }
  const next = [...board];
  next[index] = mark;
  return next;
}

function pick<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length)];
}

/** A square that would complete three in a row for this mark, if there is one. */
function winningSquare(board: Board, mark: Mark): number | null {
  for (const index of emptySquares(board)) {
    if (outcomeOf(play(board, index, mark))?.kind === "win") return index;
  }
  return null;
}

/**
 * Minimax: plays out every possible continuation and scores it from the
 * computer's point of view. A win is good, a loss is bad, and quicker wins
 * and slower losses are preferred. Tic Tac Toe is small enough to search
 * completely, so this never makes a mistake.
 *
 * Results are remembered, because the same position is reached by many
 * different orders of moves. Without that the opening move takes a
 * noticeable moment to work out.
 */
const remembered = new Map<string, number>();

function minimax(board: Board, toMove: Mark, me: Mark): number {
  const key = board.map((square) => square ?? ".").join("") + toMove + me;
  const known = remembered.get(key);
  if (known !== undefined) return known;

  // How far into the game this position is: sooner wins score higher.
  const marksPlaced = 9 - emptySquares(board).length;
  const result = outcomeOf(board);
  let score: number;
  if (result?.kind === "win") {
    score = result.winner === me ? 10 - marksPlaced : marksPlaced - 10;
  } else if (result?.kind === "draw") {
    score = 0;
  } else {
    const scores = emptySquares(board).map((index) => minimax(play(board, index, toMove), other(toMove), me));
    score = toMove === me ? Math.max(...scores) : Math.min(...scores);
  }

  remembered.set(key, score);
  return score;
}

/** Every move that is as good as the best one. */
export function bestMoves(board: Board, me: Mark): number[] {
  let best = -Infinity;
  let moves: number[] = [];
  for (const index of emptySquares(board)) {
    const score = minimax(play(board, index, me), other(me), me);
    if (score > best) {
      best = score;
      moves = [index];
    } else if (score === best) {
      moves.push(index);
    }
  }
  return moves;
}

/**
 * Chooses the computer's move.
 *
 * - easy: any free square.
 * - medium: wins if it can and blocks an immediate loss, but otherwise
 *   plays at random, so it can be out-planned.
 * - hard: perfect play. It cannot be beaten, only drawn with.
 */
export function chooseMove(board: Board, me: Mark, level: AiLevel, random: () => number = Math.random): number {
  const free = emptySquares(board);
  if (free.length === 0) throw new Error("The board is full.");

  if (level === "easy") return pick(free, random);

  if (level === "medium") {
    return winningSquare(board, me) ?? winningSquare(board, other(me)) ?? pick(free, random);
  }

  // Choosing at random among equally good moves keeps hard games from
  // always opening the same way.
  return pick(bestMoves(board, me), random);
}
