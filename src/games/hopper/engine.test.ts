import { describe, expect, it } from "vitest";
import { HOP_TIME, hop, newGame, step, type HopperState, type Row } from "./engine";

const fixed = () => 0.37;

function settle(state: HopperState) {
  for (let t = 0; t < HOP_TIME + 0.05; t += 1 / 60) step(state, 1 / 60, fixed);
}

function place(state: HopperState, row: Partial<Row> & { kind: Row["kind"] }, z = 1) {
  state.rows.set(z, { z, speed: 0, movers: [], trees: [], coin: null, trainIn: 99, warning: false, ...row });
}

describe("Road Hopper", () => {
  it("hops forward one row and scores the furthest row reached", () => {
    const state = newGame(fixed);
    hop(state, "up");
    settle(state);
    expect(state.z).toBe(1);
    expect(state.best).toBe(1);
  });

  it("can't hop into a tree", () => {
    const state = newGame(fixed);
    place(state, { kind: "grass", trees: [0] });
    hop(state, "up");
    expect(state.z).toBe(0);
  });

  it("a car in your lane runs you over", () => {
    const state = newGame(fixed);
    place(state, { kind: "road", speed: 2, movers: [{ x: -0.5, length: 1, colour: 0 }] });
    hop(state, "up");
    settle(state);
    expect(state.dead).toBe("car");
  });

  it("landing in the river with no log drowns you; on a log you ride it", () => {
    const wet = newGame(fixed);
    place(wet, { kind: "river", speed: 1, movers: [{ x: 3, length: 2, colour: 0 }] });
    hop(wet, "up");
    settle(wet);
    expect(wet.dead).toBe("water");

    const dry = newGame(fixed);
    place(dry, { kind: "river", speed: 1, movers: [{ x: -1, length: 3, colour: 0 }] });
    hop(dry, "up");
    settle(dry);
    expect(dry.dead).toBe("");
    const before = dry.x;
    for (let i = 0; i < 30; i += 1) step(dry, 1 / 60, fixed);
    expect(dry.x).toBeGreaterThan(before);
  });

  it("a log carrying you off the edge is fatal", () => {
    const state = newGame(fixed);
    place(state, { kind: "river", speed: 3, movers: [{ x: -1, length: 30, colour: 0 }] });
    hop(state, "up");
    for (let i = 0; i < 180 && !state.dead; i += 1) step(state, 1 / 60, fixed);
    expect(state.dead).toBe("drift");
  });

  it("trains come after a warning light", () => {
    const state = newGame(fixed);
    place(state, { kind: "rail", speed: 26, trainIn: 1.5 });
    const kinds: string[] = [];
    for (let i = 0; i < 120; i += 1) kinds.push(...step(state, 1 / 60, fixed).map((event) => event.kind));
    expect(kinds.indexOf("warning")).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf("train")).toBeGreaterThan(kinds.indexOf("warning"));
  });

  it("standing still too long brings the hawk", () => {
    const state = newGame(fixed);
    for (let i = 0; i < 60 * 12 && !state.dead; i += 1) step(state, 1 / 60, fixed);
    expect(state.dead).toBe("hawk");
  });

  it("keeps building the strip ahead, with roads, rivers and railways mixed in", () => {
    const state = newGame(Math.random);
    const kinds = new Set<string>();
    for (let z = 1; z < 200; z += 1) {
      state.z = z;
      state.dead = "";
      state.scroll = z;
      step(state, 0.001);
      const row = state.rows.get(z + 20);
      if (row) kinds.add(row.kind);
    }
    expect([...kinds].sort()).toEqual(["grass", "rail", "river", "road"]);
  });
});
