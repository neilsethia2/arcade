/**
 * Facts about each game that the rest of the app needs without loading the
 * game itself: its name, its score tables, its looks and its controls.
 *
 * To add a game: add an entry here, a folder under src/games/, a line in
 * src/games/index.tsx and a picture in src/components/GameArt.tsx.
 */

export const GAME_IDS = ["blocks", "snake", "minesweeper", "tictactoe"] as const;
export type GameId = (typeof GAME_IDS)[number];

/** One score table. A game can have several, for example one per difficulty. */
export interface BoardDef {
  key: string;
  label: string;
  /** "high": bigger is better (points). "low": smaller is better (a time). */
  order: "high" | "low";
  unit: "points" | "seconds" | "wins";
}

export interface SkinDef {
  id: string;
  label: string;
}

export interface ControlDef {
  keys: string[];
  action: string;
}

export interface GameMeta {
  id: GameId;
  name: string;
  tagline: string;
  boards: BoardDef[];
  /** The looks a player can choose between. The first one is the default. */
  skins: SkinDef[];
  controls: ControlDef[];
}

export const GAMES: Record<GameId, GameMeta> = {
  blocks: {
    id: "blocks",
    name: "Blockfall",
    tagline: "Stack, clear, speed up.",
    boards: [
      { key: "score", label: "High score", order: "high", unit: "points" },
      { key: "lines", label: "Most lines", order: "high", unit: "points" },
    ],
    skins: [
      { id: "night", label: "Night" },
      { id: "daylight", label: "Daylight" },
    ],
    controls: [
      { keys: ["←", "→"], action: "Move" },
      { keys: ["↓"], action: "Soft drop" },
      { keys: ["Space"], action: "Hard drop" },
      { keys: ["↑", "X"], action: "Rotate right" },
      { keys: ["Z"], action: "Rotate left" },
      { keys: ["C", "Shift"], action: "Hold" },
      { keys: ["P"], action: "Pause" },
      { keys: ["R"], action: "Restart" },
    ],
  },
  snake: {
    id: "snake",
    name: "Snake",
    tagline: "Eat, grow, don't bite yourself.",
    boards: [
      { key: "classic", label: "Classic", order: "high", unit: "points" },
      { key: "fast", label: "Fast", order: "high", unit: "points" },
    ],
    skins: [
      { id: "lcd", label: "Pocket LCD" },
      { id: "neon", label: "Neon" },
    ],
    controls: [
      { keys: ["←", "↑", "↓", "→"], action: "Steer" },
      { keys: ["W", "A", "S", "D"], action: "Steer" },
      { keys: ["P"], action: "Pause" },
      { keys: ["R"], action: "Restart" },
    ],
  },
  minesweeper: {
    id: "minesweeper",
    name: "Minesweeper",
    tagline: "Clear the field without a bang.",
    boards: [
      { key: "beginner", label: "Beginner", order: "low", unit: "seconds" },
      { key: "intermediate", label: "Intermediate", order: "low", unit: "seconds" },
      { key: "expert", label: "Expert", order: "low", unit: "seconds" },
    ],
    skins: [
      { id: "slate", label: "Slate" },
      { id: "midnight", label: "Midnight" },
    ],
    controls: [
      { keys: ["Click"], action: "Reveal a square" },
      { keys: ["Right-click", "F"], action: "Place or remove a flag" },
      { keys: ["Click a number"], action: "Reveal around it once its flags are placed" },
      { keys: ["R"], action: "New game" },
    ],
  },
  tictactoe: {
    id: "tictactoe",
    name: "Tic Tac Toe",
    tagline: "Three in a row. Simple until it isn't.",
    boards: [
      { key: "easy", label: "Wins vs Easy", order: "high", unit: "wins" },
      { key: "medium", label: "Wins vs Medium", order: "high", unit: "wins" },
      { key: "hard", label: "Wins vs Hard", order: "high", unit: "wins" },
    ],
    skins: [
      { id: "notebook", label: "Notebook" },
      { id: "chalkboard", label: "Chalkboard" },
    ],
    controls: [
      { keys: ["Click"], action: "Place your mark" },
      { keys: ["1", "–", "9"], action: "Place by square number" },
      { keys: ["R"], action: "Rematch" },
    ],
  },
};

export function isGameId(value: string): value is GameId {
  return (GAME_IDS as readonly string[]).includes(value);
}

/** Turns a stored score into what a person reads, e.g. 83 seconds becomes "1:23". */
export function formatScore(board: BoardDef, value: number): string {
  if (board.unit === "seconds") {
    const total = Math.round(value);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }
  return value.toLocaleString("en-US");
}
