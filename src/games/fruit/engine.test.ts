import { describe, expect, it } from "vitest";
import { HEIGHT, STRIKES, newGame, step, swipe, throwWave, type FruitState, type SwipePoint } from "./engine";

const half = () => 0.5;

function withFruit(mode: "classic" | "timed", kind: "apple" | "bomb", x = 400, y = 250): FruitState {
  const state = newGame(mode);
  state.flying = [{ id: 1, kind, x, y, vx: 0, vy: 0, angle: 0, spin: 0, r: 27 }];
  return state;
}

const stroke = (x1: number, y1: number, x2: number, y2: number, seconds = 0.05): SwipePoint[] => [
  { x: x1, y: y1, t: 0 },
  { x: x2, y: y2, t: seconds },
];

describe("Fruit Slicer", () => {
  it("throws fruit up from below the screen", () => {
    const state = newGame("classic");
    throwWave(state, half);
    expect(state.flying.length).toBeGreaterThan(0);
    expect(state.flying.every((fruit) => fruit.y > HEIGHT && fruit.vy < 0)).toBe(true);
  });

  it("a fast swipe through a fruit slices it into two halves and scores", () => {
    const state = withFruit("classic", "apple");
    const events = swipe(state, stroke(300, 250, 500, 250));
    expect(events.map((event) => event.kind)).toContain("slice");
    expect(state.flying).toHaveLength(0);
    expect(state.halves).toHaveLength(2);
    expect(state.score).toBe(1);
  });

  it("a slow drag through a fruit does not cut it", () => {
    const state = withFruit("classic", "apple");
    swipe(state, stroke(380, 250, 420, 250, 1));
    expect(state.flying).toHaveLength(1);
  });

  it("three fruit in one swipe earn a combo bonus", () => {
    const state = newGame("classic");
    state.flying = [200, 400, 600].map((x, i) => ({ id: i, kind: "orange" as const, x, y: 250, vx: 0, vy: 0, angle: 0, spin: 0, r: 28 }));
    const events = swipe(state, stroke(100, 250, 700, 250, 0.1));
    expect(events.find((event) => event.kind === "combo")).toMatchObject({ count: 3 });
    expect(state.score).toBe(6);
  });

  it("in Classic, slicing a bomb ends the game", () => {
    const state = withFruit("classic", "bomb");
    swipe(state, stroke(300, 250, 500, 250));
    expect(state.over).toBe(true);
  });

  it("in Timed, a bomb costs ten points instead", () => {
    const state = withFruit("timed", "bomb");
    state.score = 25;
    swipe(state, stroke(300, 250, 500, 250));
    expect(state.over).toBe(false);
    expect(state.score).toBe(15);
  });

  it("in Classic, three fruit dropped unsliced end the game", () => {
    const state = newGame("classic");
    for (let i = 0; i < STRIKES; i += 1) state.flying.push({ id: i, kind: "lemon", x: 400, y: HEIGHT + 60, vx: 0, vy: 50, angle: 0, spin: 0, r: 25 });
    state.nextWave = 99;
    step(state, 0.016, half);
    expect(state.strikes).toBe(STRIKES);
    expect(state.over).toBe(true);
  });

  it("Timed mode ends when the minute is up", () => {
    const state = newGame("timed");
    for (let t = 0; t < 61 && !state.over; t += 0.1) step(state, 0.1, half);
    expect(state.over).toBe(true);
  });
});
