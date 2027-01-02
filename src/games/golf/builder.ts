import type { Hole, P } from "./holes";

/**
 * The Course Builder's holes. A player paints a hole on a grid of squares:
 * carpet, sand, water, slopes that push one way, and solid blocks, then
 * drops in the tee, the cup, bumpers and windmills. This file turns a
 * painted design into a playable hole (walls go wherever carpet meets
 * nothing), checks it can be played, and guesses a fair par.
 */

export const GRID_W = 24;
export const GRID_H = 14;
export const MAX_DESIGNS = 18;

/**
 * One character per square, row by row from the bottom:
 *   .  nothing (outside the hole)     c  carpet      s  sand     w  water
 *   x  a solid block (a wall inside)  ^ v < >  a slope pushing that way
 */
export type Square = "." | "c" | "s" | "w" | "x" | "^" | "v" | "<" | ">";
export const SQUARES: Square[] = [".", "c", "s", "w", "x", "^", "v", "<", ">"];

export interface Design {
  id: string;
  name: string;
  par: number;
  squares: string;
  tee: P | null;
  cup: P | null;
  bumpers: P[];
  mills: P[];
}

const SLOPE_PUSH = 5;
const PUSH: Record<string, P> = { "^": { x: 0, y: SLOPE_PUSH }, v: { x: 0, y: -SLOPE_PUSH }, "<": { x: -SLOPE_PUSH, y: 0 }, ">": { x: SLOPE_PUSH, y: 0 } };

export function emptyDesign(id: string, name: string): Design {
  // A plain starter strip, so there's something to play straight away.
  const rows: string[] = [];
  for (let y = 0; y < GRID_H; y += 1) {
    let row = "";
    for (let x = 0; x < GRID_W; x += 1) row += y >= 5 && y <= 8 && x >= 2 && x <= 21 ? "c" : ".";
    rows.push(row);
  }
  return { id, name, par: 2, squares: rows.join(""), tee: { x: 3.5, y: 6.5 }, cup: { x: 20.5, y: 6.5 }, bumpers: [], mills: [] };
}

export function squareAt(design: Design, x: number, y: number): Square {
  if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return ".";
  return design.squares[y * GRID_W + x] as Square;
}

export function paint(design: Design, x: number, y: number, square: Square): Design {
  if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H || squareAt(design, x, y) === square) return design;
  const index = y * GRID_W + x;
  const next = { ...design, squares: design.squares.slice(0, index) + square + design.squares.slice(index + 1) };
  // Things standing on a square that's no longer playable go with it.
  if (!playable(square) || square === "w") {
    const on = (point: P) => Math.floor(point.x) === x && Math.floor(point.y) === y;
    if (next.tee && on(next.tee)) next.tee = null;
    if (next.cup && on(next.cup)) next.cup = null;
    next.bumpers = next.bumpers.filter((point) => !on(point));
    next.mills = next.mills.filter((point) => !on(point));
  }
  return next;
}

/** A square the ball can roll onto (water counts: it's a hazard, not a wall). */
export const playable = (square: Square) => square !== "." && square !== "x";

/** Walls along every edge where a playable square meets one that isn't, joined into long straight runs. */
function wallsFor(design: Design): Array<[P, P]> {
  const open = (x: number, y: number) => playable(squareAt(design, x, y));
  const walls: Array<[P, P]> = [];
  // Horizontal edges: the line y between rows y-1 and y.
  for (let y = 0; y <= GRID_H; y += 1) {
    let start = -1;
    for (let x = 0; x <= GRID_W; x += 1) {
      const edge = x < GRID_W && open(x, y) !== open(x, y - 1);
      if (edge && start < 0) start = x;
      if (!edge && start >= 0) {
        walls.push([{ x: start, y }, { x, y }]);
        start = -1;
      }
    }
  }
  for (let x = 0; x <= GRID_W; x += 1) {
    let start = -1;
    for (let y = 0; y <= GRID_H; y += 1) {
      const edge = y < GRID_H && open(x, y) !== open(x - 1, y);
      if (edge && start < 0) start = y;
      if (!edge && start >= 0) {
        walls.push([{ x, y: start }, { x, y }]);
        start = -1;
      }
    }
  }
  return walls;
}

const cellRect = (x: number, y: number): P[] => [
  { x, y },
  { x: x + 1, y },
  { x: x + 1, y: y + 1 },
  { x, y: y + 1 },
];

