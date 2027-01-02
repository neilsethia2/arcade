import { describe, expect, it } from "vitest";
import { STEP, ballsInPlay, moverX, newGame, rampPoint, step, type Ball, type Game, type GameEvent, type Input } from "./engine";
import { monsterRules, monsterState } from "./rules/monster";
import { sharkRules, sharkState } from "./rules/shark";
import { TABLES } from "./tables";
import { CATCH_ORB, DISC, MONSTER } from "./tables/monster";
import { BOAT, SHARK, SHARK_BAY, WHIRLPOOL } from "./tables/shark";
import { GALAXY } from "./tables/galaxy";
import { OUTLANES } from "./tables/common";

const idle: Input = { left: false, right: false, plunger: false };
const fixed = () => 0.5;

function ball(game: Game, x: number, y: number, vx = 0, vy = 0): Ball {
  const b: Ball = { id: 99, x, y, z: 0, vx, vy, state: "play", hole: "", holeTime: 0, ramp: -1, rampAt: 0, rampSpeed: 0, ignoreHoleUntil: 0, stillTime: 0 };
  game.balls = [b];
  game.launchedThisBall = true;
  game.ballSaveUntil = 0;
  game.skillUntil = 0;
  return b;
}

function run(game: Game, seconds: number, input: Input = idle): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += STEP) {
    step(game, input);
    events.push(...game.events);
  }
  return events;
}

const kinds = (events: GameEvent[]) => events.map((event) => event.kind);

/** Fires a ball straight up into a ramp's mouth. */
function shootRamp(game: Game, index: number, speed: number): GameEvent[] {
  const [a, b] = game.table.ramps[index].mouth;
  ball(game, (a.x + b.x) / 2, a.y - 0.6, 0, speed);
  const events: GameEvent[] = [];
  for (let t = 0; t < 4; t += STEP) {
    step(game, idle);
    events.push(...game.events);
    if (game.events.some((event) => event.kind === "ramp" || event.kind === "rampFail")) break;
  }
  return events;
}

describe("every table", () => {
  it("keeps the ball inside the cabinet however it is thrown", () => {
    let seed = 11;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (const { table, rules } of TABLES) {
      for (let trial = 0; trial < 25; trial += 1) {
        const game = newGame(table, rules, random);
        const angle = random() * Math.PI * 2;
        const speed = 20 + random() * 38;
        const b = ball(game, 2 + random() * 6, 6 + random() * 9, Math.cos(angle) * speed, Math.sin(angle) * speed);
        for (let t = 0; t < 10 && game.balls.includes(b); t += STEP) {
          step(game, { left: random() < 0.3, right: random() < 0.3, plunger: false });
          if (b.state === "ramp") continue;
          expect(b.x).toBeGreaterThan(0.2);
          expect(b.x).toBeLessThan(9.8);
          expect(b.y).toBeLessThan(19.8);
        }
      }
    }
  });

  it("plays a whole game to the end with nobody at the flippers", () => {
    for (const { table, rules } of TABLES) {
      const game = newGame(table, rules);
      for (let t = 0; t < 400 && game.phase !== "over"; t += STEP) {
        const inLane = game.balls.some((b) => b.state === "lane" && b.y < 2);
        step(game, { ...idle, plunger: inLane && t % 1.5 < 1 });
      }
      expect(game.phase).toBe("over");
    }
  });
});

describe("wire ramps", () => {
  it("a strong shot rides the ramp all the way and drops out at the other end", () => {
    const game = newGame(MONSTER, monsterRules, fixed);
    const events = shootRamp(game, 0, 40);
    expect(kinds(events)).toContain("ramp");
    const end = MONSTER.ramps[0].path[MONSTER.ramps[0].path.length - 1];
    expect(Math.abs(game.balls[0].x - end.x)).toBeLessThan(2.5);
  });

  it("a weak shot can't climb over the top and rolls back out of the mouth", () => {
    const game = newGame(MONSTER, monsterRules, fixed);
    const events = shootRamp(game, 0, 14);
    expect(kinds(events)).toContain("rampFail");
    expect(kinds(events)).not.toContain("ramp");
  });

  it("lifts the ball off the playfield while it rides", () => {
    const top = rampPoint(MONSTER, 1, MONSTER.ramps[1].crest * rampPoint(MONSTER, 1, 0).total);
    expect(top.z).toBeCloseTo(MONSTER.ramps[1].height, 1);
  });
});

