import { sprite, type Palette, type Sprite } from "../pixel/sprite";

/**
 * Original characters for Pac-Man, drawn at the size and in the pixel style
 * of the 1980 arcade game: a round green muncher with big eyes, chased by
 * four beetles. Pupils are drawn separately so they can look the way a
 * character is moving.
 *
 * Every sprite is 14 by 14 pixels, centred on a tile of 8.
 */

// ---------- The muncher ----------

const HERO_TOP = [
  "....BBBBBB....",
  "..BBBBBBBBBB..",
  ".BBBBBBBBBBBB.",
  ".BWWWBBBBWWWB.",
  "BBWWWWBBWWWWBB",
  "BBWWWWBBWWWWBB",
  "BBBWWBBBBWWBBB",
  "BBBBBBBBBBBBBB",
];

export const HERO_FRAMES = [
  // Mouth closed.
  sprite([
    ...HERO_TOP,
    "BBBBBBBBBBBBBB",
    "BBBMMMMMMMMBBB",
    "DBBBBBBBBBBBBD",
    ".DBBBBBBBBBBD.",
    "..DDBBBBBBDD..",
    "....DDDDDD....",
  ]),
  // Half open.
  sprite([
    ...HERO_TOP,
    "BBBBMMMMMMBBBB",
    "BBBMMMMMMMMBBB",
    "DBBBMMMMMMBBBD",
    ".DBBBBBBBBBBD.",
    "..DDBBBBBBDD..",
    "....DDDDDD....",
  ]),
  // Wide open.
  sprite([
    ...HERO_TOP,
    "BBBBMMMMMMBBBB",
    "BBBMMMTTMMMBBB",
    "DBBMMTTTTMMBBD",
    ".DBBMMMMMMBBD.",
    "..DDBBBBBBDD..",
    "....DDDDDD....",
  ]),
];

/** The muncher shrinking away after being caught. */
export const HERO_CAUGHT = [
  sprite([
    "..............",
    "..............",
    "....BBBBBB....",
    "..BBBBBBBBBB..",
    ".BBWWBBBBWWBB.",
    ".BWWWWBBWWWWB.",
    "BBBWWBBBBWWBBB",
    "BBBBBBBBBBBBBB",
    "BBBBMMMMMMBBBB",
    "DBBBBBBBBBBBBD",
    ".DDBBBBBBBBDD.",
    "...DDDDDDDD...",
    "..............",
    "..............",
  ]),
  sprite([
    "..............",
    "..............",
    "..............",
    "..............",
    "....BBBBBB....",
    "..BBWBBBBWBB..",
    ".BBBBBBBBBBBB.",
    ".BBBBMMMMBBBB.",
    "..DBBBBBBBBD..",
    "....DDDDDD....",
    "..............",
    "..............",
    "..............",
    "..............",
  ]),
  sprite([
    "..............",
    "..............",
    "..............",
    "..............",
    "..............",
    "......BB......",
    ".....BBBB.....",
    ".....BBBB.....",
    "......BB......",
    "..............",
    "..............",
    "..............",
    "..............",
    "..............",
  ]),
];

export const HERO_PALETTE: Palette = {
  B: "#86e04f",
  D: "#3f9a2e",
  W: "#ffffff",
  M: "#4a0f1f",
  T: "#ff7a8f",
};

/** Where the pupils sit inside each eye (top-left of a 2 by 2 square) for each direction. */
export const HERO_EYES = [
  { x: 2, y: 3 },
  { x: 8, y: 3 },
];

// ---------- The beetles ----------

const BEETLE_TOP = [
  "..A........A..",
  "...A......A...",
  "....BBBBBB....",
  "..BBBBBBBBBB..",
  ".BBWWWBBWWWBB.",
  ".BWWWWBBWWWWB.",
  "BBWWWWBBWWWWBB",
  "BBBWWBBBBWWBBB",
  "BBBBBBSSBBBBBB",
  "BBBBBBSSBBBBBB",
  ".BBBBBSSBBBBB.",
  "..BBBBSSBBBB..",
];

export const BEETLE_FRAMES = [
  sprite([...BEETLE_TOP, ".L..L....L..L.", "L...L....L...L"]),
  sprite([...BEETLE_TOP, "..L.L....L.L..", ".L...L..L...L."]),
];

/** Where the pupils sit in the beetle's eyes when looking straight ahead. */
export const BEETLE_EYES = [
  { x: 3, y: 5 },
  { x: 9, y: 5 },
];

