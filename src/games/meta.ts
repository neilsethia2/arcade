/**
 * Facts about each game that the rest of the app needs without loading the
 * game itself: its name, its score tables, its looks and its controls.
 *
 * To add a game: add an entry here, a folder under src/games/, a line in
 * src/games/index.tsx and a picture in src/components/GameArt.tsx.
 */

export const GAME_IDS = [
  "blocks",
  "snake",
  "pacman",
  "dino",
  "minesweeper",
  "sudoku",
  "tictactoe",
  "dots",
  "blackjack",
  "rps",
  "hangman",
  "connect4",
  "battleship",
  "blockblast",
  "pong",
  "survival",
  "pinball",
  "stack",
  "bricks",
  "poker",
  "fruit",
  "hopper",
  "golf",
  "defenders",
  "ember",
  "swarm",
  "noodle",
  "brawler",
  "cab",
] as const;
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

/** Which shelf a game sits on, on the home screen. */
export type Shelf = "arcade" | "puzzles" | "tables";

export const SHELVES: Array<{ id: Shelf; title: string }> = [
  { id: "arcade", title: "Arcade classics" },
  { id: "puzzles", title: "Puzzles" },
  { id: "tables", title: "Board and card games" },
];

export interface GameMeta {
  id: GameId;
  name: string;
  tagline: string;
  shelf: Shelf;
  boards: BoardDef[];
  /** The looks a player can choose between. The first one is the default. */
  skins: SkinDef[];
  controls: ControlDef[];
}

