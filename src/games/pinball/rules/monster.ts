import { award, collectExtraBall, lightExtraBall, lightKickback, show, since, startMultiball, type Ball, type Game, type Hit, type TableRules } from "../engine";
import { grouped } from "../format";
import { CREATURES } from "../tables/monster";

/**
 * Monster Catch's rules. Search (three shots at the ramps, the orbit or the
 * spinning disc) until a wild creature appears; battle it with three ramp
 * or orbit shots (clearing the drop targets is a knockout blow); then shoot
 * the Catch Orb to catch it. Every third catch starts Champion Multiball.
 * The Zap Saver kickback is lit at the start of every ball and relit by
 * each catch or by hitting both berry targets.
 */

export const MONSTER_POINTS = { catch: 500_000, jackpot: 300_000, orbitJackpot: 150_000, superJackpot: 750_000, hit: 50_000, master: 5_000_000 };
const SEARCH_GOAL = 3;
const CREATURE_HEALTH = 3;

export interface MonsterState {
  phase: "search" | "battle" | "catch";
  search: number;
  creature: number;
  health: number;
  caught: number[];
  total: number;
}

export function monsterState(game: Game): MonsterState {
  return game.state as unknown as MonsterState;
}

function creatureName(index: number): string {
  return CREATURES[index].name.toUpperCase();
}

function encounter(game: Game) {
  const state = monsterState(game);
  const wild = CREATURES.map((_, i) => i).filter((i) => !state.caught.includes(i));
  state.creature = wild[Math.floor(game.random() * wild.length)];
  state.health = CREATURE_HEALTH;
  state.phase = "battle";
  game.events.push({ kind: "award", name: "encounter", value: 0 });
  show(game, [`WILD ${creatureName(state.creature)}`, "BATTLE IT WITH THE RAMPS"], 2.8, 4, true, "pbMission");
}

function strike(game: Game, damage: number) {
  const state = monsterState(game);
  state.health = Math.max(0, state.health - damage);
  award(game, MONSTER_POINTS.hit * damage, 5_000);
  if (state.health > 0) {
    show(game, [`${creatureName(state.creature)} IS HIT`, `${state.health} MORE TO GO`], 1.6, 3, false, "pbTarget");
    return;
  }
  state.phase = "catch";
  show(game, ["CATCH ORB IS LIT", `CATCH ${creatureName(state.creature)}`], 2.6, 4, true, "pbLock");
}

function searchStep(game: Game) {
  const state = monsterState(game);
  state.search += 1;
  if (state.search >= SEARCH_GOAL) encounter(game);
  else show(game, ["SEARCHING...", `${state.search} OF ${SEARCH_GOAL}`], 1.2, 1);
}