describe("Monster Catch", () => {
  it("three ramp shots find a creature, three more beat it, and the Catch Orb catches it", () => {
    const game = newGame(MONSTER, monsterRules, fixed);
    for (let i = 0; i < 3; i += 1) shootRamp(game, i % 2, 40);
    expect(monsterState(game).phase).toBe("battle");
    for (let i = 0; i < 3; i += 1) shootRamp(game, i % 2, 40);
    expect(monsterState(game).phase).toBe("catch");
    ball(game, CATCH_ORB.x, CATCH_ORB.y - 0.6, 0, 6);
    const events = run(game, 0.6);
    expect(events.some((event) => event.kind === "award" && event.name.startsWith("caught-"))).toBe(true);
    expect(monsterState(game).caught).toHaveLength(1);
  });

  it("every third catch starts three-ball Champion Multiball", () => {
    const game = newGame(MONSTER, monsterRules, fixed);
    const state = monsterState(game);
    state.total = 2;
    state.caught = [0, 1];
    state.phase = "catch";
    state.creature = 2;
    ball(game, CATCH_ORB.x, CATCH_ORB.y - 0.6, 0, 6);
    const events = run(game, 2.4);
    expect(kinds(events)).toContain("multiball");
    expect(ballsInPlay(game) + game.autoLaunches).toBe(3);
  });

  it("the spinning disc drags a ball round with it", () => {
    const game = newGame(MONSTER, monsterRules, fixed);
    const b = ball(game, DISC.x + 0.5, DISC.y, 0, 0);
    run(game, 0.05);
    expect(b.vy).toBeGreaterThan(0.5);
  });

  it("has a third flipper up on the right that moves with the right button", () => {
    const game = newGame(MONSTER, monsterRules, fixed);
    const top = game.flippers[2];
    const before = top.angle;
    run(game, 0.1, { ...idle, right: true });
    expect(top.angle).not.toBeCloseTo(before);
  });
});

describe("Shark Bay", () => {
  function hitShark(game: Game) {
    const x = moverX(SHARK, game.time + 0.1);
    ball(game, x, SHARK.y - SHARK.r - 0.9, 0, 18);
    return run(game, 0.3);
  }

  it("the shark slides side to side", () => {
    const positions = [0, 1, 2, 3].map((t) => moverX(SHARK, t).toFixed(2));
    expect(new Set(positions).size).toBeGreaterThan(2);
  });

  it("three hits hook the shark, and its open mouth starts Shark Multiball", () => {
    const game = newGame(SHARK_BAY, sharkRules, fixed);
    for (let i = 0; i < 3; i += 1) {
      const events = hitShark(game);
      expect(kinds(events)).toContain("mover");
      run(game, 0.5);
    }
    expect(sharkState(game).hooks).toBe(3);
    expect(sharkRules.holeOpen!(game, "mouth")).toBe(true);
    const mouth = SHARK_BAY.holes.find((hole) => hole.id === "mouth")!;
    ball(game, moverX(SHARK, game.time), mouth.y - 0.2, 0, 2);
    const events = run(game, 2.4);
    expect(kinds(events)).toContain("multiball");
  });

  it("the mouth stays shut until the shark is hooked", () => {
    const game = newGame(SHARK_BAY, sharkRules, fixed);
    expect(sharkRules.holeOpen!(game, "mouth")).toBe(false);
  });

  it("the boat scoop hands out a mystery award", () => {
    const game = newGame(SHARK_BAY, sharkRules, fixed);
    ball(game, BOAT.x - 0.6, BOAT.y, 6, 0);
    const events = run(game, 0.6);
    expect(kinds(events)).toContain("hole");
    expect(events.some((event) => event.kind === "award" && event.name.startsWith("mystery-"))).toBe(true);
  });

  it("finishing all three missions starts the Hunt, which runs out after a minute", () => {
    const game = newGame(SHARK_BAY, sharkRules, fixed);
    const state = sharkState(game);
    state.done = ["chum", "barrels"];
    state.mission = "radio";
    state.progress = 1;
    game.standups = [true, false];
    ball(game, 2.4, 12.5, -12, 0);
    run(game, 0.4);
    expect(state.mission).toBe("hunt");
    const events = run(game, 61);
    expect(events.some((event) => event.kind === "show" && event.lines[0] === "THE SHARK")).toBe(true);
  });
});

