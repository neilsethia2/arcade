/**
 * The pixel kit shared by the arcade games (Dino, Pac-Man and the ones that
 * come later).
 *
 * A sprite is written as a few lines of text, one character per pixel, so
 * every picture lives in the code and nothing needs an image file. "." is
 * an empty pixel; every other character is looked up in a palette, so the
 * same drawing can be shown in different colours (a chaser turning blue,
 * the Dino screen flipping to night).
 */

export interface Sprite {
  width: number;
  height: number;
  rows: readonly string[];
}

export type Palette = Readonly<Record<string, string>>;

/** Turns lines of text into a sprite. Every line must be the same length. */
export function sprite(rows: readonly string[]): Sprite {
  const width = rows[0]?.length ?? 0;
  for (const row of rows) {
    if (row.length !== width) throw new Error(`Sprite rows differ in length: "${row}"`);
  }
  return { width, height: rows.length, rows };
}

/** The same sprite facing the other way. */
export function mirror(source: Sprite): Sprite {
  return { ...source, rows: source.rows.map((row) => [...row].reverse().join("")) };
}

/**
 * Draws a sprite with its top-left corner at (x, y), each pixel `scale`
 * units across. Runs of the same colour along a row are drawn as one
 * rectangle, which keeps drawing fast even for big scenes.
 */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  source: Sprite,
  palette: Palette,
  x: number,
  y: number,
  scale = 1,
): void {
  for (let row = 0; row < source.height; row += 1) {
    const line = source.rows[row];
    let col = 0;
    while (col < source.width) {
      const key = line[col];
      let end = col + 1;
      while (end < source.width && line[end] === key) end += 1;
      const color = key === "." ? undefined : palette[key];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x + col * scale, y + row * scale, (end - col) * scale, scale);
      }
      col = end;
    }
  }
}

/**
 * The largest whole-number scale at which a screen of `width` by `height`
 * pixels fits inside the available space. Whole numbers keep every pixel
 * the same size, which is what makes pixel art look crisp rather than
 * smeared. Returns at least 1.
 */
export function wholeScale(availableWidth: number, availableHeight: number, width: number, height: number): number {
  return Math.max(1, Math.floor(Math.min(availableWidth / width, availableHeight / height)));
}