export const GAMES: Record<GameId, GameMeta> = {
  blocks: {
    id: "blocks",
    name: "Tetris",
    tagline: "Stack, clear, speed up.",
    shelf: "arcade",
    boards: [
      { key: "score", label: "High score", order: "high", unit: "points" },
      { key: "lines", label: "Most lines", order: "high", unit: "points" },
    ],
    skins: [
      { id: "classic", label: "Classic" },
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
    shelf: "arcade",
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
    shelf: "puzzles",
    boards: [
      { key: "beginner", label: "Beginner", order: "low", unit: "seconds" },
      { key: "intermediate", label: "Intermediate", order: "low", unit: "seconds" },
      { key: "expert", label: "Expert", order: "low", unit: "seconds" },
    ],
    skins: [
      { id: "classic", label: "Classic" },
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
    shelf: "tables",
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
  pacman: {
    id: "pacman",
    name: "Pac-Man",
    tagline: "Clear the maze. Mind the beetles.",
    shelf: "arcade",
    boards: [{ key: "score", label: "High score", order: "high", unit: "points" }],
    skins: [
      { id: "arcade", label: "Arcade" },
      { id: "neon", label: "Neon Night" },
    ],
    controls: [
      { keys: ["←", "↑", "↓", "→"], action: "Steer" },
      { keys: ["W", "A", "S", "D"], action: "Steer" },
      { keys: ["P"], action: "Pause" },
      { keys: ["R"], action: "New game" },
    ],
  },
  dino: {
    id: "dino",
    name: "Chrome Dino",
    tagline: "Run, jump, don't look back.",
    shelf: "arcade",
    boards: [{ key: "score", label: "High score", order: "high", unit: "points" }],
    skins: [
      { id: "classic", label: "Classic" },
      { id: "dusk", label: "Desert Dusk" },
    ],
    controls: [
      { keys: ["Space", "↑"], action: "Jump (hold for higher)" },
      { keys: ["↓"], action: "Duck, or drop faster" },
      { keys: ["P"], action: "Pause" },
    ],
  },
  sudoku: {
    id: "sudoku",
    name: "Sudoku",
    tagline: "Nine rows, nine columns, nine boxes.",
    shelf: "puzzles",
    boards: [
      { key: "easy", label: "Easy", order: "low", unit: "seconds" },
      { key: "medium", label: "Medium", order: "low", unit: "seconds" },
      { key: "hard", label: "Hard", order: "low", unit: "seconds" },
      { key: "expert", label: "Expert", order: "low", unit: "seconds" },
    ],
    skins: [
      { id: "newspaper", label: "Newspaper" },
      { id: "modern", label: "Modern" },
    ],
    controls: [
      { keys: ["Click", "←", "↑", "↓", "→"], action: "Choose a square" },
      { keys: ["1", "–", "9"], action: "Write a number" },
      { keys: ["N"], action: "Pencil notes on or off" },
      { keys: ["⌫"], action: "Rub out" },
      { keys: ["U"], action: "Undo" },
      { keys: ["H"], action: "Hint" },
    ],
  },
  dots: {
    id: "dots",
    name: "Dots and Boxes",
    tagline: "Close a box, go again.",
    shelf: "tables",
    boards: [
      { key: "easy", label: "Wins vs Easy", order: "high", unit: "wins" },
      { key: "medium", label: "Wins vs Medium", order: "high", unit: "wins" },
      { key: "hard", label: "Wins vs Hard", order: "high", unit: "wins" },
    ],
    skins: [
      { id: "graph", label: "Graph Paper" },
      { id: "whiteboard", label: "Whiteboard" },
    ],
    controls: [
      { keys: ["Click"], action: "Draw a line between two dots" },
      { keys: ["R"], action: "New game" },
    ],
  },
  blackjack: {
    id: "blackjack",
    name: "Blackjack",
    tagline: "Get closer to 21 than the dealer.",
    shelf: "tables",
    boards: [
      { key: "chips", label: "Most chips", order: "high", unit: "points" },
      { key: "bigwin", label: "Biggest win", order: "high", unit: "points" },
    ],
    skins: [
      { id: "vegas", label: "Vegas Green" },
      { id: "montecarlo", label: "Monte Carlo" },
    ],
    controls: [
      { keys: ["Click a chip"], action: "Add to your bet" },
      { keys: ["Space"], action: "Deal" },
      { keys: ["H"], action: "Hit" },
      { keys: ["S"], action: "Stand" },
      { keys: ["D"], action: "Double" },
      { keys: ["P"], action: "Split" },
    ],
  },
  rps: {
    id: "rps",
    name: "Rock Paper Scissors",
    tagline: "Rock, paper, scissors, shoot!",
    shelf: "tables",
    boards: [
      { key: "easy", label: "Wins vs Easy", order: "high", unit: "wins" },
      { key: "hard", label: "Wins vs Hard", order: "high", unit: "wins" },
      { key: "streak", label: "Longest streak vs Hard", order: "high", unit: "points" },
    ],
    skins: [
      { id: "arena", label: "Arena" },
      { id: "comic", label: "Comic" },
    ],
    controls: [
      { keys: ["1", "R"], action: "Rock" },
      { keys: ["2", "P"], action: "Paper" },
      { keys: ["3", "S"], action: "Scissors" },
      { keys: ["A", "S", "D"], action: "Player 1 in a two-player game" },
      { keys: ["J", "K", "L"], action: "Player 2 in a two-player game" },
    ],
  },
  hangman: {
    id: "hangman",
    name: "Hangman",
    tagline: "Guess the word before the drawing is done.",
    shelf: "puzzles",
    boards: [
      { key: "solved", label: "Words solved", order: "high", unit: "wins" },
      { key: "streak", label: "Longest streak", order: "high", unit: "points" },
    ],
    skins: [
      { id: "pencil", label: "Pencil" },
      { id: "chalk", label: "Chalkboard" },
    ],
    controls: [
      { keys: ["A", "–", "Z"], action: "Guess a letter" },
      { keys: ["?"], action: "Hint (costs a guess)" },
      { keys: ["Enter"], action: "Next word" },
    ],
  },
  connect4: {
    id: "connect4",
    name: "Connect 4",
    tagline: "Four in a row, any direction.",
    shelf: "tables",
    boards: [
      { key: "easy", label: "Wins vs Easy", order: "high", unit: "wins" },
      { key: "medium", label: "Wins vs Medium", order: "high", unit: "wins" },
      { key: "hard", label: "Wins vs Hard", order: "high", unit: "wins" },
    ],
    skins: [
      { id: "classic", label: "Classic" },
      { id: "wooden", label: "Wooden" },
    ],
    controls: [
      { keys: ["Click"], action: "Drop a disc in a column" },
      { keys: ["1", "–", "7"], action: "Drop in that column" },
      { keys: ["R"], action: "New game" },
    ],
  },
  battleship: {
    id: "battleship",
    name: "Battleship",
    tagline: "Hide your fleet, sink theirs.",
    shelf: "tables",
    boards: [
      { key: "easy", label: "Wins vs Easy", order: "high", unit: "wins" },
      { key: "medium", label: "Wins vs Medium", order: "high", unit: "wins" },
      { key: "hard", label: "Wins vs Hard", order: "high", unit: "wins" },
      { key: "fewest", label: "Fewest shots to win", order: "low", unit: "points" },
    ],
    skins: [
      { id: "radar", label: "Radar" },
      { id: "paper", label: "Paper" },
    ],
    controls: [
      { keys: ["Click"], action: "Place a ship, then fire" },
      { keys: ["R"], action: "Turn the ship while placing" },
    ],
  },
  blockblast: {
    id: "blockblast",
    name: "Block Blast",
    tagline: "Fit the pieces, clear the lines, keep going.",
    shelf: "puzzles",
    boards: [{ key: "score", label: "High score", order: "high", unit: "points" }],
    skins: [
      { id: "jewel", label: "Jewel" },
      { id: "light", label: "Light" },
    ],
    controls: [
      { keys: ["Drag"], action: "Put a piece on the board" },
      { keys: ["R"], action: "New game" },
    ],
  },
  pong: {
    id: "pong",
    name: "Pong",
    tagline: "The first arcade hit. First to 11.",
    shelf: "arcade",
    boards: [
      { key: "easy", label: "Wins vs Easy", order: "high", unit: "wins" },
      { key: "medium", label: "Wins vs Medium", order: "high", unit: "wins" },
      { key: "hard", label: "Wins vs Hard", order: "high", unit: "wins" },
    ],
    skins: [
      { id: "classic", label: "Classic" },
      { id: "neon", label: "Neon" },
    ],
    controls: [
      { keys: ["W", "S"], action: "Move (left paddle)" },
      { keys: ["↑", "↓"], action: "Move (right paddle, or yours against the computer)" },
      { keys: ["Mouse"], action: "Move against the computer" },
      { keys: ["Space"], action: "Serve, pause" },
    ],
  },
  survival: {
    id: "survival",
    name: "Survival Race",
    tagline: "The floor falls away. Be the last car standing.",
    shelf: "arcade",
    boards: [
      { key: "crowns", label: "Crowns won", order: "high", unit: "wins" },
      { key: "knockouts", label: "Most knockouts in a round", order: "high", unit: "points" },
    ],
    skins: [
      { id: "sunny", label: "Sunny" },
      { id: "night", label: "Neon Night" },
    ],
    controls: [
      { keys: ["←", "→"], action: "Steer (A and D work too)" },
      { keys: ["Space"], action: "Jump" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  pinball: {
    id: "pinball",
    name: "Pinball",
    tagline: "Three 3D tables: Galaxy, Monster Catch and Shark Bay.",
    shelf: "arcade",
    boards: [
      { key: "score", label: "Pinball Galaxy", order: "high", unit: "points" },
      { key: "monster", label: "Monster Catch", order: "high", unit: "points" },
      { key: "shark", label: "Shark Bay", order: "high", unit: "points" },
    ],
    skins: [
      { id: "galaxy", label: "Night" },
      { id: "nova", label: "Sunset" },
    ],
    controls: [
      { keys: ["←", "Z"], action: "Left flipper (and the top flipper on Shark Bay)" },
      { keys: ["→", "/"], action: "Right flipper (and the top flipper on Monster Catch)" },
      { keys: ["←", "→"], action: "Pick a table on the start screen" },
      { keys: ["Space"], action: "Hold to pull the plunger, let go to launch" },
      { keys: ["↑"], action: "Bump the table (too much tilts it)" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  stack: {
    id: "stack",
    name: "Stack Tower",
    tagline: "Drop each block right on top. Overhangs get sliced off.",
    shelf: "arcade",
    boards: [{ key: "height", label: "Highest tower", order: "high", unit: "points" }],
    skins: [
      { id: "pastel", label: "Pastel" },
      { id: "night", label: "Night" },
    ],
    controls: [
      { keys: ["Space", "Click"], action: "Drop the block" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  bricks: {
    id: "bricks",
    name: "Brick Breaker",
    tagline: "Ten levels of bricks, power-ups and bombs.",
    shelf: "arcade",
    boards: [{ key: "score", label: "High score", order: "high", unit: "points" }],
    skins: [
      { id: "arcade", label: "Arcade" },
      { id: "neon", label: "Neon" },
    ],
    controls: [
      { keys: ["Mouse", "←", "→"], action: "Move the paddle" },
      { keys: ["Space"], action: "Start, pause" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  poker: {
    id: "poker",
    name: "Texas Hold'em",
    tagline: "No-limit poker against bots, alone or with a friend on the same Mac.",
    shelf: "tables",
    boards: [
      { key: "wins", label: "Tables won", order: "high", unit: "wins" },
      { key: "fastest", label: "Fewest hands to win a table", order: "low", unit: "points" },
    ],
    skins: [
      { id: "green", label: "Green felt" },
      { id: "blue", label: "Blue felt" },
    ],
    controls: [
      { keys: ["F"], action: "Fold" },
      { keys: ["C", "Space"], action: "Check or call" },
      { keys: ["R"], action: "Bet or raise (set the amount with the slider)" },
      { keys: ["A"], action: "All in" },
      { keys: ["Enter"], action: "Two people: show your cards when the Mac is passed to you" },
    ],
  },
  fruit: {
    id: "fruit",
    name: "Fruit Slicer",
    tagline: "Swipe through the fruit. Don't touch the bombs.",
    shelf: "arcade",
    boards: [
      { key: "classic", label: "Classic", order: "high", unit: "points" },
      { key: "timed", label: "Timed", order: "high", unit: "points" },
    ],
    skins: [
      { id: "wood", label: "Wood" },
      { id: "night", label: "Night" },
    ],
    controls: [
      { keys: ["Mouse"], action: "Move fast across the fruit to slice it" },
      { keys: ["Space"], action: "Start, pause" },
    ],
  },
  hopper: {
    id: "hopper",
    name: "Road Hopper",
    tagline: "Hop across endless roads, rivers and railway lines.",
    shelf: "arcade",
    boards: [{ key: "score", label: "Furthest hop", order: "high", unit: "points" }],
    skins: [
      { id: "day", label: "Day" },
      { id: "night", label: "Night" },
    ],
    controls: [
      { keys: ["↑", "W", "Space"], action: "Hop forward" },
      { keys: ["←", "→", "↓"], action: "Hop sideways or back" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  golf: {
    id: "golf",
    name: "Mini Golf",
    tagline: "Two nine-hole courses, and a builder for your own holes.",
    shelf: "arcade",
    boards: [
      { key: "round", label: "Classic course (strokes)", order: "low", unit: "points" },
      { key: "adventure", label: "Adventure course (strokes)", order: "low", unit: "points" },
    ],
    skins: [
      { id: "summer", label: "Summer" },
      { id: "night", label: "Floodlit" },
    ],
    controls: [
      { keys: ["Drag"], action: "Pull back from the ball and let go to putt" },
      { keys: ["←", "→"], action: "Aim" },
      { keys: ["↑", "↓"], action: "Strength" },
      { keys: ["Space"], action: "Putt, next hole" },
      { keys: ["C"], action: "Scorecard" },
      { keys: ["Esc"], action: "Back to the courses" },
      { keys: ["1–9", "T", "C", "B", "M"], action: "Course Builder: pick a tool" },
    ],
  },
  defenders: {
    id: "defenders",
    name: "Sky Defenders",
    tagline: "Rows of marching aliens, four shields and one cannon.",
    shelf: "arcade",
    boards: [{ key: "score", label: "High score", order: "high", unit: "points" }],
    skins: [
      { id: "arcade", label: "Arcade" },
      { id: "neon", label: "Neon" },
    ],
    controls: [
      { keys: ["←", "→", "A", "D"], action: "Move the cannon" },
      { keys: ["Space", "↑"], action: "Fire (one shot at a time), start" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  ember: {
    id: "ember",
    name: "Fireball and Water Girl",
    tagline: "Two players, fire and water, one temple to escape.",
    shelf: "arcade",
    boards: [
      { key: "stars", label: "Stars earned", order: "high", unit: "points" },
    ],
    skins: [
      { id: "temple", label: "Temple" },
      { id: "crystal", label: "Crystal" },
    ],
    controls: [
      { keys: ["←", "→", "↑"], action: "Fireball: move and jump" },
      { keys: ["A", "D", "W"], action: "Water Girl: move and jump" },
      { keys: ["R"], action: "Restart the level" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  swarm: {
    id: "swarm",
    name: "Galaga",
    tagline: "Diving alien formations, tractor beams and a dual fighter.",
    shelf: "arcade",
    boards: [
      { key: "score", label: "High score", order: "high", unit: "points" },
    ],
    skins: [
      { id: "arcade", label: "Arcade" },
      { id: "deep", label: "Deep space" },
    ],
    controls: [
      { keys: ["←", "→", "A", "D"], action: "Move the fighter" },
      { keys: ["Space", "↑"], action: "Fire (two shots at a time), start" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  noodle: {
    id: "noodle",
    name: "Noodle Arena",
    tagline: "Grow the longest noodle; trap the others.",
    shelf: "arcade",
    boards: [
      { key: "length", label: "Longest noodle", order: "high", unit: "points" },
    ],
    skins: [
      { id: "neon", label: "Neon" },
      { id: "garden", label: "Garden" },
    ],
    controls: [
      { keys: ["Mouse"], action: "Steer towards the pointer" },
      { keys: ["←", "→"], action: "Turn" },
      { keys: ["Click", "Space", "↑"], action: "Boost (costs length)" },
      { keys: ["Esc", "P"], action: "Pause" },
    ],
  },
  brawler: {
    id: "brawler",
    name: "Street Brawler",
    tagline: "Six original fighters, special moves, best of three rounds.",
    shelf: "arcade",
    boards: [
      { key: "ladder", label: "Arcade opponents beaten", order: "high", unit: "points" },
      { key: "titles", label: "Arcade titles", order: "high", unit: "points" },
    ],
    skins: [
      { id: "dusk", label: "Dusk" },
      { id: "night", label: "Night" },
    ],
    controls: [
      { keys: ["W", "A", "S", "D"], action: "Move, jump and crouch (hold back to block). Arrows also work in Arcade" },
      { keys: ["J", "K", "L"], action: "Arcade: punch, kick, special (F G H also work)" },
      { keys: ["C", "V", "B"], action: "Versus, player 1: punch, kick, special" },
      { keys: ["←", "→", "↑", "↓"], action: "Versus, player 2: move" },
      { keys: [",", ".", "/"], action: "Versus, player 2: punch, kick, special" },
      { keys: ["→ + punch"], action: "Hold towards the other fighter for a heavy punch or kick" },
      { keys: ["↑/↓ + special"], action: "Each fighter's second special move" },
      { keys: ["Esc"], action: "Pause" },
    ],
  },
  cab: {
    id: "cab",
    name: "Rush Hour Cab",
    tagline: "Pick up, race across town, earn tips for stunts.",
    shelf: "arcade",
    boards: [
      { key: "money", label: "Best day's takings", order: "high", unit: "points" },
      { key: "fares", label: "Most passengers in a day", order: "high", unit: "points" },
    ],
    skins: [
      { id: "bright", label: "Bright colours" },
      { id: "film", label: "Film look" },
    ],
    controls: [
      { keys: ["↑", "W"], action: "Accelerate" },
      { keys: ["↓", "S"], action: "Brake, then reverse" },
      { keys: ["←", "→", "A", "D"], action: "Steer" },
      { keys: ["Space"], action: "Handbrake (drift)" },
      { keys: ["R"], action: "Back on the road if you're stuck" },
      { keys: ["Esc"], action: "Pause" },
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
