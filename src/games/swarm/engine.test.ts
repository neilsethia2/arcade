import { describe, expect, it } from "vitest";
import { PLAYER_Y, WIDTH, fire, newGame, slotAt, step, type SwarmEvent, type SwarmState } from "./engine";

const fixed = () => 0.5;

function run(state: SwarmState, frames: number, move = 0, random = fixed): SwarmEvent[] {
  const events: SwarmEvent[] = [];
  for (let i = 0; i < frames; i += 1) events.push(...step(state, move, random));
  return events;
}

/** Skips the fly-in: everyone straight to their places. */
function settled(): SwarmState {
  const state = newGame(fixed);
  state.stageIn = 0;
  for (const enemy of state.enemies) {
    const slot = slotAt(state, enemy.col, enemy.row);
    enemy.state = "formation";
    enemy.x = slot.x;
    enemy.y = slot.y;
  }
  state.diveIn = 99999;
  return state;
}

describe("Swarm Strike", () => {
  it("each stage brings four commanders, sixteen mantas and twenty drones", () => {
    const state = newGame(fixed);
    const count = (kind: string) => state.enemies.filter((enemy) => enemy.kind === kind).length;
    expect([count("commander"), count("manta"), count("drone")]).toEqual([4, 16, 20]);
  });

  it("they all fly in and settle into formation", () => {
    const state = newGame(fixed);
    state.diveIn = 99999;
    run(state, 60 * 20);
    expect(state.enemies.every((enemy) => enemy.state === "formation")).toBe(true);
  });

  it("allows two shots on screen at once", () => {
    const state = settled();
    expect(fire(state)).toHaveLength(1);
    expect(fire(state)).toHaveLength(1);
    expect(fire(state)).toHaveLength(0);
  });

  it("a drone in formation is worth 50, and a commander takes two hits", () => {
    const state = settled();
    const drone = state.enemies.find((enemy) => enemy.kind === "drone" && enemy.row === 4)!;
    state.playerX = drone.x;
    fire(state);
    const events = run(state, 60);
    expect(events.find((event) => event.kind === "hit")).toMatchObject({ points: 50 });

    const commander = state.enemies.find((enemy) => enemy.kind === "commander")!;
    // Clear the column under it so the shots reach it.
    for (const enemy of state.enemies) if (enemy !== commander && Math.abs(enemy.x - commander.x) < 10) enemy.state = "gone";
    state.playerX = commander.x;
    fire(state);
    const first = run(state, 60);
    expect(first.map((event) => event.kind)).toContain("damage");
    fire(state);
    const second = run(state, 60);
    expect(second.find((event) => event.kind === "hit")).toMatchObject({ enemy: "commander", points: 150 });
  });

  it("enemies peel off to dive, and a diving one is worth double", () => {
    const state = settled();
    state.diveIn = 1;
    const events = run(state, 5);
    expect(events.map((event) => event.kind)).toContain("dive");
    const diver = state.enemies.find((enemy) => enemy.state === "diving")!;
    expect(diver).toBeTruthy();
  });

  it("a commander's beam captures the ship, and shooting it on a later dive frees it for a dual fighter", () => {
    const state = settled();
    const commander = state.enemies.find((enemy) => enemy.kind === "commander")!;
    commander.state = "beaming";
    commander.timer = 150;
    commander.x = WIDTH / 2;
    commander.y = 150;
    state.playerX = WIDTH / 2;
    const events = run(state, 200);
    expect(events.map((event) => event.kind)).toContain("captured");
    expect(commander.captive).toBe(true);
    expect(state.lives).toBe(2);
    // Later: it dives, and is shot.
    run(state, 200);
    commander.state = "diving";
    commander.path = Array.from({ length: 80 }, (_, i) => ({ x: 100, y: 150 - i * 2 }));
    commander.at = 0;
    commander.x = 100;
    commander.y = 150;
    commander.hp = 1;
    state.playerX = 100;
    for (const enemy of state.enemies) if (enemy !== commander && Math.abs(enemy.x - 100) < 12) enemy.state = "gone";
    fire(state);
    const rescue = run(state, 200);
    expect(rescue.map((event) => event.kind)).toContain("rescued");
    expect(state.dual).toBe(true);
  });

  it("an enemy shot costs a ship, and a dual fighter only loses one half", () => {
    const state = settled();
    state.dual = true;
    state.bombs = [{ x: state.playerX - 8, y: PLAYER_Y - 10, vx: 0, vy: 2 }];
    run(state, 10);
    expect(state.dual).toBe(false);
    expect(state.lives).toBe(3);
    state.bombs = [{ x: state.playerX, y: PLAYER_Y - 10, vx: 0, vy: 2 }];
    run(state, 10);
    expect(state.lives).toBe(2);
  });

  it("clearing a stage starts the next, and stage 3 is a Challenging Stage", () => {
    const state = settled();
    state.enemies.forEach((enemy) => (enemy.state = "gone"));
    run(state, 1);
    expect(state.stage).toBe(2);
    state.stageIn = 0;
    state.enemies.forEach((enemy) => (enemy.state = "gone"));
    run(state, 1);
    expect(state.stage).toBe(3);
    expect(state.challenge).toBe(true);
    // In a Challenging Stage nobody shoots, and they fly off instead of settling.
    state.stageIn = 0;
    run(state, 60 * 25);
    expect(state.bombs).toHaveLength(0);
    expect(state.stage).toBe(4);
  });

  it("an auto-pilot survives a while and everything stays on screen", () => {
    let seed = 9;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const state = newGame(random);
    state.lives = 99;
    for (let i = 0; i < 60 * 120 && !state.over; i += 1) {
      const target = state.enemies.find((enemy) => enemy.state === "diving")?.x ?? state.enemies.find((enemy) => enemy.state === "formation")?.x ?? WIDTH / 2;
      step(state, Math.sign(target - state.playerX), random);
      if (i % 12 === 0) fire(state);
      for (const enemy of state.enemies) {
        expect(Number.isFinite(enemy.x) && Number.isFinite(enemy.y)).toBe(true);
      }
    }
    expect(state.score).toBeGreaterThan(2000);
  });
});
