import { POINTS, award, collectExtraBall, lightExtraBall, lockBall, show, since, startMultiball, type Ball, type Game, type Hit, type TableRules } from "../engine";
import { grouped } from "../format";
import { GALAXY_MISSION_IDS } from "../tables/galaxy";

/**
 * Pinball Galaxy's rules: six missions chosen at random, a lock lit by the
 * drop targets, two locked balls in the black hole for multiball, jackpots
 * on the orbit and a super jackpot in the black hole during multiball.
 */

export type GalaxyMission = (typeof GALAXY_MISSION_IDS)[number];

export const GALAXY_MISSIONS: Record<GalaxyMission, { name: string; goal: number; task: string }> = {
  mercury: { name: "Mercury Run", goal: 3, task: "Shoot the orbit" },
  asteroids: { name: "Asteroid Field", goal: 25, task: "Hit the bumpers" },
  moon: { name: "Moon Landing", goal: 2, task: "Clear the drop targets" },
  flare: { name: "Solar Flare", goal: 2, task: "Light all top lanes" },
  comet: { name: "Comet Chase", goal: 40, task: "Spin the spinner" },
  dive: { name: "Black Hole Dive", goal: 2, task: "Sink the black hole" },
};

export const GALAXY_POINTS = { comets: 50_000, superSpin: 2_500, lock: 75_000, jackpot: 250_000, superJackpot: 1_000_000, master: 5_000_000 };
export const SUPER_SPINNER_TIME = 20;

export interface GalaxyState {
  mission: GalaxyMission;
  progress: number;
  done: GalaxyMission[];
  lockLit: boolean;
  locks: number;
  superSpinnerUntil: number;
}

export function galaxyState(game: Game): GalaxyState {
  return game.state as unknown as GalaxyState;
}

function pick(game: Game, exclude: GalaxyMission[]): GalaxyMission {
  const left = GALAXY_MISSION_IDS.filter((id) => !exclude.includes(id));
  return left[Math.floor(game.random() * left.length)];
}

function announce(game: Game, id: GalaxyMission) {
  const mission = GALAXY_MISSIONS[id];
  show(game, [mission.name.toUpperCase(), mission.task.toUpperCase()], 2.6, 2);
}

function advance(game: Game, id: GalaxyMission, amount = 1) {
  const state = galaxyState(game);
  if (state.mission !== id) return;
  state.progress += amount;
  const mission = GALAXY_MISSIONS[id];
  if (state.progress < mission.goal) return;
  state.done.push(id);
  const value = 250_000 * state.done.length;
  award(game, value, 25_000);
  game.events.push({ kind: "award", name: `mission-${id}`, value });
  show(game, [mission.name.toUpperCase(), `COMPLETE ${grouped(value)}`], 2.6, 4, true, "pbJackpot");
  if (state.done.length === 3) lightExtraBall(game);
  if (state.done.length === GALAXY_MISSION_IDS.length) {
    award(game, GALAXY_POINTS.master);
    game.events.push({ kind: "award", name: "galaxyMaster", value: GALAXY_POINTS.master });
    show(game, ["GALAXY MASTER", grouped(GALAXY_POINTS.master)], 3.5, 7, true, "pbMultiball");
    state.done = [];
    state.mission = pick(game, [id]);
  } else state.mission = pick(game, state.done);
  state.progress = 0;
  announce(game, state.mission);
}

