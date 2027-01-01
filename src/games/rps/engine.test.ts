import { describe, expect, it } from "vitest";
import { MOVES, Predictor, computerMove, counterTo, judge, winsNeeded, type Move } from "./engine";

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

/** Plays `rounds` rounds of a person's strategy against Hard; returns the computer's win share of decided rounds. */
function computerWinShare(strategy: (round: number, last: { mine: Move; theirs: Move } | null) => Move, rounds = 300): number {
  const predictor = new Predictor();
  const random = seeded(9);
  let wins = 0;
  let losses = 0;
  let last: { mine: Move; theirs: Move } | null = null;
  for (let round = 0; round < rounds; round += 1) {
    const { move } = computerMove("hard", predictor, random);
    const person = strategy(round, last);
    const result = judge(person, move);
    if (result === "lose") wins += 1;
    if (result === "win") losses += 1;
    predictor.learn({ a: person, b: move, result });
    last = { mine: person, theirs: move };
  }
  return wins / Math.max(1, wins + losses);
}

describe("the rules", () => {
  it("rock blunts scissors, scissors cut paper, paper wraps rock", () => {
    expect(judge("rock", "scissors")).toBe("win");
    expect(judge("scissors", "paper")).toBe("win");
    expect(judge("paper", "rock")).toBe("win");
    expect(judge("scissors", "rock")).toBe("lose");
    for (const move of MOVES) expect(judge(move, move)).toBe("draw");
    for (const move of MOVES) expect(judge(counterTo(move), move)).toBe("win");
  });

  it("knows how many wins take a match", () => {
    expect(winsNeeded(3)).toBe(2);
    expect(winsNeeded(5)).toBe(3);
    expect(winsNeeded(7)).toBe(4);
    expect(winsNeeded(0)).toBe(Infinity);
  });
});

describe("the learning computer", () => {
  it("beats someone who always plays the same move", () => {
    expect(computerWinShare(() => "rock")).toBeGreaterThan(0.75);
  });

  it("beats someone who goes round in a cycle", () => {
    expect(computerWinShare((round) => MOVES[round % 3])).toBeGreaterThan(0.7);
  });

  it("beats the common habit: stay after a win, switch after a loss", () => {
    const strategy = (_round: number, last: { mine: Move; theirs: Move } | null): Move => {
      if (!last) return "rock";
      const result = judge(last.mine, last.theirs);
      if (result === "win") return last.mine;
      return counterTo(last.theirs);
    };
    expect(computerWinShare(strategy)).toBeGreaterThan(0.6);
  });

  it("adapts when the person changes style half way", () => {
    expect(computerWinShare((round) => (round < 150 ? "rock" : "paper"))).toBeGreaterThan(0.7);
  });

  it("cannot beat pure chance, and pure chance cannot beat it", () => {
    const random = seeded(42);
    const share = computerWinShare(() => MOVES[Math.floor(random() * 3)], 1500);
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
  });

  it("Easy plays each move about a third of the time", () => {
    const predictor = new Predictor();
    const random = seeded(3);
    const counts: Record<Move, number> = { rock: 0, paper: 0, scissors: 0 };
    for (let i = 0; i < 3000; i += 1) counts[computerMove("easy", predictor, random).move] += 1;
    for (const move of MOVES) expect(counts[move]).toBeGreaterThan(850);
  });
});
