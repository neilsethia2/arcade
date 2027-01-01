import { COLS, MAZE_ROWS, ROWS, tileAt } from "./maze";

/**
 * Draws the maze walls the arcade way: thin lines tracing the blocks, with
 * rounded outer corners, and a double line around the outside edge.
 *
 * It works on a grid of real pixels, 8 per tile. The walls are filled in,
 * shrunk by a few pixels with a round brush (which rounds the corners),
 * and the edge of what is left becomes the line. The result is drawn once
 * into a small picture and reused every frame.
 */

export const TILE = 8;
export const MAZE_WIDTH = COLS * TILE;
export const MAZE_HEIGHT = ROWS * TILE;

type Mask = Uint8Array;

function solidMask(include: (x: number, y: number) => boolean): Mask {
  const mask = new Uint8Array(MAZE_WIDTH * MAZE_HEIGHT);
  for (let py = 0; py < MAZE_HEIGHT; py += 1) {
    for (let px = 0; px < MAZE_WIDTH; px += 1) {
      if (include(Math.floor(px / TILE), Math.floor(py / TILE))) mask[py * MAZE_WIDTH + px] = 1;
    }
  }
  return mask;
}

/** Keeps only pixels whose whole round neighbourhood of `radius` is solid. Outside the picture counts as solid. */
function erode(mask: Mask, radius: number): Mask {
  const out = new Uint8Array(mask.length);
  const offsets: Array<[number, number]> = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy <= radius * radius + radius * 0.5) offsets.push([dx, dy]);
    }
  }
  for (let y = 0; y < MAZE_HEIGHT; y += 1) {
    for (let x = 0; x < MAZE_WIDTH; x += 1) {
      if (!mask[y * MAZE_WIDTH + x]) continue;
      let keep = 1;
      for (const [dx, dy] of offsets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MAZE_WIDTH || ny >= MAZE_HEIGHT) continue;
        if (!mask[ny * MAZE_WIDTH + nx]) {
          keep = 0;
          break;
        }
      }
      out[y * MAZE_WIDTH + x] = keep;
    }
  }
  return out;
}

/** The one-pixel edge of a shape: pixels inside it with a neighbour outside it. */
function edge(mask: Mask): Mask {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < MAZE_HEIGHT; y += 1) {
    for (let x = 0; x < MAZE_WIDTH; x += 1) {
      if (!mask[y * MAZE_WIDTH + x]) continue;
      const outside = (nx: number, ny: number) =>
        nx >= 0 && ny >= 0 && nx < MAZE_WIDTH && ny < MAZE_HEIGHT && !mask[ny * MAZE_WIDTH + nx];
      if (outside(x - 1, y) || outside(x + 1, y) || outside(x, y - 1) || outside(x, y + 1)) out[y * MAZE_WIDTH + x] = 1;
    }
  }
  return out;
}

/** Walls joined to the outside of the maze (the border), as opposed to the free-standing blocks inside. */
function outerWallTiles(): Set<string> {
  const outer = new Set<string>();
  const queue: Array<[number, number]> = [];
  const isSolid = (x: number, y: number) => {
    const row = MAZE_ROWS[y];
    if (!row) return false;
    const ch = row[x];
    return ch === "#" || ch === "X";
  };
  for (let y = 0; y < ROWS; y += 1) {
    for (const x of [0, COLS - 1]) if (isSolid(x, y)) queue.push([x, y]);
  }
  for (let x = 0; x < COLS; x += 1) {
    for (const y of [0, ROWS - 1]) if (isSolid(x, y)) queue.push([x, y]);
  }
  while (queue.length > 0) {
    const [x, y] = queue.pop()!;
    const key = `${x},${y}`;
    if (outer.has(key) || !isSolid(x, y)) continue;
    outer.add(key);
    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return outer;
}

export interface MazeMasks {
  /** Pixels of the wall lines. */
  lines: Mask;
  /** Pixels of the house door. */
  door: Mask;
}

let cached: MazeMasks | null = null;

/** Works out which pixels are wall lines. Done once; the result never changes. */
export function mazeMasks(): MazeMasks {
  if (cached) return cached;
  const isWall = (x: number, y: number) => {
    const tile = tileAt(x, y);
    return tile === "wall" || tile === "void";
  };
  // Inner line: 3 pixels into every wall from the corridor.
  const solid = solidMask(isWall);
  const inner = edge(erode(solid, 3));
  // Outer line: a second line further in, only on walls joined to the border.
  const outerTiles = outerWallTiles();
  const outerSolid = solidMask((x, y) => outerTiles.has(`${x},${y}`));
  const outer = edge(erode(outerSolid, 6));

  const lines = new Uint8Array(inner.length);
  for (let i = 0; i < lines.length; i += 1) lines[i] = inner[i] || outer[i] ? 1 : 0;
  // Nothing is drawn in the empty space outside the maze beyond the double line.
  const door = solidMask((x, y) => tileAt(x, y) === "door");
  for (let y = 0; y < MAZE_HEIGHT; y += 1) {
    const inBar = y % TILE >= 3 && y % TILE <= 4;
    for (let x = 0; x < MAZE_WIDTH; x += 1) {
      const i = y * MAZE_WIDTH + x;
      door[i] = door[i] && inBar ? 1 : 0;
      if (door[i]) lines[i] = 0;
    }
  }
  cached = { lines, door };
  return cached;
}

/** Paints the maze into a small canvas of MAZE_WIDTH by MAZE_HEIGHT pixels. */
export function paintMaze(canvas: HTMLCanvasElement, wallColor: string, doorColor: string): void {
  canvas.width = MAZE_WIDTH;
  canvas.height = MAZE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { lines, door } = mazeMasks();
  ctx.clearRect(0, 0, MAZE_WIDTH, MAZE_HEIGHT);
  ctx.fillStyle = wallColor;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]) ctx.fillRect(i % MAZE_WIDTH, Math.floor(i / MAZE_WIDTH), 1, 1);
  }
  ctx.fillStyle = doorColor;
  for (let i = 0; i < door.length; i += 1) {
    if (door[i]) ctx.fillRect(i % MAZE_WIDTH, Math.floor(i / MAZE_WIDTH), 1, 1);
  }
}
