import { describe, expect, it } from "vitest";
import { HOP_TIME, TURTLE_CYCLE, ZONES, ensureRows, hop, newGame, step, turtleDepth, type HopperState, type Row } from "./engine";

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

  it("passes through different zones, each with its own mix, and lots of row varieties", () => {
    let seed = 5;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const state = newGame(random);
    const zones = new Set<string>();
    const varieties = new Set<string>();
    for (let z = 0; z < 400; z += 20) {
      state.z = z;
      ensureRows(state, random);
      for (const row of state.rows.values()) {
        if (row.zone) zones.add(row.zone);
        if (row.kind !== "grass") varieties.add(`${row.kind}-${row.variant}`);
      }
    }
    expect(zones.size).toBe(ZONES.length);
    for (const variety of ["road-cars", "road-trucks", "road-racers", "road-highway", "river-logs", "river-pads", "river-turtles", "river-floes", "rail-single", "rail-double"]) expect(varieties).toContain(variety);
  });

  it("lily pads stay still, and you can stand on one", () => {
    const state = newGame(fixed);
    place(state, { kind: "river", speed: 0, variant: "pads", movers: [{ x: -0.5, length: 1, colour: 0, type: "pad" }] });
    hop(state, "up");
    settle(state);
    for (let t = 0; t < 2; t += 1 / 60) step(state, 1 / 60, fixed);
    expect(state.dead).toBe("");
    expect(state.x).toBe(0);
  });

  it("a turtle that dives under takes you down with it", () => {
    const turtle = { x: -1, length: 3, colour: 0, type: "turtle" as const, phase: 0 };
    expect(turtleDepth(turtle, 0)).toBe(0);
    expect(turtleDepth(turtle, 4.6)).toBe(1);
    const state = newGame(fixed);
    state.time = 3.0;
    place(state, { kind: "river", speed: 0.0001, variant: "turtles", movers: [turtle] });
    hop(state, "up");
    settle(state);
    expect(state.dead).toBe("");
    for (let t = 0; t < TURTLE_CYCLE && !state.dead; t += 1 / 60) {
      step(state, 1 / 60, fixed);
      state.idle = 0;
      state.scroll = state.z;
    }
    expect(state.dead).toBe("water");
  });

  it("on a double line, a second train follows soon after the first", () => {
    const state = newGame(fixed);
    place(state, { kind: "rail", speed: 26, variant: "double", trainIn: 0.01 }, 5);
    const trains: number[] = [];
    for (let t = 0; t < 6; t += 1 / 60) {
      if (step(state, 1 / 60, fixed).some((event) => event.kind === "train")) trains.push(t);
      state.idle = 0;
      state.scroll = 0;
    }
    expect(trains.length).toBeGreaterThanOrEqual(2);
    expect(trains[1] - trains[0]).toBeLessThan(4);
  });
});

