import { describe, expect, it } from "vitest";
import { ARENA, START_LENGTH, bodyPoints, leaders, newGame, player, step, type NoodleEvent, type NoodleState } from "./engine";

const DT = 1 / 60;

function seeded(seed: number) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

/** Just the player, alone, for controlled checks. */
function alone(): NoodleState {
  const state = newGame(seeded(3));
  state.worms = [player(state)];
  state.pellets = [];
  return state;
}

function run(state: NoodleState, seconds: number, steer: number | null = null, boost = false, random = seeded(5)): NoodleEvent[] {
  const events: NoodleEvent[] = [];
  for (let t = 0; t < seconds; t += DT) events.push(...step(state, steer, boost, DT, random));
  return events;
}

describe("Noodle Arena", () => {
  it("starts with the player and fourteen computer noodles, and plenty of food", () => {
    const state = newGame(seeded(1));
    expect(state.worms).toHaveLength(15);
    expect(state.worms.filter((worm) => worm.player)).toHaveLength(1);
    expect(state.pellets.length).toBeGreaterThan(500);
    expect(new Set(state.worms.map((worm) => worm.skill.toFixed(3))).size).toBeGreaterThan(10);
  });

  it("eating pellets makes you longer", () => {
    const state = alone();
    const you = player(state);
    state.pellets = Array.from({ length: 10 }, (_, i) => ({ x: you.head.x + Math.cos(you.angle) * (20 + i * 10), y: you.head.y + Math.sin(you.angle) * (20 + i * 10), value: 3, colour: "#fff" }));
    const events = run(state, 1);
    // The arena tops the food back up; count what the player ate.
    expect(events.filter((e) => e.kind === "eat").length).toBeGreaterThanOrEqual(10);
    expect(you.length).toBeGreaterThan(START_LENGTH + 40);
  });

  it("the body follows the head's path and is as long as the noodle", () => {
    const state = alone();
    run(state, 2, Math.PI / 2);
    const you = player(state);
    const points = bodyPoints(you);
    expect(points.length).toBeGreaterThan(START_LENGTH / 8);
    const last = points[points.length - 1];
    expect(Math.hypot(last.x - you.head.x, last.y - you.head.y)).toBeLessThanOrEqual(you.length + 1);
  });

  it("boosting is faster but costs length", () => {
    const slow = alone();
    player(slow).length = 200;
    const fast = alone();
    player(fast).length = 200;
    const start = { ...player(slow).head };
    run(slow, 1, null, false);
    const ate = run(fast, 1, null, true).reduce((sum, e) => sum + (e.kind === "eat" ? e.value * 1.6 : 0), 0);
    const distance = (state: NoodleState) => Math.hypot(player(state).head.x - start.x, player(state).head.y - start.y);
    expect(distance(fast)).toBeGreaterThan(distance(slow) * 1.5);
    expect(player(fast).length - ate).toBeLessThan(200 - 10);
  });

  it("running your head into another noodle's body puts you out", () => {
    const state = newGame(seeded(2));
    const you = player(state);
    const other = state.worms.find((worm) => !worm.player)!;
    state.worms = [you, other];
    // Lay the other noodle across the player's path.
    other.trail = Array.from({ length: 80 }, (_, i) => ({ x: 60, y: -200 + i * 5 }));
    other.head = { ...other.trail[0] };
    other.length = 380;
    other.skill = 0;
    you.angle = 0;
    const events = run(state, 2, 0);
    expect(events.find((e) => e.kind === "out")).toMatchObject({ by: other.name });
    expect(state.over).toBe(true);
  });

  it("a noodle that runs into yours bursts into pellets", () => {
    const state = newGame(seeded(4));
    const you = player(state);
    const other = state.worms.find((worm) => !worm.player)!;
    state.worms = [you, other];
    you.trail = Array.from({ length: 80 }, (_, i) => ({ x: 0, y: -200 + i * 5 }));
    you.head = { ...you.trail[0] };
    you.length = 380;
    other.head = { x: -80, y: 0 };
    other.trail = [{ ...other.head }, { x: -90, y: 0 }];
    other.angle = 0;
    other.skill = 0;
    other.goal = { x: 200, y: 0 };
    other.think = 99;
    const before = state.pellets.length;
    const events = run(state, 1, Math.PI / 2);
    expect(events.find((e) => e.kind === "burst")).toMatchObject({ byPlayer: true });
    expect(state.pellets.length).toBeGreaterThanOrEqual(before);
  });

  it("the edge of the arena is deadly", () => {
    const state = alone();
    player(state).head = { x: ARENA - 40, y: 0 };
    player(state).angle = 0;
    const events = run(state, 1, 0);
    expect(events.find((e) => e.kind === "out")).toMatchObject({ by: "the edge of the arena" });
  });

  it("a minute of play with everyone moving: noodles burst, new ones join, and the leaderboard stays sorted", () => {
    const random = seeded(11);
    const state = newGame(random);
    const you = player(state);
    let bursts = 0;
    for (let t = 0; t < 60 && !state.over; t += DT) {
      // The player circles gently near the middle.
      const steer = Math.atan2(-you.head.y, -you.head.x) + 1.2;
      for (const event of step(state, steer, false, DT, random)) if (event.kind === "burst") bursts += 1;
    }
    expect(bursts).toBeGreaterThan(0);
    const board = leaders(state);
    for (let i = 1; i < board.length; i += 1) expect(board[i - 1].length).toBeGreaterThanOrEqual(board[i].length);
    for (const worm of state.worms) expect(Number.isFinite(worm.head.x)).toBe(true);
  }, 60_000);
});
