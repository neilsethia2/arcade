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

// ---------- The "Classic" 8-bit look ----------

/**
 * In the Classic look each level has its own pair of colours, and every
 * piece is drawn in one of three block styles: outlined with a white
 * centre, solid dark, or solid light. Each block is an 8 by 8 grid of
 * chunky pixels with a small shine in the top corner.
 */
export const RETRO_LEVEL_COLORS: Array<[string, string]> = [
  ["#1c5cf2", "#4cc4fc"],
  ["#12a12a", "#a8ee2c"],
  ["#c42fc0", "#f58af0"],
  ["#1c5cf2", "#58d854"],
  ["#d81f5a", "#5ef0a0"],
  ["#2fb4a8", "#7a8cff"],
  ["#e84018", "#8a8a8a"],
  ["#7048f0", "#b0203a"],
  ["#1c5cf2", "#e84018"],
  ["#e84018", "#f4a848"],
];

const RETRO_STYLE: Record<PieceType, 0 | 1 | 2> = { I: 0, T: 0, O: 0, J: 1, S: 1, L: 2, Z: 2 };

export function retroColors(level: number): [string, string] {
  return RETRO_LEVEL_COLORS[(Math.max(1, level) - 1) % RETRO_LEVEL_COLORS.length];
}

/** Draws one Classic-look block: `size` is the full cell, including the one-pixel black gap. */
export function drawRetroBlock(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  type: PieceType,
  level: number,
): void {
  const [dark, light] = retroColors(level);
  const px = size / 8;
  const style = RETRO_STYLE[type];
  const rect = (col: number, row: number, w: number, h: number, color: string) => {
    context.fillStyle = color;
    context.fillRect(Math.round(x + col * px), Math.round(y + row * px), Math.ceil(w * px), Math.ceil(h * px));
  };
  if (style === 0) {
    rect(0, 0, 7, 7, dark);
    rect(1, 1, 5, 5, "#fcfcfc");
    rect(0, 0, 1, 1, "#fcfcfc");
  } else {
    rect(0, 0, 7, 7, style === 1 ? dark : light);
    rect(0, 0, 1, 1, "#fcfcfc");
    rect(1, 1, 2, 1, "#fcfcfc");
    rect(1, 2, 1, 1, "#fcfcfc");
  }
}

/** The same Classic block as SVG squares, for the Hold and Next boxes. */
export function retroBlockRects(type: PieceType, level: number): Array<{ x: number; y: number; w: number; h: number; fill: string }> {
  const [dark, light] = retroColors(level);
  const style = RETRO_STYLE[type];
  if (style === 0) {
    return [
      { x: 0, y: 0, w: 7, h: 7, fill: dark },
      { x: 1, y: 1, w: 5, h: 5, fill: "#fcfcfc" },
      { x: 0, y: 0, w: 1, h: 1, fill: "#fcfcfc" },
    ];
  }
  return [
    { x: 0, y: 0, w: 7, h: 7, fill: style === 1 ? dark : light },
    { x: 0, y: 0, w: 1, h: 1, fill: "#fcfcfc" },
    { x: 1, y: 1, w: 2, h: 1, fill: "#fcfcfc" },
    { x: 1, y: 2, w: 1, h: 1, fill: "#fcfcfc" },
  ];
}
