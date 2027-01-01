/**
 * Rock Paper Scissors, and a computer opponent that learns.
 *
 * Rock blunts scissors, scissors cut paper, paper wraps rock.
 *
 * People are bad at being random: they repeat a move after winning, switch
 * after losing, and fall into little patterns. The Hard computer keeps
 * count of what you played after each recent sequence of moves and
 * results, predicts your next move, and plays what beats it. Easy just
 * picks at random, which no one can beat in the long run either, but no
 * one loses to in the long run.
 */

export type Move = "rock" | "paper" | "scissors";
export type Result = "win" | "lose" | "draw";
export type Level = "easy" | "hard";

export const MOVES: Move[] = ["rock", "paper", "scissors"];

const BEATS: Record<Move, Move> = { rock: "scissors", paper: "rock", scissors: "paper" };
const BEATEN_BY: Record<Move, Move> = { rock: "paper", paper: "scissors", scissors: "rock" };

/** The result for the first player. */
export function judge(mine: Move, theirs: Move): Result {
  if (mine === theirs) return "draw";
  return BEATS[mine] === theirs ? "win" : "lose";
}

export function counterTo(move: Move): Move {
  return BEATEN_BY[move];
}

export interface Round {
  /** The person's move (or player 1's in a two-player game). */
  a: Move;
  /** The computer's move (or player 2's). */
  b: Move;
  result: Result;
}

/**
 * The learning opponent. It watches rounds as they are played and, asked
 * for a move, predicts the person's next move from several "experts"
 * (what usually follows the last one, two or three rounds, and overall
 * favourites), trusting each expert by how well it has predicted lately.
 */
export class Predictor {
  private history: Round[] = [];
  /** For each expert: counts of the move that followed each context. */
  private tables: Array<Map<string, [number, number, number]>> = [new Map(), new Map(), new Map(), new Map()];
  /** How well each expert has done recently (higher is better). */
  private scores = [0, 0, 0, 0];
  /** What each expert predicted for the round in progress, to mark it afterwards. */
  private pending: Array<Move | null> = [null, null, null, null];

  private context(depth: number): string | null {
    if (depth === 0) return "";
    if (this.history.length < depth) return null;
    return this.history
      .slice(-depth)
      .map((round) => `${round.a[0]}${round.b[0]}`)
      .join("|");
  }

  private predictWith(expert: number): Move | null {
    const key = this.context(expert);
    if (key === null) return null;
    const counts = this.tables[expert].get(key);
    if (!counts) return null;
    const total = counts[0] + counts[1] + counts[2];
    if (total === 0) return null;
    const best = counts.indexOf(Math.max(...counts));
    return MOVES[best];
  }

  /** The person's most likely next move, or null with nothing to go on yet. */
  predict(): Move | null {
    let best: Move | null = null;
    let bestScore = -Infinity;
    for (let expert = 0; expert < this.tables.length; expert += 1) {
      const guess = this.predictWith(expert);
      this.pending[expert] = guess;
      // Deeper experts get a small head start: specific patterns beat general favourites when they hold.
      const score = this.scores[expert] + expert * 0.01;
      if (guess && score > bestScore) {
        bestScore = score;
        best = guess;
      }
    }
    return best;
  }

  /** Records a finished round. */
  learn(round: Round): void {
    for (let expert = 0; expert < this.tables.length; expert += 1) {
      const guess = this.pending[expert];
      // Recent accuracy, fading slowly, so the computer adapts when the person changes style.
      if (guess) this.scores[expert] = this.scores[expert] * 0.9 + (guess === round.a ? 1 : -1);
      this.pending[expert] = null;
      const key = this.context(expert);
      if (key === null) continue;
      const counts = this.tables[expert].get(key) ?? [0, 0, 0];
      counts[MOVES.indexOf(round.a)] += 1;
      this.tables[expert].set(key, counts);
    }
    this.history.push(round);
  }

  get rounds(): number {
    return this.history.length;
  }
}

/**
 * The computer's move. On Hard it plays what beats its prediction, but
 * still picks at random one time in six, so it can never be read perfectly
 * back.
 */
export function computerMove(level: Level, predictor: Predictor, random: () => number = Math.random): { move: Move; guess: Move | null } {
  const randomMove = () => MOVES[Math.floor(random() * 3)];
  if (level === "easy") return { move: randomMove(), guess: null };
  const guess = predictor.predict();
  if (!guess || random() < 1 / 6) return { move: randomMove(), guess };
  return { move: counterTo(guess), guess };
}

export type MatchLength = 3 | 5 | 7 | 0;

/** Wins needed to take a best-of match (0 means play forever). */
export function winsNeeded(length: MatchLength): number {
  return length === 0 ? Infinity : Math.ceil(length / 2);
}
