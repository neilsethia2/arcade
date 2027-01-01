/**
 * The rules of Dots and Boxes and the computer opponent.
 *
 * Players take turns joining two neighbouring dots. Whoever draws the
 * fourth side of a box claims it and must draw again. When every line is
 * drawn, the player with more boxes wins.
 *
 * The whole game is a plain object that never changes in place, so the
 * same code can later send moves between two laptops.
 *
 * Lines are numbered: first every horizontal line, row by row, then every
 * vertical line, row by row.
 */

export type Player = 1 | 2;
export type Level = "easy" | "medium" | "hard";

export interface DotsState {
  /** Boxes across and down. */
  cols: number;
  rows: number;
  /** Who drew each line: 0 for not drawn yet. */
  lines: Array<0 | Player>;
  /** Who owns each box: 0 for nobody yet. */
  boxes: Array<0 | Player>;
  turn: Player;
  scores: [number, number];
  /** The last line drawn, for highlighting. */
  last: number | null;
}

export function newGame(cols: number, rows: number, first: Player = 1): DotsState {
  return {
    cols,
    rows,
    lines: new Array(horizontalCount(cols, rows) + (cols + 1) * rows).fill(0),
    boxes: new Array(cols * rows).fill(0),
    turn: first,
    scores: [0, 0],
    last: null,
  };
}

function horizontalCount(cols: number, rows: number): number {
  return cols * (rows + 1);
}

// ---------- Geometry ----------

export interface LineGeometry {
  horizontal: boolean;
  /** The dot the line starts at (left or top end). */
  col: number;
  row: number;
}

export function lineGeometry(state: Pick<DotsState, "cols" | "rows">, line: number): LineGeometry {
  const h = horizontalCount(state.cols, state.rows);
  if (line < h) return { horizontal: true, col: line % state.cols, row: Math.floor(line / state.cols) };
  const v = line - h;
  return { horizontal: false, col: v % (state.cols + 1), row: Math.floor(v / (state.cols + 1)) };
}

export function horizontalLine(state: Pick<DotsState, "cols" | "rows">, col: number, row: number): number {
  return row * state.cols + col;
}

export function verticalLine(state: Pick<DotsState, "cols" | "rows">, col: number, row: number): number {
  return horizontalCount(state.cols, state.rows) + row * (state.cols + 1) + col;
}

/** The four lines around a box: top, bottom, left, right. */
export function sidesOf(state: Pick<DotsState, "cols" | "rows">, box: number): [number, number, number, number] {
  const col = box % state.cols;
  const row = Math.floor(box / state.cols);
  return [
    horizontalLine(state, col, row),
    horizontalLine(state, col, row + 1),
    verticalLine(state, col, row),
    verticalLine(state, col + 1, row),
  ];
}

/** The one or two boxes a line borders. */
export function boxesBeside(state: Pick<DotsState, "cols" | "rows">, line: number): number[] {
  const g = lineGeometry(state, line);
  const result: number[] = [];
  if (g.horizontal) {
    if (g.row > 0) result.push((g.row - 1) * state.cols + g.col);
    if (g.row < state.rows) result.push(g.row * state.cols + g.col);
  } else {
    if (g.col > 0) result.push(g.row * state.cols + g.col - 1);
    if (g.col < state.cols) result.push(g.row * state.cols + g.col);
  }
  return result;
}

function sidesDrawn(state: DotsState, box: number): number {
  let count = 0;
  for (const side of sidesOf(state, box)) if (state.lines[side] !== 0) count += 1;
  return count;
}

// ---------- Playing ----------

export function isOver(state: DotsState): boolean {
  return state.lines.every((owner) => owner !== 0);
}

export function freeLines(state: DotsState): number[] {
  const result: number[] = [];
  state.lines.forEach((owner, index) => {
    if (owner === 0) result.push(index);
  });
  return result;
}

