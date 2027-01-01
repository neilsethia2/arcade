import { describe, expect, it } from "vitest";
import { MAX_MISSES, cleanWord, guess, newRound, pattern, pickWord, status, takeHint } from "./engine";
import { CATEGORIES, EVERYTHING, categoryOfWord } from "./words";

describe("word lists", () => {
  it("has many categories, each with plenty of clean, unique words", () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(10);
    for (const category of CATEGORIES) {
      expect(category.words.length, category.name).toBeGreaterThanOrEqual(40);
      expect(new Set(category.words).size, `${category.name} has repeats`).toBe(category.words.length);
      for (const word of category.words) expect(cleanWord(word), word).toBe(word);
    }
  });

  it("finds the category of any word in Anything mode", () => {
    for (const word of EVERYTHING.words.slice(0, 200)) expect(categoryOfWord(word)).toBeDefined();
  });
});

describe("playing", () => {
  it("shows spaces and hyphens from the start", () => {
    const round = newRound("ice cream");
    expect(pattern(round)).toEqual([null, null, null, " ", null, null, null, null, null]);
  });

  it("fills in every copy of a right letter and counts wrong ones", () => {
    let round = newRound("BANANA");
    round = guess(round, "a");
    expect(pattern(round)).toEqual([null, "A", null, "A", null, "A"]);
    expect(round.misses).toBe(0);
    round = guess(round, "Z");
    expect(round.misses).toBe(1);
  });

  it("ignores letters already tried and anything that is not a letter", () => {
    let round = guess(newRound("MANGO"), "Q");
    const same = guess(round, "q");
    expect(same).toBe(round);
    expect(guess(round, "7")).toBe(round);
    round = guess(round, "M");
    expect(round.guessed).toEqual(["Q", "M"]);
  });

  it("is won when every letter is found", () => {
    let round = newRound("TO-DO");
    for (const letter of "TOD") round = guess(round, letter);
    expect(status(round)).toBe("won");
    expect(guess(round, "X")).toBe(round);
  });

  it("is lost after six wrong guesses", () => {
    let round = newRound("KIWI");
    for (const letter of "ABCDE") round = guess(round, letter);
    expect(status(round)).toBe("playing");
    round = guess(round, "F");
    expect(round.misses).toBe(MAX_MISSES);
    expect(status(round)).toBe("lost");
    expect(pattern(round, true).join("")).toBe("KIWI");
  });

  it("gives a hint for one wrong guess, but never on the last life", () => {
    let round = newRound("PAPAYA");
    round = takeHint(round, () => 0);
    expect(round.guessed).toEqual(["A"]);
    expect(round.misses).toBe(1);
    for (const letter of "BCDE") round = guess(round, letter);
    expect(round.misses).toBe(5);
    expect(takeHint(round)).toBe(round);
  });

  it("cleans words typed by a person", () => {
    expect(cleanWord("  new   york! ")).toBe("NEW YORK");
    expect(cleanWord("rock'n'roll")).toBe("ROCKNROLL");
  });

  it("does not bring back a recent word", () => {
    const words = ["A", "B", "C"];
    for (let i = 0; i < 50; i += 1) expect(pickWord(words, ["A", "B"])).toBe("C");
  });
});
