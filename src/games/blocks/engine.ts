/**
 * Tetris rules. No drawing and no keyboard handling happens here: this
 * file only knows the playing field, the pieces and the score, which is
 * what makes it possible to test every rule automatically (engine.test.ts).
 *
 * The rules follow the conventions modern falling-block games share:
 *
 * - a field 10 wide and 20 tall, with hidden rows above for new pieces
 * - seven four-square pieces, dealt from a shuffled "bag" of all seven so
 *   no piece can stay away for long
 * - pieces rotate about their centre and, when blocked, try a short list
 *   of nudges ("wall kicks") before giving up
 * - a landed piece waits half a second before it locks, and moving it
 *   restarts that wait a limited number of times
 */

export const COLS = 10;
export const VISIBLE_ROWS = 20;
/** Rows above the visible field where pieces appear. */
export const HIDDEN_ROWS = 20;
export const ROWS = VISIBLE_ROWS + HIDDEN_ROWS;

export const PIECE_TYPES = ["I", "J", "L", "O", "S", "T", "Z"] as const;
export type PieceType = (typeof PIECE_TYPES)[number];
export type Rotation = 0 | 1 | 2 | 3;
export type Cell = PieceType | null;

export interface ActivePiece {
  type: PieceType;
  rotation: Rotation;
  /** Column of the left edge of the piece's box. */
  x: number;
  /** Row of the top edge of the piece's box. Row 0 is the very top, hidden rows included. */
  y: number;
}

/** What happened when the last piece locked, for scoring pop-ups and sound. */
export interface ClearInfo {
  lines: number;
  tSpin: boolean;
  /** A "mini" T-spin: the T turned in, but its pointed side is not boxed in. Worth less. */
  mini: boolean;
  /** The clear left the whole field empty. */
  perfectClear: boolean;
  backToBack: boolean;
  /** 0 for a first clear, 1 for the second in a row, and so on. */
  combo: number;
  points: number;
  /** Visible row numbers (0 is the top visible row) that were cleared. */
  rows: number[];
}

export type Status = "playing" | "over";

/** A game saved part-way through. */
export interface BlocksSnapshot {
  board: Cell[][];
  active: ActivePiece | null;
  held: PieceType | null;
  canHold: boolean;
  queue: PieceType[];
  score: number;
  lines: number;
  level: number;
  combo: number;
  backToBack: boolean;
  lockCount: number;
}

const LOCK_DELAY_MS = 500;
const MAX_LOCK_RESETS = 15;
const LINES_PER_LEVEL = 10;
const MAX_SPEED_LEVEL = 20;
export const QUEUE_LENGTH = 5;

/** Each piece drawn in its box, as it first appears. 1 marks a filled square. */
const BASE_SHAPES: Record<PieceType, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
};

function rotateClockwise(shape: number[][]): number[][] {
  const size = shape.length;
  return shape.map((_, row) => shape.map((__, col) => shape[size - 1 - col][row]));
}

function cellsOf(shape: number[][]): Array<[number, number]> {
  const cells: Array<[number, number]> = [];
  shape.forEach((line, row) =>
    line.forEach((filled, col) => {
      if (filled) cells.push([col, row]);
    }),
  );
  return cells;
}

/** For every piece and each of its four rotations: the [column, row] offsets of its squares. */
export const SHAPES: Record<PieceType, Array<Array<[number, number]>>> = Object.fromEntries(
  PIECE_TYPES.map((type) => {
    const rotations: Array<Array<[number, number]>> = [];
    let shape = BASE_SHAPES[type];
    for (let i = 0; i < 4; i++) {
      rotations.push(cellsOf(shape));
      shape = rotateClockwise(shape);
    }
    return [type, rotations];
  }),
) as Record<PieceType, Array<Array<[number, number]>>>;

/**
 * Wall kicks: when a rotation is blocked, these [right, up] nudges are
 * tried in order and the first that fits is used. The key is
 * "from rotation > to rotation". The long bar has its own table.
 */
type KickTable = Record<string, Array<[number, number]>>;

