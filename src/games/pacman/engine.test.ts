import { describe, expect, it } from "vitest";
import {
  TILE,
  chaserTarget,
  frightSteps,
  newGame,
  speedsFor,
  step,
  tileOf,
  type Dir,
  type PacState,
} from "./engine";
import { HERO_START, heroCanEnter, startingDots, tileAt } from "./maze";

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

const px = (tile: number) => tile * TILE + TILE / 2;

/** A game already past READY!, nobody threatening unless a test puts them there. */
function playing(extra: Partial<PacState> = {}): PacState {
  const game = newGame();
  return {
    ...game,
    phase: "playing",
    phaseSteps: 0,
    hero: { ...game.hero, moving: true },
    // Park the chasers in the house so they stay out of the way.
    chasers: game.chasers.map((chaser) => ({ ...chaser, state: "house" as const, dotsSeen: -9999 })),
    ...extra,
  };
}

function run(game: PacState, steps: number, dir: Dir | null = null, random = seeded(1)): PacState {
  let current = game;
  for (let i = 0; i < steps; i += 1) current = step(current, { dir }, random);
  return current;
}

describe("the maze", () => {
  it("has the hero start on open floor between two tiles", () => {
    expect(heroCanEnter(13, 22)).toBe(true);
    expect(heroCanEnter(14, 22)).toBe(true);
    expect(HERO_START.x).toBe(13.5);
  });

  it("wraps through the tunnel", () => {
    expect(tileAt(-1, 14)).toBe("tunnel");
    expect(tileAt(28, 14)).toBe("tunnel");
  });

  it("starts with every dot and four power pellets", () => {
    const dots = startingDots();
    expect([...dots.values()].filter((kind) => kind === "power")).toHaveLength(4);
    expect(dots.size).toBeGreaterThan(240);
  });
});

describe("the hero", () => {
  it("waits through READY! then sets off", () => {
    let game = newGame();
    game = run(game, 60);
    expect(game.phase).toBe("ready");
    game = run(game, 70);
    expect(game.phase).toBe("playing");
  });

  it("moves left from the start and eats dots on the way", () => {
    const game = run(playing(), 40);
    expect(game.hero.x).toBeLessThan(px(13));
    expect(game.score).toBeGreaterThan(0);
    expect(game.score % 10).toBe(0);
  });

  it("stops at a wall and never walks through one", () => {
    const game = run(playing(), 600, "left");
    expect(game.hero.moving).toBe(false);
    expect(heroCanEnter(tileOf(game.hero.x), tileOf(game.hero.y))).toBe(true);
  });

  it("turns at the next opening when asked early", () => {
    // Going left along row 22, ask for up: the first opening up is at column 12.
    let game = run(playing(), 2, "left");
    game = run(game, 60, "up");
    expect(tileOf(game.hero.y)).toBeLessThan(22);
    expect(heroCanEnter(tileOf(game.hero.x), tileOf(game.hero.y))).toBe(true);
  });

  it("cuts corners: a turn asked for just before a junction is taken at once", () => {
    const base = playing();
    // Moving left along row 22, three pixels short of the middle of column 12, where the way up is open.
    let game: PacState = { ...base, hero: { ...base.hero, x: px(12) + 3, y: px(22), dir: "left", wanted: null, moving: true } };
    expect(heroCanEnter(12, 21)).toBe(true);
    game = step(game, { dir: "up" });
    expect(game.hero.dir).toBe("up");
    expect(game.hero.y).toBeLessThan(px(22));
    // A few steps later it is back in the middle of the corridor going up.
    game = run(game, 6, "up");
    expect(game.hero.x).toBe(px(12));
    expect(tileOf(game.hero.y)).toBeLessThanOrEqual(22);
  });

  it("can turn round at any moment", () => {
    let game = run(playing(), 10, "left");
    const x = game.hero.x;
    game = run(game, 10, "right");
    expect(game.hero.dir).toBe("right");
    expect(game.hero.x).toBeGreaterThan(x);
  });
});