/** Turns a painted design into a hole the game can play. */
export function designToHole(design: Design): Hole {
  const cells: P[] = [];
  const sand: P[][] = [];
  const water: P[][] = [];
  const blocks: P[][] = [];
  const slopes: Hole["slopes"] = [];
  for (let y = 0; y < GRID_H; y += 1) {
    for (let x = 0; x < GRID_W; x += 1) {
      const square = squareAt(design, x, y);
      if (square === "x") blocks.push(cellRect(x, y));
      if (!playable(square)) continue;
      cells.push({ x, y });
      if (square === "s") sand.push(cellRect(x, y));
      if (square === "w") water.push(cellRect(x, y));
      if (PUSH[square]) slopes.push({ outline: cellRect(x, y), push: PUSH[square] });
    }
  }
  return {
    name: design.name,
    par: design.par,
    outline: [],
    islands: [],
    tee: design.tee ?? { x: 0.5, y: 0.5 },
    cup: design.cup ?? { x: 1.5, y: 0.5 },
    slopes,
    sand,
    water,
    bumpers: design.bumpers.map((point) => ({ ...point, r: 0.4 })),
    spinners: design.mills.map((point) => ({ ...point, arm: 0.95, arms: 4, speed: 0.35 })),
    sliders: [],
    cells,
    extraWalls: wallsFor(design),
    blocks,
  };
}

/** Squares the ball can travel over to get round (not water, and not under a bumper or windmill hub). */
function routeFrom(design: Design, from: P): Map<string, number> {
  const blocked = new Set([...design.bumpers, ...design.mills].map((point) => `${Math.floor(point.x)},${Math.floor(point.y)}`));
  const passable = (x: number, y: number) => {
    const square = squareAt(design, x, y);
    return playable(square) && square !== "w" && !blocked.has(`${x},${y}`);
  };
  const start = [Math.floor(from.x), Math.floor(from.y)];
  const steps = new Map<string, number>([[start.join(","), 0]]);
  const queue = [start];
  while (queue.length) {
    const [x, y] = queue.shift()!;
    const d = steps.get(`${x},${y}`)!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${x + dx},${y + dy}`;
      if (steps.has(key) || !passable(x + dx, y + dy)) continue;
      steps.set(key, d + 1);
      queue.push([x + dx, y + dy]);
    }
  }
  return steps;
}

/**
 * Whether a design can be played, or what's wrong with it in plain words.
 * A route round over water is allowed (you can putt across a small pond),
 * but the tee and cup must be joined by dry carpet or be a short hop apart.
 */
export function designProblem(design: Design): string | null {
  if (!design.tee) return "Put the tee somewhere on the carpet.";
  if (!design.cup) return "Put the cup somewhere on the carpet.";
  const onDry = (point: P) => {
    const square = squareAt(design, Math.floor(point.x), Math.floor(point.y));
    return playable(square) && square !== "w";
  };
  if (!onDry(design.tee)) return "The tee has to be on carpet, sand or a slope, not water.";
  if (!onDry(design.cup)) return "The cup has to be on carpet, sand or a slope, not water.";
  if (Math.floor(design.tee.x) === Math.floor(design.cup.x) && Math.floor(design.tee.y) === Math.floor(design.cup.y)) return "The tee and the cup can't be on the same square.";
  if (routeFrom(design, design.tee).get(`${Math.floor(design.cup.x)},${Math.floor(design.cup.y)}`) === undefined) {
    // Allow crossing water of up to three squares: check the route with water treated as dry.
    const wide = { ...design, squares: design.squares.replace(/w/g, "c") };
    if (routeFrom(wide, design.tee).get(`${Math.floor(design.cup.x)},${Math.floor(design.cup.y)}`) === undefined) return "There's no way from the tee to the cup. Join them up with carpet.";
  }
  return null;
}

/** A fair par from how far the ball has to travel and what's in the way. */
export function suggestPar(design: Design): number {
  if (!design.tee || !design.cup) return 2;
  const steps = routeFrom({ ...design, squares: design.squares.replace(/w/g, "c") }, design.tee).get(`${Math.floor(design.cup.x)},${Math.floor(design.cup.y)}`) ?? 0;
  const straight = Math.hypot(design.cup.x - design.tee.x, design.cup.y - design.tee.y);
  const bends = steps > straight * 1.35 ? 1 : 0;
  const hazards = design.squares.includes("w") || design.mills.length ? 1 : 0;
  return Math.max(2, Math.min(6, 2 + Math.floor(steps / 14) + bends + hazards));
}

/** Checks a design loaded from storage, keeping only sensible ones. */
export function cleanDesign(raw: unknown): Design | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const point = (p: unknown): P | null => {
    if (!p || typeof p !== "object") return null;
    const { x, y } = p as Record<string, unknown>;
    return typeof x === "number" && typeof y === "number" && x >= 0 && y >= 0 && x <= GRID_W && y <= GRID_H ? { x, y } : null;
  };
  if (typeof value.id !== "string" || typeof value.name !== "string" || typeof value.squares !== "string") return null;
  if (value.squares.length !== GRID_W * GRID_H || [...value.squares].some((c) => !SQUARES.includes(c as Square))) return null;
  const list = (items: unknown) => (Array.isArray(items) ? items.map(point).filter((p): p is P => p !== null).slice(0, 30) : []);
  return {
    id: value.id.slice(0, 40),
    name: value.name.slice(0, 30) || "My hole",
    par: typeof value.par === "number" ? Math.max(1, Math.min(8, Math.round(value.par))) : 3,
    squares: value.squares,
    tee: point(value.tee),
    cup: point(value.cup),
    bumpers: list(value.bumpers),
    mills: list(value.mills),
  };
}
