import { describe, expect, it } from "vitest";
import { LEVELS, loadLevel, mirrorLevel, moverRect, step, type EmberState, type Input, type Who } from "./engine";
import { TREE } from "./levels";
import { playLevel } from "./play";
import { SOLUTIONS } from "./solutions";

const DT = 1 / 120;
const idle: Input = { left: false, right: false, jump: false };
const hero = (state: EmberState, who: Who) => state.heroes.find((entry) => entry.who === who)!;

function hold(state: EmberState, seconds: number, ember: Input = idle, tide: Input = idle) {
  const events = [];
  for (let t = 0; t < seconds; t += DT) events.push(...step(state, { ember, tide }, DT));
  return events;
}

/** A tiny test room: a floor with whatever is drawn on it. */
function room(rows: string[], objects: (typeof LEVELS)[number]["objects"] = []): EmberState {
  const saved = LEVELS[0];
  LEVELS[0] = { name: "Test", parTime: 10, map: rows, objects };
  try {
    return loadLevel(0);
  } finally {
    LEVELS[0] = saved;
  }
}

describe("Fireball and Water Girl", () => {
  it("has easy, medium and hard levels laid out on a level map", () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(50);
    expect(TREE).toHaveLength(LEVELS.length);
    for (const level of LEVELS) {
      expect(level.map).toHaveLength(27);
      for (const row of level.map) expect(row).toHaveLength(36);
      const text = level.map.join("");
      for (const mark of ["E", "T", "e", "t"]) expect(text.split(mark).length - 1).toBe(1);
    }
    // Every level after the first is opened by an earlier one.
    TREE.forEach((node, index) => {
      if (index) expect(node.after.length && node.after.every((parent) => parent < index)).toBe(true);
    });
  });

  LEVELS.forEach((level, index) => {
    it(`level ${index + 1} (${level.name}) can be finished, and mirrored too`, () => {
      expect(SOLUTIONS[index], "a solution is written down").toBeDefined();
      const { state } = playLevel(index, SOLUTIONS[index]);
      expect(state.lost).toBeNull();
      expect(state.won).toBe(true);
      const flipped = playLevel(index, SOLUTIONS[index], true);
      expect(flipped.state.won).toBe(true);
    });
  });

  it("walks up and down slopes without jumping", () => {
    const state = room([
      "##########",
      "#........#",
      "#........#",
      "#...../###",
      "#E.../####",
      "##########",
    ]);
    hold(state, 1.2, { left: false, right: true, jump: false });
    expect(hero(state, "ember").y).toBeCloseTo(3, 1);
    expect(hero(state, "ember").x).toBeGreaterThan(6.5);
    hold(state, 1.2, { left: true, right: false, jump: false });
    expect(hero(state, "ember").y).toBeCloseTo(5, 1);
  });

  it("a button holds its barrier open only while pressed; a lever stays flipped", () => {
    const state = room(
      ["##########", "#........#", "#........#", "#E.......#", "##########"],
      [
        { type: "button", x: 2, y: 3, c: "purple" },
        { type: "barrier", x: 6, y: 1, w: 1, h: 3, dx: 0, dy: -2, c: "purple" },
        { type: "lever", x: 4, y: 3, c: "green" },
      ],
    );
    const barrier = state.movers[0];
    hero(state, "ember").x = 2.5;
    hold(state, 1);
    expect(moverRect(barrier).y).toBeCloseTo(-1, 1);
    hero(state, "ember").x = 3.6;
    hold(state, 0.5, { left: false, right: true, jump: false });
    hold(state, 1.5);
    expect(moverRect(barrier).y).toBeCloseTo(1, 1);
    // Walking right pushed the lever on; walking right through it again leaves it on; walking left turns it off.
    expect(state.switches[1].on).toBe(true);
    hero(state, "ember").x = 3.6;
    hold(state, 0.5, { left: false, right: true, jump: false });
    expect(state.switches[1].on).toBe(true);
    hold(state, 0.6, { left: true, right: false, jump: false });
    expect(state.switches[1].on).toBe(false);
  });

  it("pulley platforms: the heavier side goes down", () => {
    const state = room(
      ["############", "#..........#", "#..........#", "#..........#", "#..........#", "#..........#", "#E.........#", "############"],
      [{ type: "pulley", a: [1, 4, 3], b: [7, 4, 3], min: -2, max: 2, top: 1 }],
    );
    const h = hero(state, "ember");
    h.x = 2.5;
    h.y = 4;
    hold(state, 2);
    expect(state.pulleys[0].t).toBeCloseTo(2, 2);
    expect(moverRect(state.pulleys[0].b).y).toBeCloseTo(2, 2);
  });

  it("a hanging plank tips under weight and levels off when empty", () => {
    const state = room(["############", "#..........#", "#..........#", "#..........#", "#..........#", "#E.........#", "############"], [{ type: "plank", x: 6, y: 3, w: 3, top: 1 }]);
    const h = hero(state, "ember");
    h.x = 7.2;
    h.y = 2.5;
    hold(state, 1);
    expect(h.plank).toBe(0);
    expect(state.planks[0].angle).toBeGreaterThan(0.1);
    h.x = 2;
    h.y = 6;
    h.plank = -1;
    hold(state, 3);
    expect(Math.abs(state.planks[0].angle)).toBeLessThan(0.05);
  });

  it("fans blow heroes upwards", () => {
    const state = room(["########", "#......#", "#......#", "#......#", "#......#", "#E.....#", "########"], [{ type: "fan", x: 1, y: 1, w: 2, h: 5 }]);
    hold(state, 1);
    expect(hero(state, "ember").y).toBeLessThan(3);
  });

  it("stone balls roll down slopes", () => {
    const state = room(["##########", "#........#", "#O.......#", "#\\.......#", "#E\\......#", "##########"]);
    const ball = state.bodies[0];
    const start = ball.x;
    hold(state, 1.5);
    expect(ball.x).toBeGreaterThan(start + 1.5);
  });

  it("the wrong pool kills, the right one is safe", () => {
    const state = room(["########", "#......#", "#E.T...#", "##LW####"]);
    hero(state, "ember").x = 2.5;
    hero(state, "tide").x = 3.5;
    hold(state, 0.5);
    expect(state.lost).toBeNull();
    const swap = room(["########", "#......#", "#T.E...#", "##LW####"]);
    hold(swap, 0.5);
    expect(swap.lost).not.toBeNull();
  });

  it("mirroring swaps slopes and moves objects to the other side", () => {
    const flipped = mirrorLevel({ name: "x", parTime: 1, map: ["#/..", "#\\F7"], objects: [{ type: "button", x: 1, y: 0, c: "red" }] });
    expect(flipped.map).toEqual(["..\\#", "F7/#"]);
    expect(flipped.objects[0]).toMatchObject({ x: 2 });
  });
});
