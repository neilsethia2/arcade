/**
 * A scripted player for Fireball and Water Girl, used by the tests to prove
 * every level can be finished. Moves:
 *   ["walk", who, x]           walk to x (no jumping)
 *   ["hop", who, x]            walk to x, jumping over deadly pools and anything in the way
 *   ["jump", who, dir, hold]   jump, holding left/right (-1/1, or 0) for `hold` seconds, until landed
 *   ["leap", who, x]           jump and steer so as to land at x
 *   ["wait", seconds]          both stand still
 *   ["both", x1, x2]           walk Fireball to x1 and Water Girl to x2 at the same time
 */
import { HALF_W, loadLevel, mirrorLevel, step, tileAt, type EmberEvent, type EmberState, type Input, type Who } from "./engine";
import { LEVELS } from "./levels";

export type Move = ["walk", Who, number] | ["hop", Who, number] | ["jump", Who, number, number] | ["leap", Who, number] | ["wait", number] | ["both", number, number];

const DT = 1 / 60;
const idle: Input = { left: false, right: false, jump: false };

const heroOf = (state: EmberState, who: Who) => state.heroes.find((h) => h.who === who)!;

function press(state: EmberState, who: Who, input: Input, events: EmberEvent[]) {
  events.push(...step(state, { ember: who === "ember" ? input : idle, tide: who === "tide" ? input : idle }, DT / 2));
  events.push(...step(state, { ember: who === "ember" ? input : idle, tide: who === "tide" ? input : idle }, DT / 2));
}

function poolAhead(state: EmberState, who: Who, direction: number): boolean {
  const h = heroOf(state, who);
  for (const reach of [0.15, 0.45]) {
    const x = h.x + direction * (HALF_W + reach);
    for (const row of [Math.floor(h.y + 0.05), Math.floor(h.y + 0.5)]) {
      const char = tileAt(state, Math.floor(x), row);
      if (char === "G" || (who === "ember" ? char === "W" : char === "L")) return true;
    }
  }
  return false;
}

export function run(state: EmberState, moves: Move[], log?: string[]): EmberEvent[] {
  const events: EmberEvent[] = [];
  for (const move of moves) {
    if (state.lost || state.won) break;
    const [kind] = move;
    if (kind === "wait") {
      for (let t = 0; t < move[1]; t += DT) press(state, "ember", idle, events);
    } else if (kind === "walk" || kind === "hop") {
      const who = move[1];
      const target = move[2];
      let stuck = 0;
      let lastX = heroOf(state, who).x;
      for (let t = 0; t < 25 && !state.lost && !state.won; t += DT) {
        const h = heroOf(state, who);
        const gap = target - h.x;
        if (Math.abs(gap) < 0.12 && h.grounded) break;
        const d = Math.sign(gap);
        const blocked = Math.abs(h.x - lastX) < 0.004 ? ++stuck > 4 : ((stuck = 0), false);
        const jump = kind === "hop" && h.grounded && (blocked || poolAhead(state, who, d));
        if (jump) stuck = 0;
        lastX = h.x;
        press(state, who, { left: d < 0, right: d > 0, jump }, events);
      }
    } else if (kind === "both") {
      for (let t = 0; t < 25 && !state.lost && !state.won; t += DT) {
        const a = heroOf(state, "ember");
        const b = heroOf(state, "tide");
        const da = Math.abs(move[1] - a.x) < 0.12 ? 0 : Math.sign(move[1] - a.x);
        const db = Math.abs(move[2] - b.x) < 0.12 ? 0 : Math.sign(move[2] - b.x);
        if (!da && !db) break;
        const half = { ember: { left: da < 0, right: da > 0, jump: false }, tide: { left: db < 0, right: db > 0, jump: false } };
        events.push(...step(state, half, DT / 2), ...step(state, half, DT / 2));
      }
    } else if (kind === "leap") {
      const [, who, target] = move;
      let left = false;
      for (let t = 0; t < 4 && !state.lost && !state.won; t += DT) {
        const h = heroOf(state, who);
        if (t > 0.05 && h.grounded && left) break;
        if (!h.grounded) left = true;
        // Steer towards the target, easing off as it gets close (the way a player feathers the key).
        const gap = target - h.x;
        const moving = Math.abs(gap) < 0.15 ? 0 : Math.abs(gap) < Math.abs(h.vx) * 0.12 ? 0 : Math.sign(gap);
        press(state, who, { left: moving < 0, right: moving > 0, jump: t < 0.05 }, events);
      }
    } else if (kind === "jump") {
      const [, who, dir, hold] = move;
      let left = false;
      for (let t = 0; t < 4 && !state.lost && !state.won; t += DT) {
        const h = heroOf(state, who);
        if (t > 0.05 && h.grounded && left) break;
        if (!h.grounded) left = true;
        const moving = t < hold ? dir : 0;
        press(state, who, { left: moving < 0, right: moving > 0, jump: t < 0.05 }, events);
      }
    }
    if (log) {
      const a = heroOf(state, "ember");
      const b = heroOf(state, "tide");
      log.push(`${JSON.stringify(move)} -> F ${a.x.toFixed(2)},${a.y.toFixed(2)}${a.dead ? " DEAD" : ""}  W ${b.x.toFixed(2)},${b.y.toFixed(2)}${b.dead ? " DEAD" : ""}`);
    }
  }
  return events;
}

/** The same moves for the level mirrored left to right. */
export function mirrorMoves(moves: Move[], width: number): Move[] {
  return moves.map((move) => {
    switch (move[0]) {
      case "walk":
      case "hop":
        return [move[0], move[1], width - move[2]] as Move;
      case "jump":
        return ["jump", move[1], -move[2], move[3]] as Move;
      case "leap":
        return ["leap", move[1], width - move[2]] as Move;
      case "both":
        return ["both", width - move[1], width - move[2]] as Move;
      default:
        return move;
    }
  });
}

export function playLevel(index: number, moves: Move[], mirrored = false, log?: string[]) {
  const state = loadLevel(index);
  if (mirrored) {
    const flipped = loadLevel(index);
    Object.assign(state, loadLevelFrom(mirrorLevel(LEVELS[index]), index));
    void flipped;
  }
  const events = run(state, mirrored ? mirrorMoves(moves, state.width) : moves, log);
  return { state, events };
}

function loadLevelFrom(def: (typeof LEVELS)[number], index: number): EmberState {
  const saved = LEVELS[index];
  LEVELS[index] = def;
  try {
    return loadLevel(index);
  } finally {
    LEVELS[index] = saved;
  }
}
