import { BIRD, CACTUS_LARGE, CACTUS_SMALL, DINO_DUCK, DINO_RUN } from "./sprites";

/**
 * The rules of the Dino runner. The game runs in fixed steps of 1/60 of a
 * second on a stage 600 pixels wide and 150 tall, whatever the window size,
 * so it plays the same on every Mac. All sizes are in stage pixels.
 *
 * The runner stays in place; the ground, cacti and birds slide towards it,
 * a little faster all the time. Jump over cacti, duck under birds.
 */

export const STAGE_WIDTH = 600;
export const STAGE_HEIGHT = 150;
/** Sprites are drawn at twice their pixel size. */
export const SPRITE_SCALE = 2;
export const GROUND_Y = 127;
export const RUNNER_X = 40;

const START_SPEED = 6;
const MAX_SPEED = 13;
const ACCELERATION = 0.001;
const GRAVITY = 0.6;
const JUMP_VELOCITY = -10;
/** Letting go of jump early cuts the rise to this, for a short hop. */
const SHORT_HOP_VELOCITY = -5;
/** Pressing down in the air pulls the runner back down faster. */
const FAST_FALL = 1.8;
/** Birds only start coming once the game is this fast. */
const BIRD_SPEED = 8.5;
/** Cacti start coming in groups once the game is this fast. */
const GROUP_SPEED = { small: 4, large: 7 };
const GAP_COEFFICIENT = 0.6;
const MIN_GAP_BASE = 120;
/** Points are distance times this. */
const SCORE_RATE = 0.025;
/** Every so many points the screen flips to night for a while. */
const NIGHT_EVERY = 700;
const NIGHT_STEPS = 60 * 12;

export type ObstacleKind = "small" | "large" | "bird";

export interface Obstacle {
  kind: ObstacleKind;
  /** Left edge and top edge. */
  x: number;
  y: number;
  /** How many cacti side by side (1 to 3). Birds are always 1. */
  count: number;
  width: number;
  height: number;
  /** The gap to leave after this one before the next appears. */
  gap: number;
}

export type Phase = "ready" | "running" | "over";

export interface DinoState {
  phase: Phase;
  steps: number;
  speed: number;
  distance: number;
  runnerY: number;
  velocity: number;
  jumping: boolean;
  ducking: boolean;
  obstacles: Obstacle[];
  /** How far the ground has scrolled, for drawing. */
  groundOffset: number;
  /** Set for a moment each time the score passes a hundred. */
  flashSteps: number;
  /** While above zero, it is night. */
  nightSteps: number;
  /** The points total at which night last began, so it only starts once per 700. */
  lastNightAt: number;
}

export interface DinoInput {
  /** Jump is held down. */
  jump: boolean;
  /** Down is held. */
  duck: boolean;
}

const runnerHeight = () => DINO_RUN[0].height * SPRITE_SCALE;
const duckHeight = () => DINO_DUCK[0].height * SPRITE_SCALE;
export const RUNNER_GROUND_Y = GROUND_Y - runnerHeight() + 2;

export function newRun(): DinoState {
  return {
    phase: "ready",
    steps: 0,
    speed: START_SPEED,
    distance: 0,
    runnerY: RUNNER_GROUND_Y,
    velocity: 0,
    jumping: false,
    ducking: false,
    obstacles: [],
    groundOffset: 0,
    flashSteps: 0,
    nightSteps: 0,
    lastNightAt: 0,
  };
}

export function score(state: DinoState): number {
  return Math.floor(state.distance * SCORE_RATE);
}

/** Bird flying heights, as the top edge: high (run under it), middle (duck), low (jump). */
export const BIRD_HEIGHTS = [GROUND_Y - 62, GROUND_Y - 39, GROUND_Y - 24];

function makeObstacle(state: DinoState, random: () => number): Obstacle {
  const previous = state.obstacles.at(-1);
  const sameTwice =
    state.obstacles.length >= 2 && state.obstacles.at(-1)!.kind === state.obstacles.at(-2)!.kind ? previous!.kind : null;

  const kinds: ObstacleKind[] = ["small", "large"];
  if (state.speed >= BIRD_SPEED) kinds.push("bird");
  let kind = kinds[Math.floor(random() * kinds.length)];
  // Never three of the same in a row.
  if (kind === sameTwice) kind = kinds.find((other) => other !== sameTwice) ?? kind;

  let count = 1;
  let width: number;
  let height: number;
  let y: number;
  if (kind === "bird") {
    width = BIRD[0].width * SPRITE_SCALE;
    height = BIRD[0].height * SPRITE_SCALE;
    y = BIRD_HEIGHTS[Math.floor(random() * BIRD_HEIGHTS.length)];
  } else {
    const drawing = kind === "small" ? CACTUS_SMALL : CACTUS_LARGE;
    if (state.speed >= GROUP_SPEED[kind]) count = 1 + Math.floor(random() * 3);
    width = drawing.width * SPRITE_SCALE * count;
    height = drawing.height * SPRITE_SCALE;
    y = GROUND_Y - height + 2;
  }
  // Faster means wider gaps, so a jump can always clear them.
  const minGap = Math.round(width * state.speed + MIN_GAP_BASE * GAP_COEFFICIENT);
  const gap = minGap + Math.round(random() * minGap * 0.5);
  return { kind, x: STAGE_WIDTH + 10, y, count, width, height, gap };
}