/** Draws a line for whoever's turn it is. Returns the same state if the move is not allowed. */
export function play(state: DotsState, line: number): DotsState {
  if (line < 0 || line >= state.lines.length || state.lines[line] !== 0 || isOver(state)) return state;
  const lines = state.lines.slice();
  lines[line] = state.turn;
  const boxes = state.boxes.slice();
  const scores: [number, number] = [state.scores[0], state.scores[1]];
  let claimed = 0;
  const next = { ...state, lines };
  for (const box of boxesBeside(state, line)) {
    if (sidesDrawn(next, box) === 4) {
      boxes[box] = state.turn;
      scores[state.turn - 1] += 1;
      claimed += 1;
    }
  }
  return {
    ...state,
    lines,
    boxes,
    scores,
    last: line,
    // Claiming a box earns another turn.
    turn: claimed > 0 ? state.turn : state.turn === 1 ? 2 : 1,
  };
}

export type Outcome = { kind: "win"; winner: Player } | { kind: "draw" } | null;

export function outcomeOf(state: DotsState): Outcome {
  if (!isOver(state)) return null;
  if (state.scores[0] === state.scores[1]) return { kind: "draw" };
  return { kind: "win", winner: state.scores[0] > state.scores[1] ? 1 : 2 };
}

// ---------- Move types the computer reasons about ----------

/** Lines that finish a box right now. */
export function capturingLines(state: DotsState): number[] {
  return freeLines(state).filter((line) => boxesBeside(state, line).some((box) => sidesDrawn(state, box) === 3));
}

/** Lines that do not hand the opponent a box: they leave no box with three sides. */
export function safeLines(state: DotsState): number[] {
  return freeLines(state).filter((line) => boxesBeside(state, line).every((box) => sidesDrawn(state, box) < 2));
}

/**
 * How many boxes the opponent could take in a row after this line is drawn,
 * if they keep taking. Used to pick the cheapest line to give away.
 */
export function boxesGivenAway(state: DotsState, line: number): number {
  let current = play(state, line);
  if (current.turn === state.turn) return 0;
  const taker = current.turn;
  let taken = 0;
  for (;;) {
    const captures = capturingLines(current);
    if (captures.length === 0 || current.turn !== taker) break;
    const before = current.scores[taker - 1];
    current = play(current, captures[0]);
    taken += current.scores[taker - 1] - before;
  }
  return taken;
}

// ---------- Chains and loops (the endgame) ----------

export interface Component {
  kind: "chain" | "loop";
  /** The boxes in it. */
  boxes: number[];
}

/**
 * When no safe lines are left, the unclaimed boxes form chains (a row of
 * boxes you can eat one after another) and loops (chains that join up).
 * Returns them, or null if the board is not in that simple shape yet (for
 * example a box with fewer than two sides drawn, where chains meet).
 */
export function components(state: DotsState): Component[] | null {
  const free = new Set<number>();
  for (let box = 0; box < state.boxes.length; box += 1) {
    if (state.boxes[box] !== 0) continue;
    if (sidesDrawn(state, box) !== 2) return null;
    free.add(box);
  }
  const seen = new Set<number>();
  const result: Component[] = [];
  /** Boxes joined to this one through an undrawn side (an open side with no box beyond is the edge of the board). */
  const neighbours = (box: number): Array<number | null> =>
    sidesOf(state, box)
      .filter((side) => state.lines[side] === 0)
      .map((side) => boxesBeside(state, side).find((other) => other !== box) ?? null);

  for (const start of free) {
    if (seen.has(start)) continue;
    // Walk both ways from the start box.
    const boxes = [start];
    seen.add(start);
    let isLoop = false;
    for (const first of neighbours(start)) {
      let previous = start;
      let current = first;
      while (current !== null && free.has(current) && !seen.has(current)) {
        seen.add(current);
        boxes.push(current);
        const onward = neighbours(current).filter((next) => next !== previous);
        previous = current;
        current = onward[0] ?? null;
      }
      if (current === start) isLoop = true;
    }
    result.push({ kind: isLoop ? "loop" : "chain", boxes });
  }
  return result;
}

