/**
 * An original blocky pixel typeface for scores and arcade messages
 * (READY!, GAME OVER, HIGH SCORE). Each letter is 5 pixels wide and 7 tall,
 * with one empty pixel between letters, the way 1980s cabinets printed text.
 */

const GLYPHS: Record<string, string> = {
  A: ".###. #...# #...# ##### #...# #...# #...#",
  B: "####. #...# #...# ####. #...# #...# ####.",
  C: ".###. #...# #.... #.... #.... #...# .###.",
  D: "###.. #..#. #...# #...# #...# #..#. ###..",
  E: "##### #.... #.... ####. #.... #.... #####",
  F: "##### #.... #.... ####. #.... #.... #....",
  G: ".###. #...# #.... #.### #...# #...# .####",
  H: "#...# #...# #...# ##### #...# #...# #...#",
  I: ".###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.",
  J: "..### ...#. ...#. ...#. #..#. #..#. .##..",
  K: "#...# #..#. #.#.. ##... #.#.. #..#. #...#",
  L: "#.... #.... #.... #.... #.... #.... #####",
  M: "#...# ##.## #.#.# #.#.# #...# #...# #...#",
  N: "#...# ##..# #.#.# #..## #...# #...# #...#",
  O: ".###. #...# #...# #...# #...# #...# .###.",
  P: "####. #...# #...# ####. #.... #.... #....",
  Q: ".###. #...# #...# #...# #.#.# #..#. .##.#",
  R: "####. #...# #...# ####. #.#.. #..#. #...#",
  S: ".###. #...# #.... .###. ....# #...# .###.",
  T: "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
  U: "#...# #...# #...# #...# #...# #...# .###.",
  V: "#...# #...# #...# #...# #...# .#.#. ..#..",
  W: "#...# #...# #...# #.#.# #.#.# ##.## #...#",
  X: "#...# #...# .#.#. ..#.. .#.#. #...# #...#",
  Y: "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..",
  Z: "##### ....# ...#. ..#.. .#... #.... #####",
  "0": ".###. #..## #.#.# #.#.# #.#.# ##..# .###.",
  "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.",
  "2": ".###. #...# ....# ..##. .#... #.... #####",
  "3": "####. ....# ....# .###. ....# ....# ####.",
  "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.",
  "5": "##### #.... ####. ....# ....# #...# .###.",
  "6": ".###. #.... #.... ####. #...# #...# .###.",
  "7": "##### ....# ...#. ..#.. .#... .#... .#...",
  "8": ".###. #...# #...# .###. #...# #...# .###.",
  "9": ".###. #...# #...# .#### ....# ....# .###.",
  "!": "..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..",
  "?": ".###. #...# ....# ..##. ..#.. ..... ..#..",
  ".": "..... ..... ..... ..... ..... ..... ..#..",
  ",": "..... ..... ..... ..... ..... ..#.. .#...",
  ":": "..... ..#.. ..... ..... ..... ..#.. .....",
  "-": "..... ..... ..... .###. ..... ..... .....",
  "/": "....# ...#. ...#. ..#.. .#... .#... #....",
  "'": "..#.. ..#.. .#... ..... ..... ..... .....",
  "x": "..... ..... #...# .#.#. ..#.. .#.#. #...#",
  " ": "..... ..... ..... ..... ..... ..... .....",
};

const GLYPH_WIDTH = 5;
const GLYPH_HEIGHT = 7;
const ADVANCE = GLYPH_WIDTH + 1;

/** Pixel rows for each character, parsed once. */
const PARSED: Record<string, boolean[][]> = Object.fromEntries(
  Object.entries(GLYPHS).map(([char, text]) => [
    char,
    text.split(" ").map((row) => [...row].map((pixel) => pixel === "#")),
  ]),
);

/** How many pixels wide a line of text is at scale 1. */
export function textWidth(text: string): number {
  return text.length === 0 ? 0 : text.length * ADVANCE - 1;
}

export const TEXT_HEIGHT = GLYPH_HEIGHT;

/**
 * Writes text with its top-left corner at (x, y). Lowercase letters are
 * shown as capitals; characters the font lacks are left as a gap.
 * `align` decides whether x is the left edge, the middle or the right edge.
 */
export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
  align: "left" | "center" | "right" = "left",
): void {
  const width = textWidth(text) * scale;
  let left = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
  left = Math.round(left);
  ctx.fillStyle = color;
  for (const raw of text) {
    const glyph = PARSED[raw] ?? PARSED[raw.toUpperCase()];
    if (glyph) {
      for (let row = 0; row < GLYPH_HEIGHT; row += 1) {
        for (let col = 0; col < GLYPH_WIDTH; col += 1) {
          if (glyph[row][col]) ctx.fillRect(left + col * scale, y + row * scale, scale, scale);
        }
      }
    }
    left += ADVANCE * scale;
  }
}

/** Exported for the tests: every glyph must be exactly 5 by 7. */
export const GLYPH_TABLE = GLYPHS;
