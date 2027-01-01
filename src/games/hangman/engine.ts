/**
 * The rules of Hangman. One word is hidden; guess it a letter at a time.
 * Every wrong letter adds a part to the drawing: head, body, two arms and
 * two legs. Six wrong guesses and the game is lost.
 */

export const MAX_MISSES = 6;
export const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

export interface HangmanState {
  word: string;
  guessed: string[];
  misses: number;
}

export type Status = "playing" | "won" | "lost";

/** Tidies a word typed by a person: capitals, single spaces, letters, spaces and hyphens only. */
export function cleanWord(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^A-Z \-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isLetter(char: string): boolean {
  return /^[A-Z]$/.test(char);
}

export function newRound(word: string): HangmanState {
  return { word: cleanWord(word), guessed: [], misses: 0 };
}

export function status(state: HangmanState): Status {
  if (state.misses >= MAX_MISSES) return "lost";
  const solved = [...state.word].every((char) => !isLetter(char) || state.guessed.includes(char));
  return solved ? "won" : "playing";
}

/** Guesses a letter. Letters already tried, and guesses after the end, change nothing. */
export function guess(state: HangmanState, letter: string): HangmanState {
  const upper = letter.toUpperCase();
  if (!isLetter(upper) || state.guessed.includes(upper) || status(state) !== "playing") return state;
  const hit = state.word.includes(upper);
  return { ...state, guessed: [...state.guessed, upper], misses: state.misses + (hit ? 0 : 1) };
}

/** What to show: letters found so far, a gap for the rest, spaces and hyphens as they are. */
export function pattern(state: HangmanState, revealAll = false): Array<string | null> {
  return [...state.word].map((char) => {
    if (!isLetter(char)) return char;
    return revealAll || state.guessed.includes(char) ? char : null;
  });
}

/**
 * A hint: shows one letter still hidden, the one appearing most often, at
 * the cost of one wrong guess. Not allowed on the last life.
 */
export function takeHint(state: HangmanState, random: () => number = Math.random): HangmanState {
  if (status(state) !== "playing" || state.misses >= MAX_MISSES - 1) return state;
  const hidden = [...new Set([...state.word].filter((char) => isLetter(char) && !state.guessed.includes(char)))];
  if (hidden.length === 0) return state;
  const counts = hidden.map((char) => [...state.word].filter((c) => c === char).length);
  const most = Math.max(...counts);
  const options = hidden.filter((_, i) => counts[i] === most);
  const letter = options[Math.floor(random() * options.length)];
  return { ...state, guessed: [...state.guessed, letter], misses: state.misses + 1 };
}

/** Picks a word at random, avoiding the last few shown so the same word does not come straight back. */
export function pickWord(words: string[], recent: string[], random: () => number = Math.random): string {
  const fresh = words.filter((word) => !recent.includes(word));
  const pool = fresh.length > 0 ? fresh : words;
  return pool[Math.floor(random() * pool.length)];
}