/** The boxes that count for collisions: a little smaller than the drawings, so near misses feel fair. */
export function runnerBoxes(state: DinoState): Array<[number, number, number, number]> {
  if (state.ducking && !state.jumping) {
    const top = GROUND_Y - duckHeight() + 2;
    return [
      [RUNNER_X + 2, top + 2, 38, 12],
      [RUNNER_X + 40, top, 16, 10],
    ];
  }
  const y = state.runnerY;
  return [
    [RUNNER_X + 22, y + 2, 20, 14], // head and frill
    [RUNNER_X + 4, y + 12, 36, 12], // body
    [RUNNER_X + 8, y + 24, 20, 6], // legs
  ];
}

export function obstacleBoxes(obstacle: Obstacle): Array<[number, number, number, number]> {
  if (obstacle.kind === "bird") {
    return [
      [obstacle.x + 2, obstacle.y + 12, 36, 6],
      [obstacle.x + 14, obstacle.y + 6, 12, 12],
    ];
  }
  const single = obstacle.width / obstacle.count;
  const boxes: Array<[number, number, number, number]> = [];
  for (let i = 0; i < obstacle.count; i += 1) {
    const left = obstacle.x + i * single;
    boxes.push([left + single * 0.3, obstacle.y + 2, single * 0.4, obstacle.height - 2]);
    boxes.push([left + 2, obstacle.y + obstacle.height * 0.3, single - 4, obstacle.height * 0.35]);
  }
  return boxes;
}

function overlaps(a: [number, number, number, number], b: [number, number, number, number]): boolean {
  return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
}

export function collides(state: DinoState): boolean {
  const mine = runnerBoxes(state);
  for (const obstacle of state.obstacles) {
    if (obstacle.x > RUNNER_X + 70 || obstacle.x + obstacle.width < RUNNER_X) continue;
    for (const box of obstacleBoxes(obstacle)) if (mine.some((part) => overlaps(part, box))) return true;
  }
  return false;
}

/** Starts the run with a first jump, as the original does. */
export function start(state: DinoState): DinoState {
  if (state.phase === "running") return state;
  const fresh = state.phase === "over" ? newRun() : state;
  return { ...fresh, phase: "running", jumping: true, velocity: JUMP_VELOCITY };
}

/** Moves the game forward one step (1/60 of a second). */
export function step(state: DinoState, input: DinoInput, random: () => number = Math.random): DinoState {
  if (state.phase !== "running") return state;
  const next: DinoState = { ...state, steps: state.steps + 1 };

  // ---- The runner ----
  if (next.jumping) {
    if (!input.jump && next.velocity < SHORT_HOP_VELOCITY) next.velocity = SHORT_HOP_VELOCITY;
    next.velocity += GRAVITY * (input.duck ? FAST_FALL : 1);
    next.runnerY += next.velocity;
    if (next.runnerY >= RUNNER_GROUND_Y) {
      next.runnerY = RUNNER_GROUND_Y;
      next.velocity = 0;
      next.jumping = false;
    }
    next.ducking = false;
  } else if (input.jump && !input.duck) {
    next.jumping = true;
    next.velocity = JUMP_VELOCITY;
    next.ducking = false;
  } else {
    next.ducking = input.duck;
  }

  // ---- The world ----
  next.speed = Math.min(MAX_SPEED, next.speed + ACCELERATION);
  next.distance += next.speed;
  next.groundOffset = (next.groundOffset + next.speed) % 1200;

  let obstacles = next.obstacles
    .map((obstacle) => ({ ...obstacle, x: obstacle.x - next.speed * (obstacle.kind === "bird" ? 1.08 : 1) }))
    .filter((obstacle) => obstacle.x + obstacle.width > -20);
  // A short clear stretch at the start, then a new obstacle whenever the last one has left its gap.
  const last = obstacles.at(-1);
  if (next.distance > 500 && (!last || last.x + last.width + last.gap < STAGE_WIDTH)) {
    obstacles = [...obstacles, makeObstacle({ ...next, obstacles }, random)];
  }
  next.obstacles = obstacles;

  // ---- Score, flashes and night ----
  const before = score(state);
  const now = score(next);
  if (Math.floor(now / 100) > Math.floor(before / 100)) next.flashSteps = 60 * 1.5;
  else next.flashSteps = Math.max(0, next.flashSteps - 1);
  if (now >= next.lastNightAt + NIGHT_EVERY && now > 0 && Math.floor(now / NIGHT_EVERY) > Math.floor(before / NIGHT_EVERY)) {
    next.nightSteps = NIGHT_STEPS;
    next.lastNightAt = now;
  } else {
    next.nightSteps = Math.max(0, next.nightSteps - 1);
  }

  if (collides(next)) return { ...next, phase: "over", jumping: false, ducking: false };
  return next;
}

/** How dark the screen is, from 0 (day) to 1 (night), fading over half a second at each end. */
export function nightAmount(state: DinoState): number {
  if (state.nightSteps <= 0) return 0;
  const fade = 30;
  const elapsed = NIGHT_STEPS - state.nightSteps;
  return Math.min(1, elapsed / fade, state.nightSteps / fade);
}