describe("pellets and chasers", () => {
  it("frightens the chasers with a power pellet, and eating them doubles the points", () => {
    const base = playing();
    // Put the hero next to the bottom-left pellet at (1, 22), facing it.
    let game: PacState = {
      ...base,
      hero: { ...base.hero, x: px(2), y: px(22), dir: "left", wanted: "left" },
      chasers: base.chasers.map((chaser) => ({ ...chaser, state: "active" as const, x: px(20), y: px(4) })),
    };
    game = run(game, 12, "left");
    expect(game.frightSteps).toBeGreaterThan(0);
    expect(game.chasers.every((chaser) => chaser.state === "frightened")).toBe(true);

    const scores: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const before = game.score;
      // Bring chaser i right onto the hero.
      game = {
        ...game,
        chasers: game.chasers.map((chaser) =>
          chaser.id === i ? { ...chaser, x: game.hero.x, y: game.hero.y } : { ...chaser, x: px(20), y: px(4) },
        ),
      };
      game = step(game, { dir: null });
      scores.push(game.score - before);
      expect(game.phase).toBe("caught");
      game = run(game, 60);
    }
    expect(scores).toEqual([200, 400, 800, 1600]);
  });

  it("is frightening for less time on later levels", () => {
    expect(frightSteps(1)).toBe(360);
    expect(frightSteps(5)).toBe(120);
    expect(frightSteps(19)).toBe(0);
  });

  it("gets faster on later levels", () => {
    expect(speedsFor(5).chaser).toBeGreaterThan(speedsFor(1).chaser);
  });

  it("loses a life when caught, and the game ends after the last", () => {
    const base = playing();
    let game: PacState = {
      ...base,
      lives: 2,
      chasers: base.chasers.map((chaser) =>
        chaser.id === 0 ? { ...chaser, state: "active" as const, x: base.hero.x - 3, y: base.hero.y } : chaser,
      ),
    };
    game = step(game, { dir: null });
    expect(game.phase).toBe("dying");
    game = run(game, 200);
    expect(game.lives).toBe(1);
    expect(game.phase).toBe("ready");
    const last = { ...game, phase: "dying" as const, phaseSteps: 0 };
    const over = run(last, 200);
    expect(over.phase).toBe("over");
  });

  it("moves to the next level when every dot is gone", () => {
    const base = playing();
    const key = `${tileOf(base.hero.x) - 1},${tileOf(base.hero.y)}`;
    let game: PacState = { ...base, dots: new Map([[key, "dot" as const]]) };
    game = run(game, 20, "left");
    expect(game.phase).toBe("cleared");
    game = run(game, 200);
    expect(game.level).toBe(2);
    expect(game.dots.size).toBe(startingDots().size);
  });

  it("gives an extra life at 10,000 points, once", () => {
    const game = run(playing({ score: 9995, lives: 3 }), 40, "left");
    expect(game.lives).toBe(4);
    expect(game.extraLifeGiven).toBe(true);
  });
});

describe("the chasers' personalities", () => {
  const game = (() => {
    const base = playing({ mode: "chase" });
    return {
      ...base,
      hero: { ...base.hero, x: px(10), y: px(20), dir: "right" as Dir },
      chasers: base.chasers.map((chaser) => ({ ...chaser, state: "active" as const, x: px(20), y: px(8) })),
    };
  })();

  it("red aims at the hero", () => {
    expect(chaserTarget(game, game.chasers[0])).toEqual([10, 20]);
  });

  it("pink aims four tiles ahead, and four up-and-left when facing up", () => {
    expect(chaserTarget(game, game.chasers[1])).toEqual([14, 20]);
    const up = { ...game, hero: { ...game.hero, dir: "up" as Dir } };
    expect(chaserTarget(up, up.chasers[1])).toEqual([6, 16]);
  });

  it("cyan aims past the hero from red", () => {
    // Two ahead is (12, 20); red is at (20, 8); doubled: (4, 32).
    expect(chaserTarget(game, game.chasers[2])).toEqual([4, 32]);
  });

  it("orange chases from far away but backs off up close", () => {
    expect(chaserTarget(game, game.chasers[3])).toEqual([10, 20]);
    const close = { ...game, chasers: game.chasers.map((c) => (c.id === 3 ? { ...c, x: px(12), y: px(20) } : c)) };
    expect(chaserTarget(close, close.chasers[3])).toEqual([0, 32]);
  });

  it("everyone heads for their own corner in scatter", () => {
    const scatter = { ...game, mode: "scatter" as const };
    expect(chaserTarget(scatter, scatter.chasers[1])).toEqual([2, -3]);
  });
});

describe("a long game", () => {
  it("keeps everyone inside the corridors and chasers come home after being eaten", () => {
    const random = seeded(77);
    let game = newGame();
    const dirs: Dir[] = ["left", "up", "right", "down"];
    let sawEyes = false;
    let sawEyesReturn = false;
    for (let i = 0; i < 60 * 90; i += 1) {
      const dir = i % 45 === 0 ? dirs[Math.floor(random() * 4)] : null;
      game = step(game, { dir }, random);
      if (game.phase === "over") game = newGame();
      expect(heroCanEnter(tileOf(game.hero.x), tileOf(game.hero.y))).toBe(true);
      for (const chaser of game.chasers) {
        if (chaser.state === "active" || chaser.state === "frightened" || chaser.state === "eyes") {
          const tile = tileAt(tileOf(chaser.x), tileOf(chaser.y));
          expect(["dot", "power", "floor", "tunnel"]).toContain(tile);
        }
        if (chaser.state === "eyes") sawEyes = true;
        if (sawEyes && chaser.state === "entering") sawEyesReturn = true;
      }
    }
    expect(game.chasers.some((chaser) => chaser.state !== "house")).toBe(true);
    if (sawEyes) expect(sawEyesReturn).toBe(true);
  });

  it("lets every chaser out of the house during a board", () => {
    let game = run(playing({ chasers: newGame().chasers }), 60 * 20, null);
    // Wander a bit so dots get eaten.
    game = run(game, 60 * 10, "up");
    game = run(game, 60 * 10, "right");
    expect(game.chasers.filter((chaser) => chaser.state === "house").length).toBeLessThanOrEqual(1);
  });

  it("plays differently each game when frightened chasers wander", () => {
    const endings = new Set<string>();
    for (let seed = 1; seed <= 4; seed += 1) {
      const base = playing();
      let game: PacState = {
        ...base,
        frightSteps: 300,
        chasers: base.chasers.map((chaser) => ({ ...chaser, state: "frightened" as const, x: px(6), y: px(8) })),
      };
      game = run(game, 200, null, seeded(seed));
      endings.add(game.chasers.map((chaser) => `${Math.round(chaser.x)},${Math.round(chaser.y)}`).join("|"));
    }
    expect(endings.size).toBeGreaterThan(1);
  });
});
