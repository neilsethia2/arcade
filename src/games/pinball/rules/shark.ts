import { BALL_SAVE_TIME, award, collectExtraBall, lightExtraBall, postUp, raisePost, show, since, startMultiball, type Ball, type Game, type Hit, type TableRules } from "../engine";
import { grouped } from "../format";
import { SHARK_MISSIONS } from "../tables/shark";

/**
 * Shark Bay's rules. Hit the shark three times to hook it, then shoot its
 * open mouth for Shark Multiball. Three missions (ramps, barrels, radio)
 * come in a random order; finish all three to start the Hunt: hit the
 * shark eight times in sixty seconds. The boat scoop gives a mystery award.
 * An orbit shot lights the whirlpool; a ball it swallows scores, adds time
 * to the Hunt and raises the Lifeguard post. The Lifeguard post also comes
 * up at the start of each ball and during Shark Multiball.
 */

export type SharkMission = (typeof SHARK_MISSIONS)[number];

export const SHARK_MISSION_INFO: Record<SharkMission, { name: string; goal: number; task: string }> = {
  chum: { name: "Chum the Water", goal: 3, task: "Shoot the ramps" },
  barrels: { name: "Barrels", goal: 2, task: "Knock down all the barrels" },
  radio: { name: "Radio for Help", goal: 2, task: "Hit both radio targets" },
};

const LIFEGUARD_START = 25;
const LIFEGUARD_MULTIBALL = 30;
const LIFEGUARD_WHIRLPOOL = 15;

export const SHARK_POINTS = { whirlpool: 150_000, hook: 50_000, multiball: 500_000, jackpot: 300_000, sharkJackpot: 100_000, superJackpot: 1_000_000, mission: 400_000, hunt: 5_000_000, huntHit: 200_000 };
const HOOKS = 3;
const HUNT_TIME = 60;
const HUNT_HITS = 8;

const MYSTERY = ["points", "bigPoints", "ballSave", "double", "hook", "extraBall"] as const;

export interface SharkState {
  hooks: number;
  mission: SharkMission | "hunt";
  progress: number;
  done: SharkMission[];
  huntUntil: number;
  huntHits: number;
  whirlpoolLit: boolean;
  whirlpools: number;
}

export function sharkState(game: Game): SharkState {
  return game.state as unknown as SharkState;
}

function nextMission(game: Game) {
  const state = sharkState(game);
  const left = SHARK_MISSIONS.filter((id) => !state.done.includes(id));
  state.progress = 0;
  if (left.length === 0) {
    state.mission = "hunt";
    state.huntUntil = game.time + HUNT_TIME;
    state.huntHits = 0;
    show(game, ["THE HUNT", `HIT THE SHARK ${HUNT_HITS} TIMES`], 3, 6, true, "pbMultiball");
    return;
  }
  state.mission = left[Math.floor(game.random() * left.length)];
  const info = SHARK_MISSION_INFO[state.mission];
  show(game, [info.name.toUpperCase(), info.task.toUpperCase()], 2.6, 2);
}

function advance(game: Game, id: SharkMission) {
  const state = sharkState(game);
  if (state.mission !== id) return;
  state.progress += 1;
  const info = SHARK_MISSION_INFO[id];
  if (state.progress < info.goal) return;
  state.done.push(id);
  const value = SHARK_POINTS.mission * state.done.length;
  award(game, value, 25_000);
  game.events.push({ kind: "award", name: `mission-${id}`, value });
  show(game, [info.name.toUpperCase(), `COMPLETE ${grouped(value)}`], 2.6, 4, true, "pbJackpot");
  if (state.done.length === 2) lightExtraBall(game);
  nextMission(game);
}

function mystery(game: Game) {
  const choice = MYSTERY[Math.floor(game.random() * MYSTERY.length)];
  const state = sharkState(game);
  switch (choice) {
    case "points":
      award(game, 50_000);
      show(game, ["MYSTERY", "50,000"], 1.8, 3, false, "pbSkill");
      break;
    case "bigPoints":
      award(game, 250_000);
      show(game, ["MYSTERY", "250,000"], 1.8, 3, false, "pbSkill");
      break;
    case "ballSave":
      game.ballSaveUntil = Math.max(game.ballSaveUntil, game.time + BALL_SAVE_TIME + 5);
      show(game, ["MYSTERY", "BALL SAVE 15 SECONDS"], 1.8, 3, false, "pbSaved");
      break;
    case "double":
      game.doubleUntil = game.time + 20;
      show(game, ["MYSTERY", "DOUBLE SCORING 20 SEC"], 1.8, 3, false, "pbSkill");
      break;
    case "hook":
      state.hooks = HOOKS;
      show(game, ["MYSTERY", "SHARK IS HOOKED"], 1.8, 3, false, "pbLock");
      break;
    default:
      if (game.extraBallLit) {
        award(game, 100_000);
        show(game, ["MYSTERY", "100,000"], 1.8, 3, false, "pbSkill");
      } else lightExtraBall(game);
  }
  game.events.push({ kind: "award", name: `mystery-${choice}`, value: 0 });
}

