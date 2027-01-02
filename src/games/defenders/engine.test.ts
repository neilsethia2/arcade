import { describe, expect, it } from "vitest";
import { CANNON_Y, COLUMNS, FORMATIONS, MYSTERY_TABLE, ROWS, ROW_POINTS, SHIELD_W, SHIELD_XS, SHIELD_Y, WIDTH, alienBox, fire, newGame, setUpWave, step, type DefendersEvent } from "./engine";

const fixed = () => 0.5;

function run(state: ReturnType<typeof newGame>, frames: number, move = 0): DefendersEvent[] {
  const events: DefendersEvent[] = [];
  for (let i = 0; i < frames; i += 1) events.push(...step(state, move, fixed));
  return events;
}

describe("Sky Defenders", () => {
  it("starts with five rows of eleven aliens, three lives and four shields", () => {
    const state = newGame(fixed);
    expect(state.aliens).toHaveLength(ROWS * COLUMNS);
    expect(state.lives).toBe(3);
    expect(state.shields).toHaveLength(4);
  });

  it("scores 30 for the top row, 20 for the next two and 10 for the bottom two", () => {
    expect(ROW_POINTS).toEqual([30, 20, 20, 10, 10]);
  });

  it("allows only one shot on screen at a time", () => {
    const state = newGame(fixed);
    expect(fire(state)).toHaveLength(1);
    expect(fire(state)).toHaveLength(0);
  });

  it("a shot that reaches an alien destroys it and scores", () => {
    const state = newGame(fixed);
    state.bombIn = 9999;
    const target = state.aliens.find((alien) => alien.row === 4 && alien.col === 5)!;
    const box = alienBox(state, target);
    state.cannonX = box.x + 6;
    // Clear the shield in the way.
    state.shields.forEach((grid) => grid.fill(0));
    fire(state);
    const events = run(state, 60);
    const hit = events.find((event) => event.kind === "alien");
    expect(hit).toBeTruthy();
    expect(state.score).toBeGreaterThanOrEqual(10);
  });

  it("marches faster as aliens are destroyed", () => {
    const full = newGame(fixed);
    full.stepIn = 1;
    step(full, 0, fixed);
    const fullGap = full.stepIn;
    const few = newGame(fixed);
    few.aliens.forEach((alien, i) => (alien.alive = i < 3));
    few.stepIn = 1;
    step(few, 0, fixed);
    expect(few.stepIn).toBeLessThan(fullGap / 5);
  });

  it("steps down and turns round at the edge", () => {
    const state = newGame(fixed);
    const y = state.fy;
    for (let i = 0; i < 4000 && state.fy === y; i += 1) step(state, 0, fixed);
    expect(state.fy).toBe(y + 8);
    expect(state.direction).toBe(-1);
  });

  it("bombs wear holes in the shields", () => {
    const state = newGame(fixed);
    const before = state.shields[0].reduce((sum, value) => sum + value, 0);
    state.bombs = [{ x: SHIELD_XS[0] + SHIELD_W / 2, y: SHIELD_Y - 6, kind: 0, speed: 1 }];
    state.bombIn = 9999;
    run(state, 20);
    expect(state.shields[0].reduce((sum, value) => sum + value, 0)).toBeLessThan(before);
  });

  it("a bomb on the cannon costs a life", () => {
    const state = newGame(fixed);
    state.bombIn = 9999;
    state.bombs = [{ x: state.cannonX, y: CANNON_Y - 10, kind: 1, speed: 1 }];
    const events = run(state, 20);
    expect(events.map((event) => event.kind)).toContain("cannonHit");
    expect(state.lives).toBe(2);
  });

  it("the mystery ship's value follows the shot count", () => {
    const state = newGame(fixed);
    state.mystery = { x: WIDTH / 2, dir: 1 };
    state.shotsFired = 8;
    state.cannonX = WIDTH / 2;
    state.shot = { x: WIDTH / 2, y: 50 };
    const events = run(state, 5);
    expect(events.find((event) => event.kind === "mystery")).toMatchObject({ points: MYSTERY_TABLE[7] });
  });

  it("the game ends if the aliens reach the ground", () => {
    const state = newGame(fixed);
    state.fy = CANNON_Y - 4 * 16 - 8;
    state.bombIn = 9999;
    run(state, 400);
    expect(state.over).toBe(true);
  });

  it("a cleared wave brings a new one, a little lower", () => {
    const state = newGame(fixed);
    state.aliens.forEach((alien) => (alien.alive = false));
    const events = run(state, 1);
    expect(events.map((event) => event.kind)).toContain("wave");
    expect(state.fy).toBeGreaterThan(64);
  });

  it("waves after the first get a random formation and a twist, two twists from wave 5", () => {
    let seed = 3;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const state = newGame(random);
    expect(state.formation).toBe("Classic");
    const seen = new Set<string>();
    for (let wave = 2; wave <= 12; wave += 1) {
      state.wave = wave;
      const before = state.formation;
      setUpWave(state, random);
      expect(state.formation).not.toBe(before);
      expect(state.twists).toHaveLength(wave >= 5 ? 2 : 1);
      expect(state.aliens.filter((alien) => alien.alive).length).toBeGreaterThanOrEqual(20);
      seen.add(state.formation);
    }
    expect(seen.size).toBeGreaterThanOrEqual(5);
    expect(FORMATIONS.length).toBeGreaterThanOrEqual(8);
  });

  it("an armoured alien takes two hits", () => {
    const state = newGame(fixed);
    state.wave = 2;
    setUpWave(state, fixed);
    state.twists = ["armour"];
    state.aliens.forEach((alien) => (alien.hp = alien.row <= 1 ? 2 : 1));
    state.shields.forEach((grid) => grid.fill(0));
    state.bombIn = 9999;
    const target = state.aliens.find((alien) => alien.row === 0 && alien.alive)!;
    state.aliens.forEach((alien) => (alien.alive = alien === target));
    state.aliens.push({ ...target, col: 99, alive: true });
    const box = alienBox(state, target);
    state.stepIn = 9999;
    state.cannonX = box.x + 6;
    fire(state);
    const first = run(state, 60);
    expect(first.map((event) => event.kind)).toContain("armour");
    expect(target.alive).toBe(true);
    fire(state);
    run(state, 60);
    expect(target.alive).toBe(false);
  });

  it("each wave rebuilds the shields, except a No shields wave", () => {
    const state = newGame(fixed);
    state.shields[0].fill(0);
    state.wave = 2;
    setUpWave(state, fixed);
    expect(state.shields[0].reduce((sum, value) => sum + value, 0)).toBeGreaterThan(100);
    for (let seed = 1; seed < 500; seed += 1) {
      let value = seed;
      const random = () => ((value = (value * 16807) % 2147483647) / 2147483647);
      state.wave = 6;
      setUpWave(state, random);
      if (state.twists.includes("bare")) {
        expect(state.shields.every((grid) => grid.every((cell) => cell === 0))).toBe(true);
        return;
      }
    }
    throw new Error("No shields never came up");
  });
});

