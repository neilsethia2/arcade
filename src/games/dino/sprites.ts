import { sprite } from "../pixel/sprite";

/**
 * Drawings for the Dino game, in the one-grey-on-white style of the
 * offline browser game. The runner is an original character, a baby
 * triceratops, and the cacti, birds and clouds are drawn fresh too.
 *
 * "G" is the ink colour (grey by day, light by night), "W" is the
 * background colour, used for the eye.
 */

const RUN_TOP = [
  "............GGG..........",
  "...........GGGGG.........",
  "..........GGGGGGG........",
  "..........GGGGGGG....GG..",
  "..........GGWWGGGG..GG...",
  "..........GGGGWGGGGGG....",
  "....GGGGGGGGGGGWGGGGGG...",
  "..GGGGGGGGGGGGGGWGGGWGG..",
  ".GGGGGGGGGGGGGGGGGGGGGGGG",
  "GGGGGGGGGGGGGGGGGGGGGGGG.",
  "GG.GGGGGGGGGGGGGGGGG.....",
  "G..GGGGGGGGGGGGGG........",
  "...GGGGGGGGGGGGG.........",
  "....GGGGGGGGGGG..........",
];

export const DINO_RUN = [
  sprite([
    ...RUN_TOP,
    "....GGG....GGG...........",
    "....GG......GG...........",
    "....GG.......G...........",
    "....GGG......GG..........",
  ]),
  sprite([
    ...RUN_TOP,
    ".....GGG..GGG............",
    ".....GG...GG.............",
    "....GG.....GG............",
    "....GGG....GGG...........",
  ]),
];

/** Standing still, before the first jump and while in the air. */
export const DINO_STAND = sprite([
  ...RUN_TOP,
  "....GGG....GGG...........",
  "....GG.....GG............",
  "....GG.....GG............",
  "....GGG....GGG...........",
]);

/** Crashed: the eye becomes a cross. */
function withCrossedEye(rows: string[]): string[] {
  const grid = rows.map((row) => [...row]);
  for (const [r, c] of [[6, 19], [6, 21], [7, 20], [8, 19], [8, 21]]) grid[r][c] = "W";
  grid[7][19] = "G";
  grid[7][21] = "G";
  return grid.map((row) => row.join(""));
}

export const DINO_CRASH = sprite([
  ...withCrossedEye(RUN_TOP),
  "....GGG....GGG...........",
  "....GG.....GG............",
  "....GG.....GG............",
  "....GGG....GGG...........",
]);

/** Ducking: head down and stretched out, low enough to pass under a bird. */
const DUCK_TOP = [
  "..........................G...",
  "...GGGGGGGGG.......GGGG..GG...",
  ".GGGGGGGGGGGGGGGGGGGGGGGGGG...",
  "GGGGGGGGGGGGGGGGGGGGGGGGWGGGG.",
  "GG.GGGGGGGGGGGGGGGGGGGGGGGGGGG",
  "G..GGGGGGGGGGGGGGGGGGGG..GGG..",
  "...GGGGGGGGGGGGGGGG...........",
];

export const DINO_DUCK = [
  sprite([
    ...DUCK_TOP,
    "....GGG....GGG................",
    "....GG......GG................",
    "....GGG.....GGG...............",
  ]),
  sprite([
    ...DUCK_TOP,
    ".....GGG..GGG.................",
    "....GG.....GG.................",
    "....GGG....GGG................",
  ]),
];

export const CACTUS_SMALL = sprite([
  "...GG...",
  "..GGGG..",
  "..GGGG..",
  "..GGGG.G",
  "G.GGGG.G",
  "G.GGGG.G",
  "G.GGGG.G",
  "G.GGGGGG",
  "G.GGGGG.",
  "GGGGGG..",
  ".GGGGG..",
  "..GGGG..",
  "..GGGG..",
  "..GGGG..",
  "..GGGG..",
  "..GGGG..",
  "..GGGG..",
]);

export const CACTUS_LARGE = sprite([
  ".....GG.....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG..G.",
  ".G..GGGG.GGG",
  "GGG.GGGG.GGG",
  "GGG.GGGG.GGG",
  "GGG.GGGG.GGG",
  "GGG.GGGG.GGG",
  "GGG.GGGG.GGG",
  "GGG.GGGGGGGG",
  "GGG.GGGGGGG.",
  "GGGGGGGG....",
  ".GGGGGGG....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG....",
  "....GGGG....",
]);

/** A bird, flapping. It flies right to left, so it faces left. */
export const BIRD = [
  sprite([
    ".........G..........",
    ".........GG.........",
    ".........GGG........",
    ".........GGGG.......",
    "...GG....GGGGG......",
    "..GGGG...GGGGGG.....",
    "GGGGGGGGGGGGGGGGGGG.",
    "...GGGGGGGGGGGGGGG..",
    ".....GGGGGGGGGGGGGGG",
    "....................",
    "....................",
    "....................",
    "....................",
  ]),
  sprite([
    "....................",
    "....................",
    "....................",
    "....................",
    "...GG...............",
    "..GGGG..............",
    "GGGGGGGGGGGGGGGGGGG.",
    "...GGGGGGGGGGGGGGG..",
    ".....GGGGGGGGGGGGGGG",
    ".........GGGGGG.....",
    ".........GGGG.......",
    ".........GGG........",
    ".........GG.........",
  ]),
];

export const CLOUD = sprite([
  "..........CCCCC.........",
  "........CC.....CC.......",
  "...CCCCC.........CC.....",
  "..C................CCC..",
  ".C....................C.",
  "CCCCCCCCCCCCCCCCCCCCCCCC",
]);

export const MOON = sprite([
  "...MMMM.",
  ".MMMM...",
  "MMMM....",
  "MMM.....",
  "MMM.....",
  "MMM.....",
  "MMMM....",
  ".MMMM...",
  "...MMMM.",
]);

export const STAR = sprite([".S.", "SSS", ".S."]);