export const sharkRules: TableRules = {
  start(game) {
    const state: SharkState = { hooks: 0, mission: "chum", progress: 0, done: [], huntUntil: 0, huntHits: 0, whirlpoolLit: false, whirlpools: 0 };
    game.state = state as unknown as Record<string, unknown>;
    nextMission(game);
  },

  holeOpen(game, id) {
    const state = sharkState(game);
    if (id === "whirlpool") return state.whirlpoolLit;
    if (id !== "mouth") return true;
    return game.multiball || (state.hooks >= HOOKS && state.mission !== "hunt");
  },

  hit(game: Game, hit: Hit) {
    const state = sharkState(game);
    switch (hit.kind) {
      case "mover":
        if (state.mission === "hunt") {
          state.huntHits += 1;
          award(game, SHARK_POINTS.huntHit);
          if (state.huntHits >= HUNT_HITS) {
            award(game, SHARK_POINTS.hunt);
            game.events.push({ kind: "award", name: "hunt", value: SHARK_POINTS.hunt });
            show(game, ["SHARK DEFEATED", grouped(SHARK_POINTS.hunt)], 4, 8, true, "pbMultiball");
            state.done = [];
            nextMission(game);
          } else show(game, ["DIRECT HIT", `${HUNT_HITS - state.huntHits} TO GO`], 1.2, 4, false, "pbTarget");
        } else if (game.multiball) {
          award(game, SHARK_POINTS.sharkJackpot);
          show(game, ["SHARK HIT", grouped(SHARK_POINTS.sharkJackpot)], 1.2, 3, false, "pbTarget");
        } else if (state.hooks < HOOKS) {
          state.hooks += 1;
          award(game, SHARK_POINTS.hook);
          if (state.hooks >= HOOKS) show(game, ["SHARK IS HOOKED", "SHOOT ITS MOUTH"], 2.4, 4, true, "pbLock");
          else show(game, ["SHARK HIT", `${HOOKS - state.hooks} MORE TO HOOK IT`], 1.4, 3, false, "pbTarget");
        }
        break;
      case "ramp":
        if (game.multiball) {
          award(game, SHARK_POINTS.jackpot);
          game.events.push({ kind: "jackpot", value: SHARK_POINTS.jackpot });
          show(game, ["JACKPOT", grouped(SHARK_POINTS.jackpot)], 1.8, 5, true, "pbJackpot");
        } else show(game, [hit.id === "dockRamp" ? "DOCK RAMP" : "LOOP RAMP", "40,000"], 1, 1);
        advance(game, "chum");
        break;
      case "bank":
        show(game, ["BARRELS", "50,000"], 1.4, 2, false, "pbMission");
        advance(game, "barrels");
        break;
      case "standups":
        show(game, ["RADIO CALL", "MAYDAY"], 1.4, 2, false, "pbMission");
        advance(game, "radio");
        break;
      case "orbit":
        if (!state.whirlpoolLit) {
          state.whirlpoolLit = true;
          show(game, ["ORBIT", "WHIRLPOOL IS LIT"], 1.6, 3, false, "pbOrbit");
        } else show(game, ["ORBIT", "30,000"], 1, 1, false, "pbOrbit");
        break;
      case "lanesComplete":
        show(game, [`BONUS ${game.bonusMultiplier}X`, "TOP LANES COMPLETE"], 2, 2, false, "pbMission");
        break;
      default:
    }
  },

  hole(game: Game, id: string, ball: Ball) {
    const state = sharkState(game);
    if (id === "boat") {
      if (!collectExtraBall(game)) mystery(game);
      return;
    }
    if (id === "whirlpool") {
      state.whirlpoolLit = false;
      state.whirlpools += 1;
      const value = SHARK_POINTS.whirlpool * Math.min(5, state.whirlpools);
      award(game, value, 10_000);
      raisePost(game, LIFEGUARD_WHIRLPOOL);
      game.events.push({ kind: "award", name: "whirlpool", value });
      if (state.mission === "hunt") {
        state.huntUntil += 10;
        show(game, ["WHIRLPOOL", "HUNT +10 SECONDS"], 2, 5, true, "pbSkill");
      } else show(game, ["WHIRLPOOL", grouped(value)], 2, 4, true, "pbSkill");
      return;
    }
    // The shark's mouth.
    if (game.multiball) {
      award(game, SHARK_POINTS.superJackpot);
      game.events.push({ kind: "superJackpot", value: SHARK_POINTS.superJackpot });
      show(game, ["SUPER JACKPOT", grouped(SHARK_POINTS.superJackpot)], 2.4, 6, true, "pbJackpot");
      return;
    }
    state.hooks = 0;
    award(game, SHARK_POINTS.multiball);
    startMultiball(game, 3, ball);
    raisePost(game, LIFEGUARD_MULTIBALL);
    show(game, ["SHARK MULTIBALL", "RAMPS ARE JACKPOTS"], 3, 6, true, "pbMultiball");
  },

  tick(game) {
    const state = sharkState(game);
    if (state.mission === "hunt" && game.time > state.huntUntil) {
      show(game, ["THE SHARK", "GOT AWAY"], 2.5, 6, true, "pbDrain");
      state.done = [];
      nextMission(game);
    }
  },

  ballStarted(game) {
    raisePost(game, LIFEGUARD_START);
  },
  ballEnded(game) {
    const state = sharkState(game);
    state.whirlpoolLit = false;
    if (state.mission === "hunt") state.huntUntil = Math.max(state.huntUntil, game.time + 0.01);
  },

  lamps(game, blink) {
    const state = sharkState(game);
    const hooked = state.hooks >= HOOKS && state.mission !== "hunt";
    const lamps: Record<string, number> = {
      extraBall: game.extraBallLit ? blink(3) : 0,
      dockArrow: game.multiball ? blink(6) : state.mission === "chum" ? blink(2.5) : Math.max(0, 1 - since(game, "ramp-dockRamp") / 0.5),
      loopArrow: game.multiball ? blink(6) : state.mission === "chum" ? blink(2.5) : Math.max(0, 1 - since(game, "ramp-loopRamp") / 0.5),
      orbitArrow: Math.max(0, 1 - since(game, "orbit") / 0.6),
      boatArrow: blink(1),
      sharkArrow: state.mission === "hunt" || hooked || game.multiball ? blink(5) : blink(1.2),
      hunt: state.mission === "hunt" ? blink(6) : 0,
      lifeguard: postUp(game) ? (game.postUntil - game.time < 4 ? blink(5) : 1) : 0,
      hook1: hooked ? blink(4) : state.hooks >= 1 ? 1 : 0,
      hook2: hooked ? blink(4) : state.hooks >= 2 ? 1 : 0,
      hook3: hooked ? blink(4) : state.hooks >= 3 ? 1 : 0,
    };
    SHARK_MISSIONS.forEach((id) => (lamps[`mission-${id}`] = state.done.includes(id) ? 1 : state.mission === id ? blink(2.5) : 0));
    game.banks[0].forEach((down, i) => (lamps[`barrel${i}`] = down ? 1 : state.mission === "barrels" ? blink(2) : 0));
    game.standups.forEach((lit, i) => (lamps[`radio${i}`] = lit ? 1 : state.mission === "radio" ? blink(2) : 0));
    return lamps;
  },

  status(game) {
    const state = sharkState(game);
    if (game.multiball) return { title: "Shark Multiball", task: "Ramps are jackpots, the shark's mouth is a super jackpot", progress: 0, goal: 0, footer: "SHARK MULTIBALL" };
    if (state.mission === "hunt") {
      const left = Math.max(0, Math.ceil(state.huntUntil - game.time));
      return { title: "The Hunt", task: `Hit the shark ${HUNT_HITS} times. ${left} seconds left`, progress: state.huntHits, goal: HUNT_HITS, footer: `THE HUNT ${left}S` };
    }
    const info = SHARK_MISSION_INFO[state.mission];
    const hooks = state.hooks >= HOOKS ? "SHARK HOOKED" : `HOOKS ${state.hooks}/${HOOKS}`;
    return { title: info.name, task: info.task, progress: Math.min(state.progress, info.goal), goal: info.goal, footer: Math.floor(game.time / 4) % 2 ? hooks : `${info.name.toUpperCase()} ${state.progress}/${info.goal}` };
  },
};
