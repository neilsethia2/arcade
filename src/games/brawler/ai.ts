import { MOVES, NO_INPUT, hitBox, type BrawlState, type Input } from "./engine";
import type { Special } from "./fighters";

/**
 * The computer opponent. Its level (1 to 8) sets how quickly it reacts,
 * how often it blocks and punishes, and how cleverly it uses its specials.
 * It only sees what a person could: where you are and what you're doing.
 */

export interface Brain {
  level: number;
  /** What it's decided to do, and for how many more frames. */
  plan: { input: Input; frames: number } | null;
  /** Frames until it next reconsiders (slower at low levels). */
  wait: number;
}

export function newBrain(level: number): Brain {
  return { level: Math.max(1, Math.min(8, level)), plan: null, wait: 0 };
}

const hold = (partial: Partial<Input>, frames: number) => ({ input: { ...NO_INPUT, ...partial }, frames });

export function think(state: BrawlState, index: 0 | 1, brain: Brain, random: () => number): Input {
  const me = state.fighters[index];
  const you = state.fighters[index === 0 ? 1 : 0];
  if (state.phase !== "fight") return NO_INPUT;
  const level = brain.level;
  const forward = you.x > me.x ? "right" : "left";
  const back = forward === "right" ? "left" : "right";
  const distance = Math.abs(you.x - me.x);
  const chance = (p: number) => random() < p;

  // React to danger: an attack coming, a blast flying in, someone jumping at it.
  const threat = hitBox(you) !== null || (you.state === "attack" && you.move !== null && you.frame < MOVES[you.move].startup + 2 && distance < 190);
  const blast = state.projectiles.find((p) => p.owner !== index && Math.abs(p.x - me.x) < 260 && Math.sign(me.x - p.x) === Math.sign(p.vx));
  const canAct = me.state === "idle" || me.state === "walk" || me.state === "crouch";
  if (canAct && (threat || blast) && chance(0.1 + level * 0.1)) {
    const low = you.move ? MOVES[you.move].low : false;
    // A good fighter jumps a blast or answers it with its own; otherwise block.
    if (blast && level >= 5 && chance(0.4)) return { ...NO_INPUT, up: true, [forward]: true } as Input;
    brain.plan = hold({ [back]: true, down: !!low }, 10 + Math.floor(random() * 8));
  }
  if (canAct && you.y > 40 && you.vy < 4 && distance < 180 && chance(level * 0.06)) {
    const special: Special | null = me.def.specials.includes("rising") ? "rising" : null;
    brain.plan = null;
    return special ? { ...NO_INPUT, special } : { ...NO_INPUT, down: true, hp: !me.last.hp };
  }

  if (brain.plan && brain.plan.frames > 0) {
    brain.plan.frames -= 1;
    const input = { ...brain.plan.input };
    // Buttons are pressed once at the start of a plan, not held.
    if (brain.plan.frames > 0 && brain.plan.frames % 6 !== 0) {
      input.lp = input.lp && !me.last.lp;
      input.hp = input.hp && !me.last.hp;
      input.lk = input.lk && !me.last.lk;
      input.hk = input.hk && !me.last.hk;
    }
    return input;
  }
  brain.wait -= 1;
  if (brain.wait > 0) return NO_INPUT;
  brain.wait = Math.max(2, 18 - level * 2) + Math.floor(random() * 8);

  // Punish: you're stuck recovering from a big move nearby.
  const recovering = you.state === "attack" && you.move && you.frame > MOVES[you.move].startup + MOVES[you.move].active;
  const has = (s: Special) => me.def.specials.includes(s);
  if (recovering && distance < 140 && chance(0.1 + level * 0.09)) {
    brain.plan = hold({ hp: true }, 4);
    return { ...NO_INPUT, special: has("rising") ? "rising" : has("shock") ? "shock" : has("rush") ? "rush" : null, hp: !has("rising") && !has("shock") && !has("rush") };
  }

  if (distance > 330) {
    if (has("blast") && chance(0.25 + level * 0.04)) return { ...NO_INPUT, special: "blast" };
    if (has("rush") && chance(0.08 + level * 0.02)) return { ...NO_INPUT, special: "rush" };
    brain.plan = hold({ [forward]: true }, 20 + Math.floor(random() * 20));
  } else if (distance > 140) {
    const roll = random();
    if (roll < 0.15 && has("cyclone")) return { ...NO_INPUT, special: "cyclone" };
    if (roll < 0.25 && has("blast")) return { ...NO_INPUT, special: "blast" };
    if (roll < 0.38) brain.plan = hold({ up: true, [forward]: true }, 4);
    else if (roll < 0.48) brain.plan = hold({ [back]: true }, 14);
    else brain.plan = hold({ [forward]: true }, 14 + Math.floor(random() * 14));
  } else {
    const roll = random();
    if (roll < 0.22) brain.plan = hold({ lp: true }, 8);
    else if (roll < 0.36) brain.plan = hold({ down: true, lk: true }, 10);
    else if (roll < 0.48) brain.plan = hold({ hp: true }, 14);
    else if (roll < 0.58) brain.plan = hold({ down: true, hk: true }, 20);
    else if (roll < 0.66) brain.plan = hold({ hk: true }, 18);
    else if (roll < 0.74 && has("shock")) return { ...NO_INPUT, special: "shock" };
    else if (roll < 0.8 && has("rising")) return { ...NO_INPUT, special: "rising" };
    else if (roll < 0.88) brain.plan = hold({ [back]: true, down: chance(0.5) }, 16);
    else brain.plan = hold({ up: true, [back]: true }, 4);
  }
  return brain.plan ? brain.plan.input : NO_INPUT;
}