/**
 * The net score for the player in control of the endgame (the one who
 * gets handed each chain) when the other player must open one of these
 * pieces, both playing perfectly. This is the classic chain-counting
 * reasoning: the controller can take a whole chain and give up control,
 * or take all but two boxes (four for a loop) to keep it.
 */
export function controlValue(pieces: Array<{ kind: "chain" | "loop"; size: number }>): number {
  const memo = new Map<string, number>();
  const solve = (list: Array<{ kind: "chain" | "loop"; size: number }>): number => {
    if (list.length === 0) return 0;
    const key = list
      .map((piece) => `${piece.kind[0]}${piece.size}`)
      .sort()
      .join(",");
    const known = memo.get(key);
    if (known !== undefined) return known;
    let best = Infinity;
    for (let i = 0; i < list.length; i += 1) {
      const piece = list[i];
      const rest = solve(list.filter((_, index) => index !== i));
      let value: number;
      if (piece.kind === "loop") value = Math.max(piece.size - rest, piece.size - 8 + rest);
      else if (piece.size <= 2) value = piece.size - rest;
      else value = Math.max(piece.size - rest, piece.size - 4 + rest);
      best = Math.min(best, value);
    }
    memo.set(key, best);
    return best;
  };
  return solve(pieces);
}

// ---------- Exact search for the last few moves ----------

/** The best net number of boxes `me` can still gain from here, both sides playing perfectly. */
function search(state: DotsState, me: Player, memo: Map<string, number>): number {
  if (isOver(state)) return 0;
  const key = state.lines.map((owner) => (owner === 0 ? "0" : "1")).join("") + state.turn;
  const known = memo.get(key);
  if (known !== undefined) return known;
  const maximising = state.turn === me;
  let best = maximising ? -Infinity : Infinity;
  for (const line of freeLines(state)) {
    const next = play(state, line);
    const claimed = next.scores[state.turn - 1] - state.scores[state.turn - 1];
    const value = (maximising ? claimed : -claimed) + search(next, me, memo);
    best = maximising ? Math.max(best, value) : Math.min(best, value);
  }
  memo.set(key, best);
  return best;
}

/** Lines left at which the computer starts searching every possibility. */
const SEARCH_FROM = 13;

// ---------- The computer opponent ----------

function pick<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length)];
}

/** The cheapest line to give away when every line gives something. */
function cheapestSacrifice(state: DotsState, random: () => number): number {
  const options = freeLines(state);
  let cheapest = Infinity;
  let best: number[] = [];
  for (const line of options) {
    const cost = boxesGivenAway(state, line);
    if (cost < cheapest) {
      cheapest = cost;
      best = [line];
    } else if (cost === cheapest) best.push(line);
  }
  return pick(best, random);
}

/**
 * The computer's line. Easy plays almost at random, Medium never gives a
 * box away when it can help it, Hard also plays the endgame properly:
 * counting chains, and giving two boxes away on purpose to keep control.
 */
export function chooseLine(state: DotsState, level: Level, random: () => number = Math.random): number {
  const free = freeLines(state);
  const captures = capturingLines(state);
  const safe = safeLines(state);

  if (level === "easy") {
    if (captures.length > 0 && random() < 0.6) return pick(captures, random);
    if (safe.length > 0 && random() < 0.5) return pick(safe, random);
    return pick(free, random);
  }

  if (level === "medium") {
    if (captures.length > 0) return pick(captures, random);
    if (safe.length > 0) return pick(safe, random);
    return cheapestSacrifice(state, random);
  }

  // Hard.
  if (free.length <= SEARCH_FROM) {
    const me = state.turn;
    const memo = new Map<string, number>();
    let bestValue = -Infinity;
    let best: number[] = [];
    for (const line of free) {
      const next = play(state, line);
      const value = next.scores[me - 1] - state.scores[me - 1] + search(next, me, memo);
      if (value > bestValue) {
        bestValue = value;
        best = [line];
      } else if (value === bestValue) best.push(line);
    }
    return pick(best, random);
  }

  if (captures.length > 0) {
    // With safe lines still about, taking what is offered costs nothing.
    if (safe.length > 0) return pick(captures, random);
    const handout = doubleDealLine(state);
    if (handout !== null) return handout;
    return pick(captures, random);
  }
  if (safe.length > 0) return pick(safe, random);

  // Every line gives something away. Open the piece that costs least in the long run.
  return bestOpening(state, random) ?? cheapestSacrifice(state, random);
}

