import type { PieceType } from "./engine";

/**
 * How Tetris blocks look: the classic bevelled square, in the standard
 * colour for each piece (I cyan, O yellow, T purple, S green, Z red,
 * J blue, L orange). Used by the game itself, the Hold and Next boxes, and
 * the picture on the home screen, so all three always match.
 */

export const PIECE_COLORS: Record<PieceType, string> = {
  I: "#2fc6ee",
  O: "#f5cf1d",
  T: "#a64fc4",
  S: "#46b83f",
  Z: "#e8363b",
  J: "#3f62d1",
  L: "#ef8a22",
};

/** Mixes a colour with white (amount above 0) or black (below 0). */
export function shade(hex: string, amount: number): string {
  const value = parseInt(hex.slice(1), 16);
  const target = amount > 0 ? 255 : 0;
  const mix = (channel: number) => Math.round(channel + (target - channel) * Math.abs(amount));
  const r = mix((value >> 16) & 255);
  const g = mix((value >> 8) & 255);
  const b = mix(value & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/** The four edge shades of a bevelled block: top, left, right, bottom. */
export function bevelShades(color: string): { top: string; left: string; right: string; bottom: string } {
  return {
    top: shade(color, 0.45),
    left: shade(color, 0.22),
    right: shade(color, -0.22),
    bottom: shade(color, -0.4),
  };
}

/**
 * The five shapes that make up one bevelled block: the face, then the
 * top, left, right and bottom edges. Each is a list of [x, y] corners.
 * `size` is the block's width, `edge` the width of the bevel.
 */
export function bevelPolygons(x: number, y: number, size: number, edge: number) {
  const x2 = x + size;
  const y2 = y + size;
  return {
    face: [
      [x + edge, y + edge],
      [x2 - edge, y + edge],
      [x2 - edge, y2 - edge],
      [x + edge, y2 - edge],
    ],
    top: [
      [x, y],
      [x2, y],
      [x2 - edge, y + edge],
      [x + edge, y + edge],
    ],
    left: [
      [x, y],
      [x + edge, y + edge],
      [x + edge, y2 - edge],
      [x, y2],
    ],
    right: [
      [x2, y],
      [x2, y2],
      [x2 - edge, y2 - edge],
      [x2 - edge, y + edge],
    ],
    bottom: [
      [x, y2],
      [x + edge, y2 - edge],
      [x2 - edge, y2 - edge],
      [x2, y2],
    ],
  };
}

/** Draws one bevelled block on a canvas. */
export function drawBlock(context: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  const edge = Math.max(1, size * 0.14);
  const shapes = bevelPolygons(x, y, size, edge);
  const shades = bevelShades(color);
  const fill = (points: number[][], style: string) => {
    context.fillStyle = style;
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (const [px, py] of points.slice(1)) context.lineTo(px, py);
    context.closePath();
    context.fill();
  };
  fill(shapes.top, shades.top);
  fill(shapes.left, shades.left);
  fill(shapes.right, shades.right);
  fill(shapes.bottom, shades.bottom);
  fill(shapes.face, color);
}

/** SVG "points" text for one of the shapes from bevelPolygons. */
export function svgPoints(points: number[][]): string {
  return points.map(([px, py]) => `${px},${py}`).join(" ");
}
