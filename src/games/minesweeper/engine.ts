/**
 * Minesweeper rules, with no drawing or mouse handling. See engine.test.ts.
 */

export type Difficulty = "beginner" | "intermediate" | "expert";

export interface DifficultySettings {
  label: string;
  cols: number;
  rows: number;
  mines: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultySettings> = {
  beginner: { label: "Beginner", cols: 9, rows: 9, mines: 10 },
  intermediate: { label: "Intermediate", cols: 16, rows: 16, mines: 40 },
  expert: { label: "Expert", cols: 30, rows: 16, mines: 99 },
};

export type CellState = "hidden" | "revealed" | "flagged";
export type Status = "ready" | "playing" | "won" | "lost";

export interface Cell {
  mine: boolean;
  /** How many of the eight surrounding squares hold a mine. */
  adjacent: number;
  state: CellState;
  /** The mine the player stepped on. */
  exploded: boolean;
  /** A flag that turned out not to be on a mine, shown after losing. */
  wrongFlag: boolean;
}

export class MinesweeperEngine {
  readonly cols: number;
  readonly rows: number;
  readonly mines: number;
  cells: Cell[] = [];
  status: Status = "ready";
  flags = 0;
  revealedCount = 0;

  private readonly random: () => number;

  constructor(settings: { cols: number; rows: number; mines: number }, random: () => number = Math.random) {
    this.cols = settings.cols;
    this.rows = settings.rows;
    // Always leave at least one square without a mine.
    this.mines = Math.min(settings.mines, this.cols * this.rows - 1);
    this.random = random;
    this.reset();
  }

  reset(): void {
    this.cells = Array.from({ length: this.cols * this.rows }, () => ({
      mine: false,
      adjacent: 0,
      state: "hidden" as CellState,
      exploded: false,
      wrongFlag: false,
    }));
    this.status = "ready";
    this.flags = 0;
    this.revealedCount = 0;
  }

  index(x: number, y: number): number {
    return y * this.cols + x;
  }

  cell(x: number, y: number): Cell {
    return this.cells[this.index(x, y)];
  }

  /** Mines minus flags placed: the number shown in the counter. */
  get minesLeft(): number {
    return this.mines - this.flags;
  }

  neighbours(x: number, y: number): Array<[number, number]> {
    const result: Array<[number, number]> = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < this.cols && ny >= 0 && ny < this.rows) result.push([nx, ny]);
      }
    }
    return result;
  }

  /**
   * Lays the mines after the first click, so the first click is always
   * safe. Where the board has room, the squares around the first click are
   * kept clear too, which opens up an area to start from.
   */
  private layMines(safeX: number, safeY: number): void {
    const total = this.cols * this.rows;
    const safeIndex = this.index(safeX, safeY);
    const nearby = new Set(this.neighbours(safeX, safeY).map(([x, y]) => this.index(x, y)));

    let candidates: number[] = [];
    for (let i = 0; i < total; i++) {
      if (i !== safeIndex && !nearby.has(i)) candidates.push(i);
    }
    if (candidates.length < this.mines) {
      // A tiny or very crowded board: only the clicked square itself is guaranteed safe.
      candidates = [];
      for (let i = 0; i < total; i++) if (i !== safeIndex) candidates.push(i);
    }

    // Shuffle, then take the first `mines` squares.
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    for (const i of candidates.slice(0, this.mines)) this.cells[i].mine = true;

    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        this.cell(x, y).adjacent = this.neighbours(x, y).filter(([nx, ny]) => this.cell(nx, ny).mine).length;
      }
    }
  }

  /** Uncovers a square. Returns the squares that were newly uncovered. */
  reveal(x: number, y: number): Array<[number, number]> {
    if (this.status === "won" || this.status === "lost") return [];
    const start = this.cell(x, y);
    if (start.state !== "hidden") return [];

    if (this.status === "ready") {
      this.layMines(x, y);
      this.status = "playing";
    }

    if (start.mine) {
      start.exploded = true;
      this.lose();
      return [[x, y]];
    }

    // Spread outward from the clicked square. Squares with no mines around
    // them uncover their neighbours too. A list is used instead of a
    // function calling itself, so a huge open area cannot overflow.
    const uncovered: Array<[number, number]> = [];
    const pending: Array<[number, number]> = [[x, y]];
    while (pending.length > 0) {
      const [cx, cy] = pending.pop() as [number, number];
      const current = this.cell(cx, cy);
      if (current.state !== "hidden" || current.mine) continue;
      current.state = "revealed";
      this.revealedCount++;
      uncovered.push([cx, cy]);
      if (current.adjacent === 0) pending.push(...this.neighbours(cx, cy));
    }

    this.checkWin();
    return uncovered;
  }

  /** Places or removes a flag. Returns whether anything changed. */
  toggleFlag(x: number, y: number): boolean {
    if (this.status === "won" || this.status === "lost") return false;
    const target = this.cell(x, y);
    if (target.state === "revealed") return false;
    if (target.state === "flagged") {
      target.state = "hidden";
      this.flags--;
    } else {
      target.state = "flagged";
      this.flags++;
    }
    return true;
  }

  /**
   * Clicking an uncovered number whose flags are all placed uncovers the
   * rest of the squares around it. If a flag is in the wrong place this
   * can set off a mine, as in every version of the game.
   */
  chord(x: number, y: number): Array<[number, number]> {
    if (this.status !== "playing") return [];
    const target = this.cell(x, y);
    if (target.state !== "revealed" || target.adjacent === 0) return [];

    const around = this.neighbours(x, y);
    const flagged = around.filter(([nx, ny]) => this.cell(nx, ny).state === "flagged").length;
    if (flagged !== target.adjacent) return [];

    const uncovered: Array<[number, number]> = [];
    for (const [nx, ny] of around) {
      if (this.cell(nx, ny).state === "hidden") {
        uncovered.push(...this.reveal(nx, ny));
        if (this.status !== "playing") break;
      }
    }
    return uncovered;
  }

  private lose(): void {
    this.status = "lost";
    for (const current of this.cells) {
      if (current.mine && current.state !== "flagged") current.state = "revealed";
      if (!current.mine && current.state === "flagged") current.wrongFlag = true;
    }
  }

  private checkWin(): void {
    if (this.revealedCount !== this.cols * this.rows - this.mines) return;
    this.status = "won";
    // Finish the job for the player: flag every remaining mine.
    for (const current of this.cells) {
      if (current.mine && current.state !== "flagged") {
        current.state = "flagged";
        this.flags++;
      }
    }
  }
}
