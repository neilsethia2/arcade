import { describe, expect, it } from "vitest";
import { newBrain, think } from "./ai";
import { FIGHTERS, NO_INPUT, newMatch, step, type BrawlEvent, type BrawlState, type Input } from "./engine";

const press = (partial: Partial<Input>): Input => ({ ...NO_INPUT, ...partial });

function fight(): BrawlState {
  const state = newMatch(FIGHTERS[0], FIGHTERS[1]);
  state.phase = "fight";
  state.timer = 0;
  return state;
}

function run(state: BrawlState, frames: number, a: Input | ((f: number) => Input) = NO_INPUT, b: Input | ((f: number) => Input) = NO_INPUT): BrawlEvent[] {
  const events: BrawlEvent[] = [];
  for (let i = 0; i < frames; i += 1) events.push(...step(state, [typeof a === "function" ? a(i) : a, typeof b === "function" ? b(i) : b]));
  return events;
}

/** Puts the two fighters close together, facing each other. */
function close(state: BrawlState, gap = 70) {
  state.fighters[0].x = 500 - gap / 2;
  state.fighters[1].x = 500 + gap / 2;
}

describe("Street Brawler", () => {
  it("has six original fighters, each with two specials", () => {
    expect(FIGHTERS).toHaveLength(6);
    for (const fighter of FIGHTERS) expect(fighter.specials).toHaveLength(2);
  });

  it("a round starts with 'Round 1' then 'Fight'", () => {
    const state = newMatch();
    const events = run(state, 100);
    expect(events.map((e) => e.kind)).toEqual(expect.arrayContaining(["roundStart", "fight"]));
    expect(state.phase).toBe("fight");
  });

  it("a punch in range hits and does damage", () => {
    const state = fight();
    close(state);
    const events = run(state, 20, (f) => press({ lp: f === 0 }));
    expect(events.find((e) => e.kind === "hit")).toMatchObject({ by: 0 });
    expect(state.fighters[1].health).toBeLessThan(FIGHTERS[1].health);
  });

  it("holding back blocks a standing attack, but not a sweep", () => {
    const state = fight();
    close(state);
    // Fighter 2 holds back (right, away from fighter 1).
    const events = run(state, 20, (f) => press({ hp: f === 0 }), press({ right: true }));
    expect(events.map((e) => e.kind)).toContain("block");
    const sweep = fight();
    close(sweep);
    const low = run(sweep, 30, (f) => press({ down: true, hk: f === 0 }), press({ right: true }));
    expect(low.map((e) => e.kind)).toContain("knockdown");
  });

  it("crouching blocks low attacks but not jumping ones", () => {
    const state = fight();
    close(state);
    const events = run(state, 20, (f) => press({ down: true, lk: f === 0 }), press({ right: true, down: true }));
    expect(events.map((e) => e.kind)).toContain("block");
    const air = fight();
    close(air, 150);
    // Jump in and kick on the way down.
    const hit = run(air, 60, (f) => press({ up: f < 2, right: f < 2, hk: f === 24 }), press({ right: true, down: true }));
    expect(hit.find((e) => e.kind === "hit")).toMatchObject({ by: 0 });
  });

  it("a fireball motion (down, down-forward, forward + punch) throws a blast that travels and hits", () => {
    const state = fight();
    state.fighters[1].x = 800;
    const motion = [press({ down: true }), press({ down: true, right: true }), press({ right: true }), press({ right: true, lp: true })];
    const events = run(state, 100, (f) => motion[f] ?? NO_INPUT);
    expect(events.find((e) => e.kind === "special")).toMatchObject({ move: "blast" });
    expect(events.find((e) => e.kind === "hit")).toMatchObject({ by: 0, special: true });
  });

  it("a combo's later hits do less damage", () => {
    const state = fight();
    close(state, 60);
    // Press punch again the moment the first one has finished.
    const events = run(state, 60, (f) => press({ lp: state.fighters[0].state === "idle" && f % 2 === 0 }));
    const hits = events.filter((e) => e.kind === "hit") as Array<{ damage: number }>;
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits[hits.length - 1].damage).toBeLessThan(hits[0].damage);
  });

  it("knocking someone out wins the round, and two rounds win the match", () => {
    const state = fight();
    state.fighters[1].health = 10;
    close(state);
    const events = run(state, 260, (f) => press({ hp: f === 0 }));
    expect(events.find((e) => e.kind === "ko")).toMatchObject({ winner: 0 });
    expect(state.fighters[0].wins).toBe(1);
    expect(state.round).toBe(2);
    run(state, 100);
    state.fighters[1].health = 10;
    close(state);
    const second = run(state, 260, (f) => press({ hp: f === 0 }));
    expect(second.find((e) => e.kind === "matchOver")).toMatchObject({ winner: 0 });
  });

  it("when time runs out, whoever has more health wins the round", () => {
    const state = fight();
    state.fighters[0].health = 500;
    state.clock = 3;
    const events = run(state, 5);
    expect(events.find((e) => e.kind === "timeOver")).toMatchObject({ winner: 1 });
  });

  it("the fighters can't walk through each other or off the stage", () => {
    const state = fight();
    run(state, 200, press({ right: true }), press({ left: true }));
    expect(state.fighters[1].x - state.fighters[0].x).toBeGreaterThan(40);
    const wall = fight();
    run(wall, 400, press({ left: true }));
    expect(wall.fighters[0].x).toBeGreaterThanOrEqual(40);
  });

  it("a strong computer opponent beats one that barely tries, and matches always end", () => {
    let seed = 21;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let strongWins = 0;
    for (let game = 0; game < 4; game += 1) {
      const state = newMatch(FIGHTERS[game % 6], FIGHTERS[(game + 2) % 6]);
      const weak = newBrain(1);
      const strong = newBrain(8);
      let frames = 0;
      while (state.phase !== "matchOver" && frames < 60 * 60 * 8) {
        step(state, [think(state, 0, weak, random), think(state, 1, strong, random)]);
        frames += 1;
      }
      expect(state.phase).toBe("matchOver");
      if (state.matchWinner === 1) strongWins += 1;
    }
    expect(strongWins).toBeGreaterThanOrEqual(3);
  }, 60_000);
});