export const monsterRules: TableRules = {
  start(game) {
    const state: MonsterState = { phase: "search", search: 0, creature: 0, health: 0, caught: [], total: 0 };
    game.state = state as unknown as Record<string, unknown>;
    show(game, ["FIND A CREATURE", "SHOOT THE RAMPS"], 2.6, 2);
  },

  hit(game: Game, hit: Hit) {
    const state = monsterState(game);
    if (hit.kind === "kickback") {
      show(game, ["ZAP SAVER", "ZAPSCURRY SAVES THE BALL"], 1.8, 5, true, "pbSaved");
      return;
    }
    const shot = hit.kind === "ramp" || hit.kind === "orbit";
    if (game.multiball && shot) {
      const value = hit.kind === "ramp" ? MONSTER_POINTS.jackpot : MONSTER_POINTS.orbitJackpot;
      award(game, value);
      game.events.push({ kind: "jackpot", value });
      show(game, ["JACKPOT", grouped(value)], 1.8, 5, true, "pbJackpot");
      return;
    }
    if (hit.kind === "ramp") show(game, [hit.id === "leftRamp" ? "LEFT RAMP" : "RIGHT RAMP", "40,000"], 1, 1);
    switch (state.phase) {
      case "search":
        if (shot || hit.kind === "disc") searchStep(game);
        if (hit.kind === "standups") {
          show(game, ["BERRY LURE"], 1.5, 3, false, "pbSkill");
          lightKickback(game, 0);
          encounter(game);
        }
        break;
      case "battle":
        if (shot) strike(game, 1);
        if (hit.kind === "bank") strike(game, state.health);
        if (hit.kind === "standups") lightKickback(game, 0);
        break;
      default:
    }
    if (hit.kind === "lanesComplete") show(game, [`BONUS ${game.bonusMultiplier}X`, "TOP LANES COMPLETE"], 2, 2, false, "pbMission");
  },

  hole(game: Game, _id: string, ball: Ball) {
    const state = monsterState(game);
    if (game.multiball) {
      award(game, MONSTER_POINTS.superJackpot);
      game.events.push({ kind: "superJackpot", value: MONSTER_POINTS.superJackpot });
      show(game, ["SUPER JACKPOT", grouped(MONSTER_POINTS.superJackpot)], 2.4, 6, true, "pbJackpot");
      return;
    }
    collectExtraBall(game);
    if (state.phase !== "catch") {
      show(game, ["CATCH ORB", state.phase === "battle" ? "BATTLE IT FIRST" : "NOTHING TO CATCH"], 1.4, 1, false, "pbHole");
      return;
    }
    state.caught.push(state.creature);
    state.total += 1;
    const value = MONSTER_POINTS.catch * state.total;
    award(game, value, 50_000);
    game.events.push({ kind: "award", name: `caught-${CREATURES[state.creature].id}`, value });
    show(game, [`CAUGHT ${creatureName(state.creature)}`, grouped(value)], 2.8, 5, true, "pbJackpot");
    state.phase = "search";
    state.search = 0;
    lightKickback(game, 0);
    if (state.total === 2) lightExtraBall(game);
    if (state.caught.length === CREATURES.length) {
      award(game, MONSTER_POINTS.master);
      game.events.push({ kind: "award", name: "monsterMaster", value: MONSTER_POINTS.master });
      show(game, ["MONSTER MASTER", grouped(MONSTER_POINTS.master)], 3.5, 7, true, "pbMultiball");
      state.caught = [];
    }
    if (state.total % 3 === 0) {
      startMultiball(game, 3, ball);
      show(game, ["CHAMPION MULTIBALL", "RAMPS ARE JACKPOTS"], 3, 6, true, "pbMultiball");
    }
  },

  tick() {},
  ballStarted(game) {
    lightKickback(game, 0);
  },
  ballEnded() {},

  lamps(game, blink) {
    const state = monsterState(game);
    const rate = game.multiball ? 6 : state.phase === "battle" ? 4 : state.phase === "search" ? 1.5 : 0;
    const shotLamp = rate ? blink(rate) : 0;
    const lamps: Record<string, number> = {
      extraBall: game.extraBallLit ? blink(3) : 0,
      leftRampArrow: Math.max(shotLamp, 1 - since(game, "ramp-leftRamp") / 0.5),
      rightRampArrow: Math.max(shotLamp, 1 - since(game, "ramp-rightRamp") / 0.5),
      orbitArrow: Math.max(shotLamp, 1 - since(game, "orbit") / 0.5),
      catchArrow: state.phase === "catch" || game.multiball ? blink(5) : 0,
      battle: state.phase === "battle" ? blink(2) : state.phase === "catch" ? 1 : 0,
      "kickback-zap": game.kickbacks[0] ? 1 : Math.max(0, 1 - since(game, "kickback-zap") / 0.8) * blink(8),
    };
    CREATURES.forEach((creature, i) => {
      lamps[`creature-${creature.id}`] = state.caught.includes(i) ? 1 : state.phase !== "search" && state.creature === i ? blink(3) : 0;
    });
    game.banks[0].forEach((down, i) => (lamps[`trainer${i}`] = down ? 1 : 0));
    game.standups.forEach((lit, i) => (lamps[`berry${i}`] = lit ? 1 : Math.max(0, 1 - since(game, `standup-berry${i}`) / 0.3)));
    return lamps;
  },

  status(game) {
    const state = monsterState(game);
    const name = CREATURES[state.creature].name;
    if (game.multiball) return { title: "Champion Multiball", task: "Ramps and orbit are jackpots, the Catch Orb is a super jackpot", progress: 0, goal: 0, footer: "CHAMPION MULTIBALL" };
    if (state.phase === "search") return { title: "Find a creature", task: "Shoot the ramps, the orbit or the spinning disc", progress: state.search, goal: SEARCH_GOAL, footer: `CAUGHT ${state.caught.length} OF ${CREATURES.length}` };
    if (state.phase === "battle") return { title: `Battle ${name}`, task: "Hit the ramps or the orbit (or clear the drop targets)", progress: CREATURE_HEALTH - state.health, goal: CREATURE_HEALTH, footer: `BATTLE ${name.toUpperCase()}` };
    return { title: `Catch ${name}`, task: "Shoot the Catch Orb in the upper left", progress: 1, goal: 1, footer: "CATCH ORB IS LIT" };
  },
};
