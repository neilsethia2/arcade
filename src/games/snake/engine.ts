/**
 * Snake rules, with no drawing or keyboard handling. See engine.test.ts.
 */

export const COLS = 24;
export const ROWS = 18;

export type Direction = "up" | "down" | "left" | "right";
export type Mode = "classic" | "fast";
export type Status = "ready" | "playing" | "over" | "won";

export interface Point {
  x: number;
  y: number;
}

interface ModeSettings {
  /** Milliseconds between steps at the start. */
  startInterval: number;
  /** The fastest it ever gets. */
  minInterval: number;
  /** Milliseconds shaved off each time food is eaten. */
  speedUp: number;
  pointsPerFood: number;
}

export const MODES: Record<Mode, ModeSettings> = {
  classic: { startInterval: 150, minInterval: 70, speedUp: 3, pointsPerFood: 10 },
  fast: { startInterval: 95, minInterval: 45, speedUp: 2, pointsPerFood: 15 },
};

const VECTORS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE: Record<Direction, Direction> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

const START_LENGTH = 4;
/** How many turns can be queued ahead, so quick double taps are not lost. */
const MAX_QUEUED_TURNS = 2;

export class SnakeEngine {
  readonly mode: Mode;
  /** The snake's squares, head first. */
  snake: Point[] = [];
  direction: Direction = "right";
  food: Point = { x: 0, y: 0 };
  score = 0;
  eaten = 0;
  status: Status = "ready";
  /** What ended the game, for the game-over message. */
  causeOfDeath: "wall" | "self" | null = null;

  private readonly random: () => number;
  private queuedTurns: Direction[] = [];
  private stepTimer = 0;

  constructor(mode: Mode = "classic", random: () => number = Math.random) {
    this.mode = mode;
    this.random = random;
    this.reset();
  }

  reset(): void {
    const y = Math.floor(ROWS / 2);
    const headX = Math.floor(COLS / 3);
    this.snake = Array.from({ length: START_LENGTH }, (_, i) => ({ x: headX - i, y }));
    this.direction = "right";
    this.queuedTurns = [];
    this.score = 0;
    this.eaten = 0;
    this.status = "ready";
    this.causeOfDeath = null;
    this.stepTimer = 0;
    this.placeFood();
  }

  /** Milliseconds between steps right now. It shrinks as the snake eats. */
  get interval(): number {
    const settings = MODES[this.mode];
    return Math.max(settings.minInterval, settings.startInterval - this.eaten * settings.speedUp);
  }

  /**
   * Asks the snake to turn. Turns are queued and applied one per step, and
   * a turn straight back on itself is ignored. The first turn also starts
   * the game.
   */
  turn(direction: Direction): void {
    if (this.status === "over" || this.status === "won") return;
    const last = this.queuedTurns[this.queuedTurns.length - 1] ?? this.direction;
    if (this.status === "ready") {
      // The snake starts facing right, so it cannot set off to the left.
      if (direction === OPPOSITE[this.direction]) return;
      this.status = "playing";
    }
    if (direction === last || direction === OPPOSITE[last]) return;
    if (this.queuedTurns.length < MAX_QUEUED_TURNS) this.queuedTurns.push(direction);
  }

  /** Starts moving in the current direction without turning. */
  start(): void {
    if (this.status === "ready") this.status = "playing";
  }

  /** Advances time. Returns how many steps the snake took. */
  tick(elapsedMs: number): number {
    if (this.status !== "playing") return 0;
    this.stepTimer += elapsedMs;
    let steps = 0;
    while (this.status === "playing" && this.stepTimer >= this.interval) {
      this.stepTimer -= this.interval;
      this.step();
      steps++;
    }
    return steps;
  }

  /** Moves the snake one square. Returns true if it ate. */
  step(): boolean {
    if (this.status !== "playing") return false;

    const turn = this.queuedTurns.shift();
    if (turn) this.direction = turn;

    const vector = VECTORS[this.direction];
    const head = { x: this.snake[0].x + vector.x, y: this.snake[0].y + vector.y };

    if (head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS) {
      this.status = "over";
      this.causeOfDeath = "wall";
      return false;
    }

    const eating = head.x === this.food.x && head.y === this.food.y;
    // The tail moves out of the way this step, unless the snake is growing.
    const body = eating ? this.snake : this.snake.slice(0, -1);
    if (body.some((part) => part.x === head.x && part.y === head.y)) {
      this.status = "over";
      this.causeOfDeath = "self";
      return false;
    }

    this.snake = [head, ...body];

    if (eating) {
      this.eaten++;
      this.score += MODES[this.mode].pointsPerFood;
      if (this.snake.length === COLS * ROWS) {
        this.status = "won";
      } else {
        this.placeFood();
      }
    }
    return eating;
  }

  /** Puts food on a random empty square. */
  private placeFood(): void {
    const taken = new Set(this.snake.map((part) => part.y * COLS + part.x));
    const free: number[] = [];
    for (let index = 0; index < COLS * ROWS; index++) {
      if (!taken.has(index)) free.push(index);
    }
    const choice = free[Math.floor(this.random() * free.length)];
    this.food = { x: choice % COLS, y: Math.floor(choice / COLS) };
  }
}