/**
 * While eating a chain in the endgame: when only two boxes of it are left,
 * decide whether to stop and hand those two over as a pair. That costs two
 * boxes but makes the opponent open the next chain, so it pays when the
 * chains still to come are worth more. Returns the line that hands the
 * pair over, or null to keep eating.
 */
function doubleDealLine(state: DotsState): number | null {
  const me = state.turn;
  for (const line of capturingLines(state)) {
    const beside = boxesBeside(state, line);
    const ready = beside.find((box) => state.boxes[box] === 0 && sidesDrawn(state, box) === 3);
    const last = beside.find((box) => box !== ready);
    if (ready === undefined || last === undefined) continue;
    if (state.boxes[last] !== 0 || sidesDrawn(state, last) !== 2) continue;
    const otherOpen = sidesOf(state, last).filter((side) => state.lines[side] === 0 && side !== line);
    if (otherOpen.length !== 1) continue;
    const far = otherOpen[0];
    const beyond = boxesBeside(state, far).find((box) => box !== last);
    // The chain carries on past these two boxes: keep eating for now.
    if (beyond !== undefined && state.boxes[beyond] === 0) continue;

    // What is left once everything on offer has been eaten?
    let current = state;
    while (current.turn === me && capturingLines(current).length > 0) current = play(current, capturingLines(current)[0]);
    if (isOver(current)) return null;
    const rest = components(current);
    if (!rest || rest.length === 0) return null;
    const value = controlValue(rest.map((piece) => ({ kind: piece.kind, size: piece.boxes.length })));
    // Handing over two (-2) and keeping control (+value) against taking two (+2) and giving control away (-value).
    return value > 2 ? far : null;
  }
  return null;
}

/** With no safe lines, the line that opens the piece least valuable to the opponent. */
function bestOpening(state: DotsState, random: () => number): number | null {
  const pieces = components(state);
  if (!pieces || pieces.length === 0) return null;
  const sized = pieces.map((piece) => ({ kind: piece.kind, size: piece.boxes.length }));
  let bestCost = Infinity;
  let bestPieces: Component[] = [];
  pieces.forEach((piece, index) => {
    const rest = sized.filter((_, i) => i !== index);
    const size = piece.boxes.length;
    const restValue = controlValue(rest);
    const cost =
      piece.kind === "loop"
        ? Math.max(size - restValue, size - 8 + restValue)
        : size <= 2
          ? size - restValue
          : Math.max(size - restValue, size - 4 + restValue);
    if (cost < bestCost) {
      bestCost = cost;
      bestPieces = [piece];
    } else if (cost === bestCost) bestPieces.push(piece);
  });
  const chosen = pick(bestPieces, random);
  // Open it: for a two-box chain, draw the line between the two boxes so
  // the opponent cannot keep control by declining; otherwise any line of it.
  const inside = new Set(chosen.boxes);
  const candidates = freeLines(state).filter((line) => boxesBeside(state, line).some((box) => inside.has(box)));
  if (chosen.kind === "chain" && chosen.boxes.length === 2) {
    const middle = candidates.find((line) => boxesBeside(state, line).every((box) => inside.has(box)));
    if (middle !== undefined) return middle;
  }
  return candidates.length > 0 ? pick(candidates, random) : null;
}