const KICKS: KickTable = {
  "0>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "1>0": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "1>2": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "2>1": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "2>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "3>2": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "3>0": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "0>3": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

const KICKS_I: KickTable = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

/** Points for clearing 0 to 4 lines, before the level multiplier. */
const LINE_POINTS = [0, 100, 300, 500, 800];
/** The same when the clear was made by spinning a T piece into a tight slot. */
const T_SPIN_POINTS = [400, 800, 1200, 1600];
/** A mini T-spin (the T's pointed side is open): nothing, single, double. */
const MINI_T_SPIN_POINTS = [100, 200, 400];
/** Bonus for emptying the whole field with a single, double, triple or Tetris. */
const PERFECT_CLEAR_POINTS = [0, 800, 1200, 1800, 2000];
/** Bonus for a perfect clear made with a back-to-back Tetris. */
const PERFECT_CLEAR_B2B_TETRIS = 3200;

/** Milliseconds a piece takes to fall one row at a given level. */
export function fallInterval(level: number): number {
  const capped = Math.min(Math.max(level, 1), MAX_SPEED_LEVEL);
  return Math.pow(0.8 - (capped - 1) * 0.007, capped - 1) * 1000;
}

export class BlocksEngine {
  /** board[row][col]. Row 0 is the top hidden row; the last row is the floor. */
  board: Cell[][] = [];
  active: ActivePiece | null = null;
  held: PieceType | null = null;
  canHold = true;
  queue: PieceType[] = [];
  score = 0;
  lines = 0;
  level = 1;
  /** -1 when the last piece cleared nothing. */
  combo = -1;
  /** True when the last line clear was a four-line or T-spin clear. */
  backToBack = false;
  status: Status = "playing";
  lastClear: ClearInfo | null = null;
  /** Goes up by one each time a piece locks, so the screen can notice. */
  lockCount = 0;

  private readonly random: () => number;
  private readonly startLevel: number;
  private fallTimer = 0;
  private lockTimer = 0;
  private lockResets = 0;
  private lowestRow = 0;
  private lastMoveWasRotation = false;
  /** Which wall-kick test the last rotation used (0 is a plain turn). The fifth one always counts as a full T-spin. */
  private lastKick = 0;

  constructor(random: () => number = Math.random, startLevel = 1) {
    this.random = random;
    this.startLevel = startLevel;
    this.reset();
  }

  reset(): void {
    this.board = Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));
    this.active = null;
    this.held = null;
    this.canHold = true;
    this.queue = [];
    this.score = 0;
    this.lines = 0;
    this.level = this.startLevel;
    this.combo = -1;
    this.backToBack = false;
    this.status = "playing";
    this.lastClear = null;
    this.lockCount = 0;
    this.fillQueue();
    this.spawn(this.takeNext());
  }

  // ---------- Queue ----------

  /** Tops the queue up with freshly shuffled bags of all seven pieces. */
  private fillQueue(): void {
    while (this.queue.length < QUEUE_LENGTH + 1) {
      const bag = [...PIECE_TYPES];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      this.queue.push(...bag);
    }
  }

  private takeNext(): PieceType {
    const next = this.queue.shift() as PieceType;
    this.fillQueue();
    return next;
  }

  /** The upcoming pieces, soonest first. */
  get preview(): PieceType[] {
    return this.queue.slice(0, QUEUE_LENGTH);
  }

  // ---------- Geometry ----------

  cellsFor(piece: ActivePiece): Array<[number, number]> {
    return SHAPES[piece.type][piece.rotation].map(([dx, dy]) => [piece.x + dx, piece.y + dy]);
  }

  private fits(piece: ActivePiece): boolean {
    return this.cellsFor(piece).every(
      ([x, y]) => x >= 0 && x < COLS && y >= 0 && y < ROWS && this.board[y][x] === null,
    );
  }

  private isGrounded(): boolean {
    return this.active !== null && !this.fits({ ...this.active, y: this.active.y + 1 });
  }

  /** Where the active piece would land if dropped straight down. */
  get ghost(): ActivePiece | null {
    if (!this.active) return null;
    const ghost = { ...this.active };
    while (this.fits({ ...ghost, y: ghost.y + 1 })) ghost.y++;
    return ghost;
  }

  // ---------- Spawning ----------

  private spawn(type: PieceType): void {
    const size = BASE_SHAPES[type].length;
    const piece: ActivePiece = {
      type,
      rotation: 0,
      x: Math.floor((COLS - size) / 2),
      // The piece's filled squares start in the two hidden rows just above the field.
      y: HIDDEN_ROWS - 2,
    };

    this.fallTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.lastMoveWasRotation = false;

    if (!this.fits(piece)) {
      // The stack has reached the top: there is no room for a new piece.
      this.active = null;
      this.status = "over";
      return;
    }

    this.active = piece;
    this.lowestRow = piece.y;
    // A new piece steps into view straight away if it can.
    if (this.fits({ ...piece, y: piece.y + 1 })) {
      piece.y++;
      this.lowestRow = piece.y;
    }
  }

  // ---------- Player actions ----------

  /** Called after any successful move or rotation, to manage the lock wait. */
  private afterShift(): void {
    if (!this.active) return;
    if (this.active.y > this.lowestRow) {
      // Reaching a new low gives a fresh allowance of lock resets.
      this.lowestRow = this.active.y;
      this.lockResets = 0;
      this.lockTimer = 0;
    } else if (this.lockResets < MAX_LOCK_RESETS) {
      this.lockResets++;
      this.lockTimer = 0;
    }
  }

  /** Moves one column left (-1) or right (1). Returns whether it moved. */
  move(direction: -1 | 1): boolean {
    if (this.status !== "playing" || !this.active) return false;
    const moved = { ...this.active, x: this.active.x + direction };
    if (!this.fits(moved)) return false;
    this.active = moved;
    this.lastMoveWasRotation = false;
    this.afterShift();
    return true;
  }

  /** Rotates a quarter turn clockwise (1) or counter-clockwise (-1). Returns whether it turned. */
  rotate(direction: 1 | -1): boolean {
    if (this.status !== "playing" || !this.active) return false;
    if (this.active.type === "O") return false;

    const from = this.active.rotation;
    const to = ((from + direction + 4) % 4) as Rotation;
    const table = this.active.type === "I" ? KICKS_I : KICKS;

    for (const [kick, [right, up]] of table[`${from}>${to}`].entries()) {
      // Rows count downward here, so "up" is subtracted.
      const turned: ActivePiece = {
        ...this.active,
        rotation: to,
        x: this.active.x + right,
        y: this.active.y - up,
      };
      if (this.fits(turned)) {
        this.active = turned;
        this.lastMoveWasRotation = true;
        this.lastKick = kick;
        this.afterShift();
        return true;
      }
    }
    return false;
  }

  /** Moves down one row by the player's choice, for one point. Returns whether it moved. */
  softDrop(): boolean {
    if (this.status !== "playing" || !this.active) return false;
    if (this.isGrounded()) return false;
    this.active = { ...this.active, y: this.active.y + 1 };
    this.score += 1;
    this.fallTimer = 0;
    this.lastMoveWasRotation = false;
    this.afterShift();
    return true;
  }

  /** Drops the piece to the floor and locks it at once, for two points a row. */
  hardDrop(): void {
    if (this.status !== "playing" || !this.active) return;
    const landing = this.ghost as ActivePiece;
    const distance = landing.y - this.active.y;
    if (distance > 0) this.lastMoveWasRotation = false;
    this.score += distance * 2;
    this.active = landing;
    this.lock();
  }

  /** Swaps the active piece with the held one. Allowed once per piece. Returns whether it swapped. */
  hold(): boolean {
    if (this.status !== "playing" || !this.active || !this.canHold) return false;
    const stored = this.held;
    this.held = this.active.type;
    this.spawn(stored ?? this.takeNext());
    this.canHold = false;
    return true;
  }

  // ---------- Time ----------

  /** Advances the game by a number of milliseconds: gravity and the lock wait. */
  tick(elapsedMs: number): void {
    if (this.status !== "playing" || !this.active) return;

    if (this.isGrounded()) {
      this.fallTimer = 0;
      this.lockTimer += elapsedMs;
      if (this.lockTimer >= LOCK_DELAY_MS || this.lockResets >= MAX_LOCK_RESETS) {
        this.lock();
      }
      return;
    }

    this.fallTimer += elapsedMs;
    const interval = fallInterval(this.level);
    while (this.fallTimer >= interval && this.active && !this.isGrounded()) {
      this.fallTimer -= interval;
      this.active = { ...this.active, y: this.active.y + 1 };
      this.lastMoveWasRotation = false;
      if (this.active.y > this.lowestRow) {
        this.lowestRow = this.active.y;
        this.lockResets = 0;
        this.lockTimer = 0;
      }
    }
  }

  // ---------- Locking and scoring ----------

  /**
   * T-spins, scored the way modern Tetris does. The T must have turned as
   * its last move, and at least three of the four squares diagonal to its
   * centre must be blocked (by blocks, walls or the floor). If both squares
   * on its pointed side are blocked it is a full T-spin; otherwise it is a
   * "mini", unless the turn needed the last, biggest wall kick.
   */
  private tSpinKind(): "full" | "mini" | null {
    const piece = this.active;
    if (!piece || piece.type !== "T" || !this.lastMoveWasRotation) return null;
    const blockedAt = ([x, y]: [number, number]) => x < 0 || x >= COLS || y >= ROWS || y < 0 || this.board[y][x] !== null;
    const topLeft: [number, number] = [piece.x, piece.y];
    const topRight: [number, number] = [piece.x + 2, piece.y];
    const bottomLeft: [number, number] = [piece.x, piece.y + 2];
    const bottomRight: [number, number] = [piece.x + 2, piece.y + 2];
    const corners = [topLeft, topRight, bottomLeft, bottomRight];
    if (corners.filter(blockedAt).length < 3) return null;
    // The two corners on the side the T points to, for each rotation: up, right, down, left.
    const front: Array<[[number, number], [number, number]]> = [
      [topLeft, topRight],
      [topRight, bottomRight],
      [bottomLeft, bottomRight],
      [topLeft, bottomLeft],
    ];
    const [a, b] = front[piece.rotation];
    if ((blockedAt(a) && blockedAt(b)) || this.lastKick === 4) return "full";
    return "mini";
  }

  private lock(): void {
    const piece = this.active;
    if (!piece) return;

    const spin = this.tSpinKind();
    const tSpin = spin !== null;
    const mini = spin === "mini";
    const cells = this.cellsFor(piece);
    for (const [x, y] of cells) this.board[y][x] = piece.type;
    this.lockCount++;

    // A piece that locks entirely above the visible field ends the game.
    const lockedOutOfSight = cells.every(([, y]) => y < HIDDEN_ROWS);

    const fullRows: number[] = [];
    for (let row = 0; row < ROWS; row++) {
      if (this.board[row].every((cell) => cell !== null)) fullRows.push(row);
    }
    for (const row of fullRows) {
      this.board.splice(row, 1);
      this.board.unshift(Array<Cell>(COLS).fill(null));
    }

    const cleared = fullRows.length;
    const levelBefore = this.level;
    let points = 0;
    let backToBackBonus = false;

    const perfectClear = cleared > 0 && this.board.every((line) => line.every((cell) => cell === null));

    if (cleared > 0) {
      this.combo++;
      // Tetrises and T-spin clears (minis too) are "difficult": two in a row earn half as much again.
      const difficult = cleared === 4 || tSpin;
      const base = mini ? MINI_T_SPIN_POINTS[Math.min(cleared, 2)] : tSpin ? T_SPIN_POINTS[cleared] : LINE_POINTS[cleared];
      points = base * levelBefore;
      if (difficult && this.backToBack) {
        points = Math.floor(points * 1.5);
        backToBackBonus = true;
      }
      this.backToBack = difficult;
      if (this.combo > 0) points += 50 * this.combo * levelBefore;
      if (perfectClear) {
        const bonus = cleared === 4 && backToBackBonus ? PERFECT_CLEAR_B2B_TETRIS : PERFECT_CLEAR_POINTS[cleared];
        points += bonus * levelBefore;
      }

      this.lines += cleared;
      this.level = Math.max(this.startLevel, Math.floor(this.lines / LINES_PER_LEVEL) + 1);
    } else {
      this.combo = -1;
      if (tSpin) points = (mini ? MINI_T_SPIN_POINTS[0] : T_SPIN_POINTS[0]) * levelBefore;
    }

    this.score += points;
    this.lastClear =
      cleared > 0 || tSpin
        ? {
            lines: cleared,
            tSpin,
            mini,
            perfectClear,
            backToBack: backToBackBonus,
            combo: Math.max(this.combo, 0),
            points,
            rows: fullRows.map((row) => row - HIDDEN_ROWS),
          }
        : null;

    this.canHold = true;
    this.active = null;

    if (lockedOutOfSight && cleared === 0) {
      this.status = "over";
      return;
    }
    this.spawn(this.takeNext());
  }

  // ---------- Saving and resuming ----------

  /** Everything needed to carry on this game later, as plain data that can be saved to disk. */
  snapshot(): BlocksSnapshot {
    return {
      board: this.board.map((row) => row.slice()),
      active: this.active ? { ...this.active } : null,
      held: this.held,
      canHold: this.canHold,
      queue: this.queue.slice(),
      score: this.score,
      lines: this.lines,
      level: this.level,
      combo: this.combo,
      backToBack: this.backToBack,
      lockCount: this.lockCount,
    };
  }

  /**
   * Puts a saved game back. Saved data can be old or damaged, so every part
   * is checked first; if anything is wrong nothing changes and this
   * returns false.
   */
  restore(saved: unknown): boolean {
    if (typeof saved !== "object" || saved === null) return false;
    const data = saved as Partial<BlocksSnapshot>;
    const isPiece = (value: unknown): value is PieceType => PIECE_TYPES.includes(value as PieceType);
    const isCount = (value: unknown, min = 0) => typeof value === "number" && Number.isInteger(value) && value >= min;
    if (!Array.isArray(data.board) || data.board.length !== ROWS) return false;
    if (!data.board.every((row) => Array.isArray(row) && row.length === COLS && row.every((cell) => cell === null || isPiece(cell)))) return false;
    if (!Array.isArray(data.queue) || data.queue.length < QUEUE_LENGTH || !data.queue.every(isPiece)) return false;
    if (!(data.held === null || isPiece(data.held)) || typeof data.canHold !== "boolean") return false;
    if (!isCount(data.score) || !isCount(data.lines) || !isCount(data.level, 1) || !isCount(data.combo, -1)) return false;
    if (typeof data.backToBack !== "boolean" || !isCount(data.lockCount)) return false;
    const active = data.active;
    if (active !== null) {
      if (typeof active !== "object" || !isPiece(active.type) || ![0, 1, 2, 3].includes(active.rotation)) return false;
      if (!Number.isInteger(active.x) || !Number.isInteger(active.y)) return false;
    }

    this.board = data.board.map((row) => row.slice());
    this.queue = data.queue.slice();
    this.held = data.held;
    this.canHold = data.canHold;
    this.score = data.score as number;
    this.lines = data.lines as number;
    this.level = data.level as number;
    this.combo = data.combo as number;
    this.backToBack = data.backToBack;
    this.lockCount = data.lockCount as number;
    this.status = "playing";
    this.lastClear = null;
    this.fallTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.lastMoveWasRotation = false;
    this.lastKick = 0;
    if (active && this.fits(active)) {
      this.active = { ...active };
      this.lowestRow = active.y;
    } else {
      this.spawn(active ? active.type : this.takeNext());
    }
    return this.status === "playing";
  }

  /** The 20 visible rows, top first. */
  get visibleBoard(): Cell[][] {
    return this.board.slice(HIDDEN_ROWS);
  }
}