export const CHASER_COLORS = [
  { body: "#ff3b30", shell: "#b3201a" },
  { body: "#ff9bd2", shell: "#c8609c" },
  { body: "#3fe0f0", shell: "#1d98a6" },
  { body: "#ffa645", shell: "#c06a12" },
];

export function beetlePalette(index: number): Palette {
  const colors = CHASER_COLORS[index];
  return { A: colors.body, B: colors.body, S: colors.shell, W: "#ffffff", L: colors.shell };
}

/** Frightened: every beetle turns deep blue, and flashes white just before recovering. */
export const FRIGHTENED_PALETTE: Palette = { A: "#2b3be0", B: "#2b3be0", S: "#1a2494", W: "#2b3be0", L: "#1a2494" };
export const FLASHING_PALETTE: Palette = { A: "#e8e8ff", B: "#e8e8ff", S: "#b9b9e0", W: "#e8e8ff", L: "#b9b9e0" };
/** What frightened beetles show for a face: two small eyes and a flat mouth. */
export const FRIGHTENED_FACE = sprite([
  "..............",
  "..............",
  "..............",
  "..............",
  "..............",
  "...FF....FF...",
  "...FF....FF...",
  "..............",
  "..............",
  "....FFFFFF....",
  "..............",
  "..............",
  "..............",
  "..............",
]);

/** Eaten: only the eyes are left, hurrying back to the house. */
export const EYES_ONLY_PALETTE: Palette = { W: "#ffffff" };

export const PUPIL_COLOR = "#1c2166";

// ---------- Bonus fruit ----------

export interface Fruit {
  name: string;
  points: number;
  palette: Palette;
  sprite: Sprite;
}

export const FRUITS: Fruit[] = [
  {
    name: "Watermelon",
    points: 100,
    palette: { G: "#2f9e3a", L: "#b8f08a", R: "#ff4056", K: "#2a1418" },
    sprite: sprite([
      "............",
      "............",
      "G..........G",
      "GL........LG",
      "GLRRRRRRRRLG",
      ".GLRRKRRKRLG",
      ".GLRRRRRRLG.",
      "..GLRKRRLG..",
      "...GLRRLG...",
      "....GLLG....",
      ".....GG.....",
      "............",
    ]),
  },
  {
    name: "Pear",
    points: 300,
    palette: { S: "#7a4a1f", L: "#3fae45", Y: "#d8e040", D: "#a8ae22" },
    sprite: sprite([
      ".....S......",
      ".....SLL....",
      "....YYLL....",
      "....YYYY....",
      "...YYYYYY...",
      "...YYYYYY...",
      "..YYYYYYYY..",
      ".YYYYYYYYYD.",
      ".YYYYYYYYYD.",
      ".YYYYYYYYDD.",
      "..DYYYYYDD..",
      "...DDDDDD...",
    ]),
  },
  {
    name: "Grapes",
    points: 500,
    palette: { S: "#6b4a1f", L: "#3fae45", P: "#9b4dd6", H: "#d4a8f5" },
    sprite: sprite([
      ".....SLL....",
      ".....S.LL...",
      "...PPPPPP...",
      "..PHPPHPPP..",
      "..PPPPPPPP..",
      "...PHPPHP...",
      "...PPPPPP...",
      "....PHPP....",
      "....PPPP....",
      ".....PP.....",
      "............",
      "............",
    ]),
  },
  {
    name: "Lemon",
    points: 700,
    palette: { Y: "#ffe23d", D: "#d9b400", L: "#3fae45" },
    sprite: sprite([
      "............",
      "........LL..",
      "....YYYYL...",
      "..YYYYYYYY..",
      ".YYYYYYYYYY.",
      "YYYYYYYYYYYD",
      "YYYYYYYYYYYD",
      ".YYYYYYYYYD.",
      "..DYYYYYYD..",
      "....DDDD....",
      "............",
      "............",
    ]),
  },
  {
    name: "Carrot",
    points: 1000,
    palette: { O: "#ff8a1f", D: "#c85e00", L: "#3fae45" },
    sprite: sprite([
      "........L.L.",
      ".......LLL..",
      "......OOL...",
      ".....OOOO...",
      "....OODOO...",
      "...OOOOO....",
      "...OODOO....",
      "..OOOOO.....",
      "..ODOO......",
      ".OOO........",
      ".OO.........",
      "O...........",
    ]),
  },
];
