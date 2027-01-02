/**
 * Mini Golf's ball physics and scoring, no drawing. The ball rolls on
 * carpet and slows steadily; walls and bumpers bounce it; slopes push it;
 * sand drags it; water costs a stroke and puts it back where it was. It
 * drops into the cup only if it is going slowly enough, otherwise it lips
 * out. Nine holes; the most strokes on any hole is eight.
 */

import { HOLES, type Bridge, type Hole, type P } from "./holes";

export const BALL_R = 0.22;
export const CUP_R = 0.34;
export const MAX_POWER = 16;
export const MAX_STROKES = 8;
const STEP = 1 / 240;
const CARPET = 1.6;
const CARPET_DRAG = 0.35;
const SAND = 7;
const WALL_BOUNCE = 0.72;
const BUMPER_BOUNCE = 1.05;
const SINK_SPEED = 5.5;
const STOPPED = 0.08;

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface GolfState {
  /** The holes being played: a built-in course or the player's own. */
  course: Hole[];
  hole: number;
  ball: Ball;
  /** Where the ball last came to rest (for water). */
  safe: P;
  strokes: number;
  card: number[];
  moving: boolean;
  sunk: boolean;
  time: number;
  finished: boolean;
  /** A ball that just came out of a pipe can't go straight back in. */
  tunnelCool: number;
  /** Seconds this shot has been rolling, so nothing can roll for ever. */
  rolling: number;
}

export type GolfEvent =
  | { kind: "hit"; power: number }
  | { kind: "wall"; impact: number }
  | { kind: "bumper" }
  | { kind: "lip" }
  | { kind: "water" }
  | { kind: "sunk"; strokes: number; par: number }
  | { kind: "pickup" }
  | { kind: "tunnel" }
  | { kind: "stopped" };

/** A new round. The windmill and sliding bars start at a random point in their turn, so timing differs each round. */
export function newRound(random: () => number = Math.random, course: Hole[] = HOLES): GolfState {
  return startHole({ course, hole: 0, ball: { x: 0, y: 0, vx: 0, vy: 0 }, safe: { x: 0, y: 0 }, strokes: 0, card: [], moving: false, sunk: false, time: random() * 20, finished: false, tunnelCool: 0, rolling: 0 }, 0);
}

export function startHole(state: GolfState, index: number): GolfState {
  const hole = state.course[index];
  state.hole = index;
  state.ball = { ...hole.tee, vx: 0, vy: 0 };
  state.safe = { ...hole.tee };
  state.strokes = 0;
  state.moving = false;
  state.sunk = false;
  return state;
}

export function inside(point: P, outline: P[]): boolean {
  let hit = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i];
    const b = outline[j];
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** Every wall edge of a hole, as segments. */
export function walls(hole: Hole): Array<[P, P]> {
  const edges: Array<[P, P]> = [];
  for (const outline of [hole.outline, ...hole.islands]) for (let i = 0; i < outline.length; i += 1) edges.push([outline[i], outline[(i + 1) % outline.length]]);
  if (hole.extraWalls) edges.push(...hole.extraWalls);
  return edges;
}

/** How far a drawbridge has slid at this moment. */
export function bridgeOffset(bridge: Bridge, time: number): P {
  const f = 0.5 - 0.5 * Math.cos((time / bridge.period) * Math.PI * 2);
  return { x: bridge.move.x * f, y: bridge.move.y * f };
}

function onBridge(hole: Hole, point: P, time: number): boolean {
  return (hole.bridges ?? []).some((bridge) => {
    const offset = bridgeOffset(bridge, time);
    return inside({ x: point.x - offset.x, y: point.y - offset.y }, bridge.outline);
  });
}

/** In the water and not riding the drawbridge. */
export function wet(hole: Hole, point: P, time: number): boolean {
  return hole.water.some((pond) => inside(point, pond)) && !onBridge(hole, point, time);
}

/** The arms of the spinning windmills and the sliding bars, where they are now. */
export function movingBars(hole: Hole, time: number): Array<{ a: P; b: P; vx: number; vy: number; spin?: { x: number; y: number; w: number } }> {
  const bars: Array<{ a: P; b: P; vx: number; vy: number; spin?: { x: number; y: number; w: number } }> = [];
  for (const spinner of hole.spinners) {
    const w = spinner.speed * Math.PI * 2;
    for (let i = 0; i < spinner.arms; i += 1) {
      const angle = time * w + (i / spinner.arms) * Math.PI * 2;
      bars.push({ a: { x: spinner.x, y: spinner.y }, b: { x: spinner.x + Math.cos(angle) * spinner.arm, y: spinner.y + Math.sin(angle) * spinner.arm }, vx: 0, vy: 0, spin: { x: spinner.x, y: spinner.y, w } });
    }
  }
  for (const slider of hole.sliders) {
    const phase = (time / slider.period) * Math.PI * 2;
    const f = 0.5 - 0.5 * Math.cos(phase);
    const cx = slider.from.x + (slider.to.x - slider.from.x) * f;
    const cy = slider.from.y + (slider.to.y - slider.from.y) * f;
    const speed = 0.5 * Math.sin(phase) * ((Math.PI * 2) / slider.period);
    const a = (slider.angle * Math.PI) / 180;
    const dx = (Math.cos(a) * slider.length) / 2;
    const dy = (Math.sin(a) * slider.length) / 2;
    bars.push({ a: { x: cx - dx, y: cy - dy }, b: { x: cx + dx, y: cy + dy }, vx: (slider.to.x - slider.from.x) * speed, vy: (slider.to.y - slider.from.y) * speed });
  }
  return bars;
}

