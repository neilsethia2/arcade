import { describe, expect, it } from "vitest";
import { ADVENTURE, HOLES, MAX_STROKES, bridgeOffset, inside, newRound, nextHole, shoot, startHole, step, totals, wet, type GolfEvent, type GolfState } from "./engine";

function roll(state: GolfState, seconds = 12): GolfEvent[] {
  const events: GolfEvent[] = [];
  for (let t = 0; t < seconds && state.moving; t += 1 / 60) events.push(...step(state, 1 / 60));
  return events;
}

function copy(state: GolfState): GolfState {
  return { ...state, ball: { ...state.ball }, safe: { ...state.safe }, card: state.card.slice() };
}

/** How far each spot on a hole is from the cup going round the walls (a 0.5-unit grid, searched outwards from the cup). */
const pathCache = new Map<object, (p: { x: number; y: number }) => number>();
function pathDistance(state: GolfState): (p: { x: number; y: number }) => number {
  const hole = state.course[state.hole];
  const found = pathCache.get(hole);
  if (found) return found;
  const size = 0.5;
  const open = (x: number, y: number) => {
    const point = { x: (x + 0.5) * size, y: (y + 0.5) * size };
    return inside(point, hole.outline) && !hole.islands.some((island) => inside(point, island));
  };
  const dist = new Map<string, number>();
  const start = [Math.floor(hole.cup.x / size), Math.floor(hole.cup.y / size)];
  const queue = [start];
  dist.set(start.join(","), 0);
  while (queue.length) {
    const [x, y] = queue.shift()!;
    const d = dist.get(`${x},${y}`)!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${x + dx},${y + dy}`;
      if (dist.has(key) || !open(x + dx, y + dy) || x + dx < -1 || y + dy < -1 || x + dx > 80 || y + dy > 80) continue;
      dist.set(key, d + size);
      queue.push([x + dx, y + dy]);
    }
  }
  const lookup = (p: { x: number; y: number }) => dist.get(`${Math.floor(p.x / size)},${Math.floor(p.y / size)}`) ?? 999;
  pathCache.set(hole, lookup);
  return lookup;
}

/** A simple golfer: tries many shots in its head and plays the one that ends nearest the cup, going round the walls. */
function bestShot(state: GolfState): [number, number] {
  const distance = pathDistance(state);
  let best: [number, number] = [0, 0.5];
  let bestScore = Infinity;
  for (let a = 0; a < 72; a += 1) {
    for (const power of [0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 0.9, 1]) {
      const trial = copy(state);
      shoot(trial, (a / 72) * Math.PI * 2, power);
      const events = roll(trial);
      const score = events.some((e) => e.kind === "sunk") ? -1 : events.some((e) => e.kind === "water") ? 999 : distance(trial.ball);
      if (score < bestScore) {
        bestScore = score;
        best = [(a / 72) * Math.PI * 2, power];
      }
    }
  }
  return best;
}

describe("Mini Golf", () => {
  it("a gentle straight putt drops into the cup", () => {
    const state = newRound();
    const hole = HOLES[0];
    state.ball.x = hole.cup.x - 2;
    state.ball.y = hole.cup.y;
    shoot(state, 0, 0.22);
    const events = roll(state);
    expect(events.map((e) => e.kind)).toContain("sunk");
    expect(state.card[0]).toBe(1);
  });

  it("a ball going too fast rolls over the cup", () => {
    const state = newRound();
    const hole = HOLES[0];
    state.ball.x = hole.cup.x - 1.5;
    state.ball.y = hole.cup.y;
    shoot(state, 0, 1);
    const events = roll(state, 0.2);
    expect(events.map((e) => e.kind)).not.toContain("sunk");
  });

  it("bounces off the walls", () => {
    const state = newRound();
    shoot(state, -Math.PI / 2, 0.5);
    const events = roll(state, 0.5);
    expect(events.map((e) => e.kind)).toContain("wall");
    expect(state.ball.y).toBeGreaterThan(0);
  });

  it("water costs a stroke and puts the ball back", () => {
    const state = startHole(newRound(), 6);
    shoot(state, -Math.PI / 4, 0.9);
    const events = roll(state);
    expect(events.map((e) => e.kind)).toContain("water");
    expect(state.strokes).toBe(2);
    expect(state.ball).toMatchObject({ x: HOLES[6].tee.x, y: HOLES[6].tee.y });
  });

  it("sand stops a ball much sooner than carpet", () => {
    const sand = startHole(newRound(), 5);
    sand.ball.x = 10;
    sand.ball.y = 3.5;
    shoot(sand, Math.PI / 2, 0.3);
    roll(sand);
    const carpet = startHole(newRound(), 5);
    carpet.ball.x = 3;
    carpet.ball.y = 1;
    shoot(carpet, Math.PI / 2, 0.3);
    roll(carpet);
    expect(sand.ball.y - 3.5).toBeLessThan(carpet.ball.y - 1);
  });

  it("the uphill slope rolls a weak shot back", () => {
    const state = startHole(newRound(), 3);
    shoot(state, 0, 0.45);
    roll(state, 20);
    expect(state.ball.x).toBeLessThan(6);
  });

  it("picks the ball up after eight strokes", () => {
    const state = newRound();
    state.strokes = MAX_STROKES - 1;
    shoot(state, Math.PI, 0.1);
    const events = roll(state);
    expect(events.map((e) => e.kind)).toContain("pickup");
    expect(state.card[0]).toBe(MAX_STROKES);
  });

  it("every tee and cup is on the course and off the water", () => {
    for (const hole of [...HOLES, ...ADVENTURE]) {
      for (const spot of [hole.tee, hole.cup]) {
        expect(inside(spot, hole.outline)).toBe(true);
        for (const island of hole.islands) expect(inside(spot, island)).toBe(false);
        for (const pond of hole.water) expect(inside(spot, pond)).toBe(false);
      }
    }
  });

  it("every hole can be finished in a sensible number of strokes", () => {
    for (let index = 0; index < HOLES.length; index += 1) {
      const state = startHole(newRound(), index);
      let guard = 0;
      while (!state.sunk && guard++ < 10) {
        const [angle, power] = bestShot(state);
        shoot(state, angle, power);
        roll(state, 20);
      }
      expect(state.card[index], HOLES[index].name).toBeLessThanOrEqual(HOLES[index].par + 3);
    }
  }, 120000);

  it("adds up the card over the round", () => {
    const state = newRound();
    state.card = [2, 3];
    expect(totals(state)).toMatchObject({ strokes: 5, par: 5, diff: 0 });
    for (let i = 0; i < HOLES.length - 1; i += 1) nextHole(state);
    expect(nextHole(state)).toBe(false);
    expect(state.finished).toBe(true);
  });

  it("every Adventure hole can be finished in a sensible number of strokes", () => {
    for (let index = 0; index < ADVENTURE.length; index += 1) {
      const state = startHole(newRound(Math.random, ADVENTURE), index);
      let guard = 0;
      while (!state.sunk && guard++ < 10) {
        const [angle, power] = bestShot(state);
        shoot(state, angle, power);
        roll(state, 30);
      }
      expect(state.card[index], ADVENTURE[index].name).toBeLessThanOrEqual(ADVENTURE[index].par + 3);
    }
  }, 240000);

  it("a pipe carries the ball under the wall and out the other side", () => {
    const state = startHole(newRound(Math.random, ADVENTURE), 1);
    const events = (() => {
      shoot(state, 0, 0.45);
      return roll(state);
    })();
    expect(events.map((e) => e.kind)).toContain("tunnel");
    expect(state.ball.x).toBeGreaterThan(8.2);
  });

  it("the drawbridge keeps the ball dry only while it's underneath", () => {
    const hole = ADVENTURE[3];
    const bridge = hole.bridges![0];
    const spot = { x: 9, y: 1.3 };
    expect(wet(hole, spot, 0)).toBe(false);
    const half = bridge.period / 2;
    expect(bridgeOffset(bridge, half).y).toBeCloseTo(bridge.move.y);
    expect(wet(hole, spot, half)).toBe(true);
  });

  it("a hump throws a slow ball off it, and a dip gathers one in", () => {
    const hump = startHole(newRound(Math.random, ADVENTURE), 2);
    hump.ball.x = 8.6;
    hump.ball.y = 2.3;
    shoot(hump, 0, 0.02);
    roll(hump, 10);
    expect(Math.hypot(hump.ball.x - 8, hump.ball.y - 2.3)).toBeGreaterThan(1.5);
    const dip = startHole(newRound(Math.random, ADVENTURE), 2);
    dip.ball.x = 12;
    dip.ball.y = 4.2;
    shoot(dip, 0, 0.03);
    const events = roll(dip, 15);
    expect(events.map((e) => e.kind)).toContain("sunk");
  });
});