describe("the tables play differently", () => {
  it("each table has its own flipper length and its own special features", () => {
    const length = (table: typeof GALAXY) => table.flippers[0].length;
    expect(length(MONSTER)).toBeGreaterThan(length(GALAXY));
    expect(length(SHARK_BAY)).toBeLessThan(length(GALAXY));
    const features = (table: typeof GALAXY) =>
      [
        table.spinners.length ? "spinner" : "",
        table.ramps.length ? "ramps" : "",
        table.discs.length ? "disc" : "",
        table.movers.length ? "mover" : "",
        table.kickbacks?.length ? "kickback" : "",
        table.centerPost ? "post" : "",
        ...table.holes.map((hole) => `${hole.kind}-${hole.look ?? ""}`),
        `${table.flippers.length}flippers`,
      ]
        .filter(Boolean)
        .sort()
        .join(",");
    expect(new Set([features(GALAXY), features(MONSTER), features(SHARK_BAY)]).size).toBe(3);
  });

  it("Monster Catch's lit kickback fires a drained ball back up the left outlane, once", () => {
    const game = newGame(MONSTER, monsterRules, fixed);
    expect(game.kickbacks[0]).toBe(true);
    ball(game, OUTLANES[0].x, OUTLANES[0].y + 1.2, 0, -8);
    const events = run(game, 1.5);
    expect(kinds(events)).toContain("kickback");
    // It comes back out of the lane to the flippers instead of draining.
    expect(kinds(events)).not.toContain("drain");
    expect(game.balls[0].state).toBe("play");
    expect(game.kickbacks[0]).toBe(false);
    // Unlit, the next ball down the lane drains.
    ball(game, OUTLANES[0].x, OUTLANES[0].y + 1.2, 0, -8);
    const second = run(game, 2);
    expect(kinds(second)).not.toContain("kickback");
  });

  it("Shark Bay's Lifeguard post stops a ball down the middle while it's up, and not after", () => {
    const game = newGame(SHARK_BAY, sharkRules, fixed);
    expect(game.postUntil).toBeGreaterThan(game.time);
    ball(game, SHARK_BAY.centerPost!.x, 2.2, 0, -6);
    const saved = run(game, 0.6);
    expect(kinds(saved)).not.toContain("drain");
    expect(game.balls[0].y).toBeGreaterThan(0.5);
    game.postUntil = 0;
    ball(game, SHARK_BAY.centerPost!.x, 2.2, 0, -6);
    const lost = run(game, 1);
    expect(kinds(lost)).toContain("drain");
  });

  it("Shark Bay's whirlpool only swallows the ball once an orbit shot lights it", () => {
    const game = newGame(SHARK_BAY, sharkRules, fixed);
    expect(sharkRules.holeOpen!(game, "whirlpool")).toBe(false);
    ball(game, WHIRLPOOL.x + 0.5, WHIRLPOOL.y, -1, 0);
    expect(kinds(run(game, 1.5))).not.toContain("hole");
    sharkState(game).whirlpoolLit = true;
    ball(game, WHIRLPOOL.x + 0.5, WHIRLPOOL.y, -1, 0);
    const events = run(game, 2.5);
    expect(kinds(events)).toContain("hole");
    expect(events.some((event) => event.kind === "award" && event.name === "whirlpool")).toBe(true);
    expect(game.postUntil).toBeGreaterThan(game.time);
  });
});