/** Hits the ball. `angle` in radians, `power` from 0 to 1. */
export function shoot(state: GolfState, angle: number, power: number): GolfEvent[] {
  if (state.moving || state.sunk || state.finished) return [];
  const speed = Math.max(0.05, Math.min(1, power)) * MAX_POWER;
  state.ball.vx = Math.cos(angle) * speed;
  state.ball.vy = Math.sin(angle) * speed;
  state.strokes += 1;
  state.moving = true;
  state.rolling = 0;
  return [{ kind: "hit", power }];
}

function bounceOff(ball: Ball, a: P, b: P, restitution: number, svx = 0, svy = 0, thickness = 0): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length > 0 ? Math.max(0, Math.min(1, ((ball.x - a.x) * dx + (ball.y - a.y) * dy) / length)) : 0;
  let nx = ball.x - (a.x + dx * t);
  let ny = ball.y - (a.y + dy * t);
  const distance = Math.hypot(nx, ny);
  const reach = BALL_R + thickness;
  if (distance >= reach || distance < 1e-6) return 0;
  nx /= distance;
  ny /= distance;
  ball.x += nx * (reach - distance);
  ball.y += ny * (reach - distance);
  const rvx = ball.vx - svx;
  const rvy = ball.vy - svy;
  const approach = rvx * nx + rvy * ny;
  if (approach >= 0) return 0;
  ball.vx = svx + rvx - (1 + restitution) * approach * nx;
  ball.vy = svy + rvy - (1 + restitution) * approach * ny;
  return -approach;
}