export const galaxyRules: TableRules = {
  start(game) {
    const state: GalaxyState = { mission: "mercury", progress: 0, done: [], lockLit: false, locks: 0, superSpinnerUntil: 0 };
    game.state = state as unknown as Record<string, unknown>;
    state.mission = pick(game, []);
    announce(game, state.mission);
  },

  hit(game: Game, hit: Hit) {
    const state = galaxyState(game);
    switch (hit.kind) {
      case "bumper":
        advance(game, "asteroids");
        break;
      case "spinner":
        if (game.time < state.superSpinnerUntil) award(game, (GALAXY_POINTS.superSpin - POINTS.spin) * hit.spins);
        advance(game, "comet", hit.spins);
        break;
      case "orbit":
        show(game, ["ORBIT", grouped(POINTS.orbit)], 1.2, 1, false, "pbOrbit");
        advance(game, "mercury");
        if (game.multiball) {
          award(game, GALAXY_POINTS.jackpot);
          game.events.push({ kind: "jackpot", value: GALAXY_POINTS.jackpot });
          show(game, ["JACKPOT", grouped(GALAXY_POINTS.jackpot)], 2, 5, true, "pbJackpot");
        }
        break;
      case "bank":
        advance(game, "moon");
        if (!game.multiball && !state.lockLit) {
          state.lockLit = true;
          show(game, ["LOCK IS LIT", "SHOOT THE BLACK HOLE"], 2.2, 2, false, "pbMission");
        } else show(game, ["MOON TARGETS", grouped(POINTS.bankComplete)], 1.6, 2, false, "pbMission");
        break;
      case "standups":
        award(game, GALAXY_POINTS.comets, 5_000);
        state.superSpinnerUntil = game.time + SUPER_SPINNER_TIME;
        game.events.push({ kind: "award", name: "comets", value: GALAXY_POINTS.comets });
        show(game, ["SUPER SPINNER", "20 SECONDS"], 2, 2, false, "pbMission");
        break;
      case "lanesComplete":
        show(game, [`BONUS ${game.bonusMultiplier}X`, "TOP LANES COMPLETE"], 2, 2, false, "pbMission");
        advance(game, "flare");
        break;
      default:
    }
  },

  hole(game: Game, _id: string, ball: Ball) {
    const state = galaxyState(game);
    show(game, ["BLACK HOLE", grouped(POINTS.hole)], 1.4, 1, false, "pbHole");
    advance(game, "dive");
    if (game.multiball) {
      award(game, GALAXY_POINTS.superJackpot);
      game.events.push({ kind: "superJackpot", value: GALAXY_POINTS.superJackpot });
      show(game, ["SUPER JACKPOT", grouped(GALAXY_POINTS.superJackpot)], 2.5, 6, true, "pbJackpot");
    }
    collectExtraBall(game);
    if (state.lockLit && !game.multiball) {
      state.lockLit = false;
      state.locks += 1;
      award(game, GALAXY_POINTS.lock, 10_000);
      game.events.push({ kind: "lock", count: state.locks });
      if (state.locks >= 2) {
        state.locks = 0;
        startMultiball(game, 3, ball);
        show(game, ["MULTIBALL", "SHOOT THE ORBIT FOR JACKPOTS"], 3, 5, true, "pbMultiball");
      } else {
        lockBall(game, ball);
        show(game, [`BALL ${state.locks} LOCKED`], 2, 3, true, "pbLock");
      }
    }
  },

  tick() {},
  ballStarted() {},
  ballEnded(game) {
    galaxyState(game).superSpinnerUntil = 0;
  },

  lamps(game, blink) {
    const state = galaxyState(game);
    const t = game.time;
    const lamps: Record<string, number> = {
      extraBall: game.extraBallLit ? blink(3) : 0,
      lock1: state.locks >= 1 ? 1 : state.lockLit && state.locks === 0 ? blink(3) : 0,
      lock2: state.locks >= 2 ? 1 : state.lockLit && state.locks === 1 ? blink(3) : 0,
      lockArrow: state.lockLit || game.multiball ? blink(game.multiball ? 6 : 4) : 0,
      orbitArrow: game.multiball ? blink(6) : state.mission === "mercury" ? blink(2.5) : Math.max(0, 1 - since(game, "orbit") / 0.6),
      superSpinner: state.superSpinnerUntil > t ? (state.superSpinnerUntil - t < 5 ? blink(6) : 1) : 0,
    };
    for (const id of GALAXY_MISSION_IDS) lamps[`mission-${id}`] = state.done.includes(id) ? 1 : state.mission === id ? blink(2.5) : 0;
    game.banks[0].forEach((down, i) => (lamps[`moon${i}`] = down ? 1 : 0));
    game.standups.forEach((lit, i) => (lamps[`comet${i}`] = lit ? 1 : Math.max(0, 1 - since(game, `standup-comet${i}`) / 0.3)));
    return lamps;
  },

  status(game) {
    const state = galaxyState(game);
    const mission = GALAXY_MISSIONS[state.mission];
    if (game.multiball) return { title: "Multiball", task: "Orbit = jackpot, black hole = super jackpot", progress: 0, goal: 0, footer: "MULTIBALL" };
    return {
      title: `Mission ${state.done.length + 1}: ${mission.name}`,
      task: mission.task,
      progress: Math.min(state.progress, mission.goal),
      goal: mission.goal,
      footer: `${mission.name.toUpperCase()} ${state.progress}/${mission.goal}`,
    };
  },
};
