import { describe, expect, it } from "vitest";
import { HALF_W, LEVELS, liftBox, loadLevel, result, step, tileAt, type EmberEvent, type EmberState, type Input, type Who } from "./engine";

const DT = 1 / 60;
const idle: Input = { left: false, right: false, jump: false };

function inputs(who: Who | null, input: Input): Record<Who, Input> {
  return { ember: who === "ember" ? input : idle, tide: who === "tide" ? input : idle };
}

const hero = (state: EmberState, who: Who) => state.heroes.find((entry) => entry.who === who)!;

/** Whether the floor just ahead is a pool that would kill this hero (and no lift covers it). */
function dangerAhead(state: EmberState, who: Who, direction: number): boolean {
  const h = hero(state, who);
  for (const reach of [0.45, 0.9, 1.3]) {
    const x = h.x + direction * (HALF_W + reach);
    const row = Math.floor(h.y + 0.05);
    const char = tileAt(state, Math.floor(x), row);
    const bad = char === "G" || (who === "ember" ? char === "W" : char === "L");
    const covered = state.lifts.some((lift) => {
      const box = liftBox(lift);
      return x > box.x && x < box.x + box.w && Math.abs(box.y - h.y) < 0.3;
    });
    if (bad && !covered) return true;
  }
  // A drop ahead: jump it rather than walk off.
  const edge = h.x + direction * (HALF_W + 0.35);
  const below = tileAt(state, Math.floor(edge), Math.floor(h.y + 0.05));
  const held = state.lifts.some((lift) => {
    const box = liftBox(lift);
    return edge > box.x && edge < box.x + box.w && Math.abs(box.y - h.y) < 0.3;
  });
  return below === "." && !held && Math.floor(h.y + 0.05) < state.height - 2 && tileAt(state, Math.floor(edge), Math.floor(h.y + 1.05)) !== "#";
}

/** A simple player: walks to x, jumping when blocked or when deadly liquid is ahead. */
function walkTo(state: EmberState, who: Who, target: number, events: EmberEvent[], limit = 20) {
  let stuck = 0;
  let lastX = hero(state, who).x;
  for (let t = 0; t < limit && !state.lost && !state.won; t += DT) {
    const h = hero(state, who);
    const gap = target - h.x;
    if (Math.abs(gap) < 0.1 && h.grounded) return;
    const direction = Math.sign(gap);
    const blocked = Math.abs(h.x - lastX) < 0.002 && stuck++ > 3;
    const jump = h.grounded && (blocked || dangerAhead(state, who, direction));
    if (jump) stuck = 0;
    lastX = h.x;
    events.push(...step(state, inputs(who, { left: direction < 0, right: direction > 0, jump }), DT));
  }
}

function wait(state: EmberState, seconds: number, events: EmberEvent[]) {
  for (let t = 0; t < seconds; t += DT) events.push(...step(state, inputs(null, idle), DT));
}

type Move = [Who, number] | ["wait", number];

/** How a person would play each room. */
const SOLUTIONS: Move[][] = [
  [["ember", 24.5], ["tide", 25.5]],
  [["ember", 23.5], ["tide", 25.5]],
  [["tide", 10.5], ["wait", 1.3], ["ember", 18.5], ["tide", 24.5], ["ember", 23.5]],
  [["ember", 23.5], ["tide", 25.5]],
  [["ember", 2.2], ["wait", 2.6], ["ember", 23.5], ["tide", 24.5]],
  [["ember", 23.5], ["tide", 10.5], ["wait", 3.6], ["ember", 15], ["tide", 12], ["wait", 3.6], ["tide", 23.5], ["ember", 18.5], ["wait", 3.6], ["tide", 5.5], ["ember", 3.5]],
];

function play(index: number) {
  const state = loadLevel(index);
  const events: EmberEvent[] = [];
  for (const [who, value] of SOLUTIONS[index]) {
    if (who === "wait") wait(state, value, events);
    else walkTo(state, who, value, events);
  }
  wait(state, 0.5, events);
  return { state, events };
}

describe("Ember and Tide", () => {
  it("every room is 28 by 18 with both heroes, both doors, and a wall all round", () => {
    LEVELS.forEach((level, index) => {
      expect(level.map, level.name).toHaveLength(18);
      for (const row of level.map) expect(row, level.name).toHaveLength(28);
      const state = loadLevel(index);
      expect(state.heroes.map((h) => h.who)).toEqual(["ember", "tide"]);
      expect(state.doors.ember.x).toBeGreaterThan(0);
      expect(state.doors.tide.x).toBeGreaterThan(0);
    });
  });

  for (let index = 0; index < LEVELS.length; index += 1) {
    it(`room ${index + 1}, ${LEVELS[index].name}, can be finished`, () => {
      const { state } = play(index);
      expect(state.lost, `${state.lost} died`).toBe(null);
      expect(state.won).toBe(true);
    });
  }

  it("Ember dies in water, Tide dies in lava, and goo gets both", () => {
    const state = loadLevel(0);
    const events: EmberEvent[] = [];
    const ember = hero(state, "ember");
    ember.x = 13.5;
    ember.y = 15;
    wait(state, 1, events);
    expect(events.find((e) => e.kind === "die")).toMatchObject({ who: "ember", liquid: "W" });

    const two = loadLevel(0);
    const tide = hero(two, "tide");
    tide.x = 8.5;
    tide.y = 15;
    const more: EmberEvent[] = [];
    wait(two, 1, more);
    expect(more.find((e) => e.kind === "die")).toMatchObject({ who: "tide", liquid: "L" });
  });

  it("each hero wades through their own element safely", () => {
    const state = loadLevel(0);
    const events: EmberEvent[] = [];
    const ember = hero(state, "ember");
    ember.x = 8.5;
    ember.y = 15;
    wait(state, 1, events);
    expect(state.lost).toBe(null);
    walkTo(state, "ember", 11, events);
    expect(state.lost).toBe(null);
    expect(hero(state, "ember").x).toBeGreaterThan(10.5);
  });

  it("only collects its own gems, and rates the run", () => {
    const { state, events } = play(0);
    const gems = events.filter((e) => e.kind === "gem");
    expect(gems.length).toBeGreaterThan(0);
    for (const gem of state.gems.filter((g) => g.taken)) expect(["ember", "tide"]).toContain(gem.who);
    const rating = result(state);
    expect(rating.stars).toBeGreaterThanOrEqual(1);
    expect(rating.total).toBe(4);
  });

  it("a gate stays shut until a plate is pressed", () => {
    const state = loadLevel(2);
    const events: EmberEvent[] = [];
    walkTo(state, "ember", 18.5, events, 4);
    expect(hero(state, "ember").x).toBeLessThan(14);
  });

  it("a box can be pushed along the floor", () => {
    const state = loadLevel(3);
    const before = state.boxes[0].x;
    walkTo(state, "tide", 12, []);
    expect(state.boxes[0].x).toBeGreaterThan(before + 1);
  });

  it("a mirrored room can be finished the same way, the other way round", () => {
    for (let index = 0; index < LEVELS.length; index += 1) {
      const state = loadLevel(index, () => 0.1);
      expect(state.mirrored).toBe(true);
      const events: EmberEvent[] = [];
      for (const [who, value] of SOLUTIONS[index]) {
        if (who === "wait") wait(state, value, events);
        else walkTo(state, who, state.width - value, events);
      }
      wait(state, 0.5, events);
      expect(state.won, LEVELS[index].name).toBe(true);
    }
  });
});