/** Moves the game on by `dt` seconds. */
export function step(state: GolfState, dt: number): GolfEvent[] {
  const events: GolfEvent[] = [];
  const hole = state.course[state.hole];
  let left = dt;
  while (left > 1e-9) {
    const slice = Math.min(STEP, left);
    left -= slice;
    state.time += slice;
    if (!state.moving) continue;
    const ball = state.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    // Slopes push; carpet and sand slow the ball down.
    let ax = 0;
    let ay = 0;
    for (const slope of [...hole.slopes, ...(hole.boosts ?? [])]) {
      if (inside(ball, slope.outline)) {
        ax += slope.push.x;
        ay += slope.push.y;
      }
    }
    // Dips gather the ball towards their middle; humps push it away.
    for (const bowl of hole.bowls ?? []) {
      const dx = bowl.x - ball.x;
      const dy = bowl.y - ball.y;
      const d = Math.hypot(dx, dy);
      if (d < bowl.r && d > 0.02) {
        const pull = bowl.strength * Math.sin((d / bowl.r) * Math.PI);
        ax += (dx / d) * pull;
        ay += (dy / d) * pull;
      }
    }
    state.rolling += slice;
    if (state.tunnelCool > 0) state.tunnelCool -= slice;
    const sandy = hole.sand.some((patch) => inside(ball, patch));
    const drag = (sandy ? SAND : CARPET) + speed * CARPET_DRAG;
    if (speed > 0) {
      const slow = Math.min(speed, drag * slice);
      ball.vx -= (ball.vx / speed) * slow;
      ball.vy -= (ball.vy / speed) * slow;
    }
    ball.vx += ax * slice;
    ball.vy += ay * slice;
    ball.x += ball.vx * slice;
    ball.y += ball.vy * slice;

    for (const [a, b] of walls(hole)) {
      const impact = bounceOff(ball, a, b, WALL_BOUNCE);
      if (impact > 1.5) events.push({ kind: "wall", impact });
    }
    for (const bumper of hole.bumpers) {
      const dx = ball.x - bumper.x;
      const dy = ball.y - bumper.y;
      const distance = Math.hypot(dx, dy);
      if (distance < bumper.r + BALL_R && distance > 0) {
        const nx = dx / distance;
        const ny = dy / distance;
        ball.x = bumper.x + nx * (bumper.r + BALL_R);
        ball.y = bumper.y + ny * (bumper.r + BALL_R);
        const approach = ball.vx * nx + ball.vy * ny;
        if (approach < 0) {
          ball.vx -= (1 + BUMPER_BOUNCE) * approach * nx;
          ball.vy -= (1 + BUMPER_BOUNCE) * approach * ny;
          events.push({ kind: "bumper" });
        }
      }
    }
    for (const bar of movingBars(hole, state.time)) {
      let svx = bar.vx;
      let svy = bar.vy;
      if (bar.spin) {
        svx = -bar.spin.w * (ball.y - bar.spin.y);
        svy = bar.spin.w * (ball.x - bar.spin.x);
      }
      const impact = bounceOff(ball, bar.a, bar.b, 0.6, svx, svy, 0.08);
      if (impact > 1) events.push({ kind: "wall", impact });
    }

    // A pipe carries the ball under to its other end.
    if (state.tunnelCool <= 0) {
      for (const tunnel of hole.tunnels ?? []) {
        if (Math.hypot(ball.x - tunnel.from.x, ball.y - tunnel.from.y) > tunnel.r) continue;
        const speed = Math.max(3, Math.hypot(ball.vx, ball.vy) * 0.9);
        const a = (tunnel.exitAngle * Math.PI) / 180;
        ball.x = tunnel.to.x + Math.cos(a) * (tunnel.r + 0.05);
        ball.y = tunnel.to.y + Math.sin(a) * (tunnel.r + 0.05);
        ball.vx = Math.cos(a) * speed;
        ball.vy = Math.sin(a) * speed;
        state.tunnelCool = 0.4;
        events.push({ kind: "tunnel" });
        break;
      }
    }

    if (wet(hole, ball, state.time)) {
      state.strokes += 1;
      ball.x = state.safe.x;
      ball.y = state.safe.y;
      ball.vx = 0;
      ball.vy = 0;
      state.moving = false;
      events.push({ kind: "water" });
      continue;
    }

    // The cup: slow enough and it drops; too fast and it lips out with a little kick sideways.
    const cdx = hole.cup.x - ball.x;
    const cdy = hole.cup.y - ball.y;
    const toCup = Math.hypot(cdx, cdy);
    const now = Math.hypot(ball.vx, ball.vy);
    if (toCup < CUP_R) {
      if (now < SINK_SPEED) {
        state.sunk = true;
        state.moving = false;
        ball.x = hole.cup.x;
        ball.y = hole.cup.y;
        ball.vx = 0;
        ball.vy = 0;
        state.card[state.hole] = state.strokes;
        events.push({ kind: "sunk", strokes: state.strokes, par: hole.par });
        continue;
      }
      // Pulled towards the cup as it passes over, which bends the path.
      ball.vx += (cdx / Math.max(toCup, 0.05)) * 20 * slice;
      ball.vy += (cdy / Math.max(toCup, 0.05)) * 20 * slice;
      if (toCup < CUP_R * 0.4 && !events.some((event) => event.kind === "lip")) events.push({ kind: "lip" });
    }

    const still = Math.hypot(ball.vx, ball.vy) < STOPPED;
    // A ball settled in the bottom of a dip counts as stopped even though the dip still tugs at it; so does anything rolling too long.
    if ((still && (Math.abs(ax) + Math.abs(ay) < 0.01 || (hole.bowls ?? []).some((bowl) => bowl.strength > 0 && Math.hypot(ball.x - bowl.x, ball.y - bowl.y) < bowl.r * 0.2))) || state.rolling > 25) {
      ball.vx = 0;
      ball.vy = 0;
      state.moving = false;
      // Coming to rest on the drawbridge doesn't save you once it slides away: treat it as the water.
      if (hole.water.some((pond) => inside(ball, pond))) {
        state.strokes += 1;
        ball.x = state.safe.x;
        ball.y = state.safe.y;
        events.push({ kind: "water" });
        continue;
      }
      state.safe = { x: ball.x, y: ball.y };
      events.push({ kind: "stopped" });
      if (state.strokes >= MAX_STROKES) {
        state.sunk = true;
        state.card[state.hole] = MAX_STROKES;
        events.push({ kind: "pickup" });
      }
    }
  }
  return events;
}

/** Moves on to the next hole, or finishes the round after the ninth. */
export function nextHole(state: GolfState): boolean {
  if (state.hole + 1 >= state.course.length) {
    state.finished = true;
    return false;
  }
  startHole(state, state.hole + 1);
  return true;
}

export function totals(state: GolfState) {
  const strokes = state.card.reduce((sum, value) => sum + (value ?? 0), 0);
  const par = state.course.slice(0, state.card.length).reduce((sum, hole) => sum + hole.par, 0);
  return { strokes, par, diff: strokes - par };
}

export { HOLES };
export { ADVENTURE, COURSES } from "./holes";
