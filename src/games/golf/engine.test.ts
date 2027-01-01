import { describe, expect, it } from "vitest";
import { HOLES, MAX_STROKES, inside, newRound, nextHole, shoot, startHole, step, totals, type GolfEvent, type GolfState } from "./engine";

function roll(state: GolfState, seconds = 12): GolfEvent[] {
  const events: GolfEvent[] = [];
  for (let t = 0; t < seconds && state.moving; t += 1 / 60) events.push(...step(state, 1 / 60));
  return events;
}

function copy(state: GolfState): GolfState {
  return { ...state, ball: { ...state.ball }, safe: { ...state.safe }, card: state.card.slice() };
}

/** A simple golfer: tries many shots in its head and plays the one that ends nearest the cup. */
function bestShot(state: GolfState): [number, number] {
  const cup = HOLES[state.hole].cup;
  let best: [number, number] = [0, 0.5];
  let bestScore = Infinity;
  for (let a = 0; a < 72; a += 1) {
    for (const power of [0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 0.9, 1]) {
      const trial = copy(state);
      shoot(trial, (a / 72) * Math.PI * 2, power);
      const events = roll(trial);
      const score = events.some((e) => e.kind === "sunk") ? -1 : events.some((e) => e.kind === "water") ? 999 : Math.hypot(trial.ball.x - cup.x, trial.ball.y - cup.y);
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
    for (const hole of HOLES) {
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
});
