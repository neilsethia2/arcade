import { describe, expect, it } from "vitest";
import { BLOCK, CITY, GRID, MAX_SPEED, START_TIME, gradeFor, newGame, route, speedOf, step, type CabState, type DriveInput } from "./engine";

const NONE: DriveInput = { throttle: 0, steer: 0, handbrake: false };
const GAS: DriveInput = { throttle: 1, steer: 0, handbrake: false };

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Puts the taxi on an empty stretch of street facing south, with no traffic. */
function quietStreet(state: CabState) {
  state.traffic = [];
  state.ramps = [];
  const taxi = state.taxi;
  taxi.x = 3 * BLOCK - 4;
  taxi.z = 2 * BLOCK + 10;
  taxi.heading = 0;
  taxi.vx = 0;
  taxi.vz = 0;
  taxi.y = 0;
  taxi.air = false;
}

describe("Rush Hour Cab", () => {
  it("lays out a different city each game, with ten landmarks in separate blocks", () => {
    const a = newGame();
    const b = newGame();
    expect(a.landmarks).toHaveLength(10);
    expect(new Set(a.landmarks.map((l) => `${l.block.i},${l.block.j}`)).size).toBe(10);
    expect(new Set(a.landmarks.map((l) => l.name)).size).toBe(10);
    const shape = (s: CabState) => s.blocks.map((block) => block.kind[0] + block.buildings.length).join("") + s.landmarks.map((l) => l.name).join();
    expect(shape(a)).not.toBe(shape(b));
    expect(a.passengers.length).toBeGreaterThan(8);
    expect(a.ramps.length).toBeGreaterThanOrEqual(5);
  });

  it("accelerates up to a top speed and turns with the wheels", () => {
    const state = newGame(seeded(3));
    quietStreet(state);
    for (let i = 0; i < 60; i += 1) step(state, GAS);
    expect(state.taxi.vz).toBeGreaterThan(15);
    const heading = state.taxi.heading;
    for (let i = 0; i < 20; i += 1) step(state, { throttle: 1, steer: 1, handbrake: false });
    // Turning right from facing +z turns towards -x.
    expect(state.taxi.heading).toBeLessThan(heading);
    const fast = newGame(seeded(4));
    fast.traffic = [];
    fast.ramps = [];
    fast.taxi.x = -4;
    fast.taxi.z = 0;
    fast.taxi.heading = 0;
    for (let i = 0; i < 60 * 12; i += 1) step(fast, GAS);
    expect(speedOf(fast.taxi)).toBeLessThan(MAX_SPEED * 1.1);
  });

  it("can't drive through a building", () => {
    const state = newGame(seeded(5));
    quietStreet(state);
    // Point the taxi straight at a block full of buildings.
    const block = state.blocks.find((b) => b.kind === "city" && b.buildings.length)!;
    const building = block.buildings[0];
    const taxi = state.taxi;
    taxi.x = building.x0 - 10;
    taxi.z = (building.z0 + building.z1) / 2;
    taxi.heading = Math.PI / 2;
    let crashed = false;
    for (let i = 0; i < 120; i += 1) if (step(state, GAS).some((e) => e.kind === "crash")) crashed = true;
    expect(taxi.x).toBeLessThan(building.x0);
    expect(crashed).toBe(true);
  });

  it("picks up a passenger when stopped beside them, and pays the fare at their landmark", () => {
    const state = newGame(seeded(6));
    quietStreet(state);
    const passenger = state.passengers[0];
    state.taxi.x = passenger.x;
    state.taxi.z = passenger.z;
    const events = step(state, NONE);
    expect(events.some((e) => e.kind === "pickup")).toBe(true);
    expect(state.ride?.passenger).toBe(passenger);
    expect(state.passengers).not.toContain(passenger);
    const spot = state.landmarks[passenger.dest].spot;
    state.taxi.x = spot.x;
    state.taxi.z = spot.z;
    const clock = state.clock;
    const drop = step(state, NONE).find((e) => e.kind === "drop");
    expect(drop && drop.kind === "drop" && drop.rating).toBe("speedy");
    expect(state.money).toBeGreaterThan(3);
    expect(state.clock).toBeGreaterThan(clock + 5);
    expect(state.ride).toBeNull();
  });

  it("the passenger gives up if their time runs out", () => {
    const state = newGame(seeded(7));
    quietStreet(state);
    const passenger = state.passengers[0];
    state.taxi.x = passenger.x;
    state.taxi.z = passenger.z;
    step(state, NONE);
    state.ride!.left = 0.01;
    state.clock = 100;
    state.taxi.x = 3 * BLOCK - 4;
    state.taxi.z = 2 * BLOCK + 10;
    const events = step(state, NONE);
    expect(events.some((e) => e.kind === "timeout")).toBe(true);
    expect(state.ride).toBeNull();
  });

  it("launches off a ramp and tips for big air with a passenger aboard", () => {
    const state = newGame(seeded(8));
    quietStreet(state);
    state.ramps = [{ x: 3 * BLOCK, z: 2 * BLOCK + 30, dir: 0, length: 9, width: 5, height: 1.8 }];
    const taxi = state.taxi;
    taxi.x = 3 * BLOCK;
    taxi.z = 2 * BLOCK + 2;
    taxi.vz = 28;
    state.ride = { passenger: state.passengers[0], left: 60, limit: 60, fare: 10, distance: 300, tips: 0 };
    state.passengers = state.passengers.slice(1);
    let launched = false;
    let tipped = false;
    for (let i = 0; i < 180; i += 1) {
      const events = step(state, GAS);
      if (events.some((e) => e.kind === "launch")) launched = true;
      if (events.some((e) => e.kind === "tip" && e.reason === "air")) tipped = true;
    }
    expect(launched).toBe(true);
    expect(tipped).toBe(true);
    expect(state.money).toBeGreaterThan(0);
  });

  it("tips for a near miss past traffic", () => {
    const state = newGame(seeded(9));
    quietStreet(state);
    state.ride = { passenger: state.passengers[0], left: 60, limit: 60, fare: 10, distance: 300, tips: 0 };
    const taxi = state.taxi;
    taxi.vz = 26;
    // A car coming the other way in the next lane.
    state.traffic = [{ id: 1, kind: "sedan", colour: "#fff", x: taxi.x + 4.6, z: taxi.z + 30, heading: Math.PI, speed: 12, cruise: 12, from: [3, 3], to: [3, 2], stun: 0, lastMiss: -10, lastBump: -10 }];
    let tipped = false;
    for (let i = 0; i < 90; i += 1) if (step(state, GAS).some((e) => e.kind === "tip" && e.reason === "miss")) tipped = true;
    expect(tipped).toBe(true);
  });

  it("the route arrow points along the streets, not through buildings", () => {
    // From the middle of a north-south street to a point on the next street east: head for a corner first.
    const from = { x: 2 * BLOCK, z: 2 * BLOCK + 32 };
    const to = { x: 3 * BLOCK, z: 2 * BLOCK + 32 };
    const result = route(from, to);
    expect(result.length).toBeCloseTo(32 + BLOCK + 32, 0);
    expect(result.next.x).toBe(2 * BLOCK);
    expect([2 * BLOCK, 3 * BLOCK]).toContain(result.next.z);
    // On the same street: straight there.
    const same = route(from, { x: 2 * BLOCK, z: 2 * BLOCK + 50 });
    expect(same.next).toEqual({ x: 2 * BLOCK, z: 2 * BLOCK + 50 });
  });

  it("ends when the clock runs out", () => {
    const state = newGame(seeded(10));
    expect(state.clock).toBe(START_TIME);
    state.clock = 0.02;
    const events = [...step(state, NONE), ...step(state, NONE)];
    expect(events.some((e) => e.kind === "over")).toBe(true);
    expect(state.over).toBe(true);
  });

  it("traffic keeps to the streets", () => {
    const state = newGame(seeded(11));
    for (let i = 0; i < 60 * 20; i += 1) step(state, NONE);
    for (const car of state.traffic) {
      const offX = Math.abs(car.x - Math.round(car.x / BLOCK) * BLOCK);
      const offZ = Math.abs(car.z - Math.round(car.z / BLOCK) * BLOCK);
      expect(Math.min(offX, offZ)).toBeLessThan(8);
      expect(car.x).toBeGreaterThan(-10);
      expect(car.x).toBeLessThan(CITY + 10);
    }
    expect(GRID).toBe(8);
  });

  it("grades the day's takings", () => {
    expect(gradeFor(500)).toBe("S");
    expect(gradeFor(100)).toBe("C");
    expect(gradeFor(0)).toBe("E");
  });
});
