/**
 * Stack Tower's rules, no drawing. A block slides back and forth above the
 * tower; drop it with a tap. Whatever hangs over the edge is sliced off and
 * falls. Miss completely and the game ends. Land within a hair of perfect
 * and nothing is cut; three perfect drops in a row start growing the block
 * back. The slide alternates between the two directions and speeds up.
 */

export const START_SIZE = 4;
export const RANGE = 6.5;
export const PERFECT = 0.14;
const GROW = 0.2;
const BASE_SPEED = 6;
const SPEED_UP = 0.09;
const MAX_SPEED = 13;

export interface Block {
  x: number;
  z: number;
  w: number;
  d: number;
  level: number;
}

export interface Moving extends Block {
  axis: "x" | "z";
  direction: 1 | -1;
}

export interface StackState {
  blocks: Block[];
  moving: Moving | null;
  score: number;
  combo: number;
  over: boolean;
  hue: number;
}

export type StackEvent =
  | { kind: "place"; perfect: boolean; combo: number; cut: Block | null; grew: boolean }
  | { kind: "miss"; piece: Block };

export function speedFor(score: number): number {
  return Math.min(MAX_SPEED, BASE_SPEED + score * SPEED_UP);
}

function nextMoving(top: Block, axis: "x" | "z", direction: 1 | -1): Moving {
  return {
    x: axis === "x" ? -RANGE * direction : top.x,
    z: axis === "z" ? -RANGE * direction : top.z,
    w: top.w,
    d: top.d,
    level: top.level + 1,
    axis,
    direction,
  };
}

export function newGame(random: () => number = Math.random): StackState {
  const base: Block = { x: 0, z: 0, w: START_SIZE, d: START_SIZE, level: 0 };
  return {
    blocks: [base],
    moving: nextMoving(base, random() < 0.5 ? "x" : "z", random() < 0.5 ? 1 : -1),
    score: 0,
    combo: 0,
    over: false,
    hue: Math.floor(random() * 360),
  };
}

/** Slides the moving block for `dt` seconds, turning round at the ends. */
export function slide(state: StackState, dt: number) {
  const moving = state.moving;
  if (!moving || state.over) return;
  const speed = speedFor(state.score);
  const key = moving.axis;
  moving[key] += moving.direction * speed * dt;
  if (moving[key] > RANGE) {
    moving[key] = RANGE;
    moving.direction = -1;
  } else if (moving[key] < -RANGE) {
    moving[key] = -RANGE;
    moving.direction = 1;
  }
}

/** Drops the moving block onto the tower. */
export function drop(state: StackState): StackEvent[] {
  const moving = state.moving;
  if (!moving || state.over) return [];
  const top = state.blocks[state.blocks.length - 1];
  const axis = moving.axis;
  const sizeKey = axis === "x" ? "w" : "d";
  const offset = moving[axis] - top[axis];
  const size = moving[sizeKey];
  const overlap = size - Math.abs(offset);

  if (overlap <= 0) {
    state.over = true;
    state.moving = null;
    return [{ kind: "miss", piece: { x: moving.x, z: moving.z, w: moving.w, d: moving.d, level: moving.level } }];
  }

  const placed: Block = { x: moving.x, z: moving.z, w: moving.w, d: moving.d, level: moving.level };
  let cut: Block | null = null;
  let perfect = false;
  let grew = false;
  if (Math.abs(offset) <= PERFECT) {
    // Close enough: it snaps exactly on top.
    perfect = true;
    placed[axis] = top[axis];
    state.combo += 1;
    if (state.combo >= 3) {
      // A streak of perfect drops grows the block back, up to its starting size.
      const w = Math.min(START_SIZE, placed.w + GROW);
      const d = Math.min(START_SIZE, placed.d + GROW);
      grew = w > placed.w || d > placed.d;
      placed.w = w;
      placed.d = d;
    }
  } else {
    state.combo = 0;
    placed[sizeKey] = overlap;
    placed[axis] = top[axis] + offset / 2;
    // The part hanging over the edge.
    const cutSize = Math.abs(offset);
    const sign = Math.sign(offset);
    cut = { ...placed };
    cut[sizeKey] = cutSize;
    cut[axis] = placed[axis] + sign * (overlap / 2 + cutSize / 2);
  }
  state.blocks.push(placed);
  state.score += 1;
  const nextAxis = axis === "x" ? "z" : "x";
  state.moving = nextMoving(placed, nextAxis, moving.direction);
  return [{ kind: "place", perfect, combo: state.combo, cut, grew }];
}
