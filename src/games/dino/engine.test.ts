import { describe, expect, it } from "vitest";
import {
  BIRD_HEIGHTS,
  GROUND_Y,
  RUNNER_GROUND_Y,
  RUNNER_X,
  collides,
  newRun,
  nightAmount,
  score,
  start,
  step,
  type DinoState,
  type Obstacle,
} from "./engine";

const idle = { jump: false, duck: false };

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

/** A running game standing on the ground, with nothing in the way. */
function running(extra: Partial<DinoState> = {}): DinoState {
  return { ...newRun(), phase: "running", ...extra };
}

function cactus(x: number, kind: "small" | "large" = "small"): Obstacle {
  const height = kind === "small" ? 34 : 48;
  return { kind, x, y: GROUND_Y - height + 2, count: 1, width: kind === "small" ? 16 : 24, height, gap: 9999 };
}

function bird(x: number, level: number): Obstacle {
  return { kind: "bird", x, y: BIRD_HEIGHTS[level], count: 1, width: 40, height: 26, gap: 9999 };
}

describe("the runner", () => {
  it("waits for the first key, then starts with a jump", () => {
    const ready = newRun();
    expect(step(ready, idle)).toBe(ready);
    const go = start(ready);
    expect(go.phase).toBe("running");
    expect(go.jumping).toBe(true);
  });

  it("jumps and lands back on the ground", () => {
    let game = running();
    game = step(game, { jump: true, duck: false });
    expect(game.jumping).toBe(true);
    let highest = game.runnerY;
    for (let i = 0; i < 80; i += 1) {
      game = step(game, { jump: true, duck: false }, () => 0.5);
      highest = Math.min(highest, game.runnerY);
      if (!game.jumping) break;
    }
    expect(game.jumping).toBe(false);
    expect(game.runnerY).toBe(RUNNER_GROUND_Y);
    expect(RUNNER_GROUND_Y - highest).toBeGreaterThan(70);
  });

  it("hops lower when jump is let go early", () => {
    const apex = (holdFor: number) => {
      let game = step(running(), { jump: true, duck: false });
      let highest = game.runnerY;
      for (let i = 0; i < 80 && game.jumping; i += 1) {
        game = step(game, { jump: i < holdFor, duck: false });
        highest = Math.min(highest, game.runnerY);
      }
      return RUNNER_GROUND_Y - highest;
    };
    expect(apex(2)).toBeLessThan(apex(40) - 20);
  });

  it("ducks only on the ground", () => {
    const game = step(running(), { jump: false, duck: true });
    expect(game.ducking).toBe(true);
  });
});

describe("crashing and clearing", () => {
  it("crashes into a cactus it does not jump", () => {
    let game = running({ obstacles: [cactus(RUNNER_X + 60)] });
    for (let i = 0; i < 30 && game.phase === "running"; i += 1) game = step(game, idle);
    expect(game.phase).toBe("over");
  });

  it("clears a cactus with a well-timed jump, at the start speed and at top speed", () => {
    for (const speed of [6, 13]) {
      for (const kind of ["small", "large"] as const) {
        // Jump when the cactus is about as far away as a player would jump.
        let game = running({ speed, obstacles: [cactus(RUNNER_X + 50 + speed * 7, kind)], distance: 0 });
        game = step(game, { jump: true, duck: false });
        for (let i = 0; i < 60 && game.phase === "running"; i += 1) game = step(game, { jump: true, duck: false });
        expect(game.phase, `${kind} cactus at speed ${speed}`).toBe("running");
      }
    }
  });

  it("runs under a high bird, ducks under a middle one, and must jump a low one", () => {
    const through = (level: number, input: { jump: boolean; duck: boolean }) => {
      let game = running({ speed: 9, obstacles: [bird(RUNNER_X + 80, level)] });
      for (let i = 0; i < 40 && game.phase === "running"; i += 1) game = step(game, input);
      return game.phase;
    };
    expect(through(0, idle)).toBe("running");
    expect(through(1, idle)).toBe("over");
    expect(through(1, { jump: false, duck: true })).toBe("running");
    expect(through(2, { jump: false, duck: true })).toBe("over");
  });

  it("does not count touching the air around a cactus as a crash", () => {
    const game = running({ obstacles: [cactus(RUNNER_X + 50)] });
    expect(collides(game)).toBe(false);
  });
});

describe("the run", () => {
  it("speeds up to a top speed and keeps score", () => {
    let game = running({ distance: 0 });
    for (let i = 0; i < 400; i += 1) game = { ...step({ ...game, obstacles: [] }, idle), obstacles: [] };
    expect(game.speed).toBeGreaterThan(6.3);
    expect(score(game)).toBeGreaterThan(50);
    game = running({ speed: 12.9999 });
    for (let i = 0; i < 100; i += 1) game = { ...step(game, idle), obstacles: [] };
    expect(game.speed).toBe(13);
  });

  it("flashes the score every hundred points", () => {
    let game = running({ distance: 99.9 / 0.025 });
    game = { ...step(game, idle), obstacles: [] };
    expect(game.flashSteps).toBeGreaterThan(0);
  });

  it("turns to night at 700 points and back to day later", () => {
    let game = running({ distance: 699.9 / 0.025 });
    game = { ...step(game, idle), obstacles: [] };
    expect(game.nightSteps).toBeGreaterThan(0);
    for (let i = 0; i < 40; i += 1) game = { ...step(game, idle), obstacles: [] };
    expect(nightAmount(game)).toBe(1);
    for (let i = 0; i < 60 * 13; i += 1) game = { ...step(game, idle), obstacles: [] };
    expect(nightAmount(game)).toBe(0);
  });

  it("sends obstacles with room to land between them, differently each run", () => {
    const layouts = new Set<string>();
    for (let seed = 1; seed <= 5; seed += 1) {
      const random = seeded(seed);
      let game = running({ speed: 10 });
      const seen: string[] = [];
      for (let i = 0; i < 1500; i += 1) {
        game = { ...step(game, idle, random), phase: "running" };
        const last = game.obstacles.at(-1);
        if (last && !seen.includes(`${last.kind}${last.count}${last.gap}`)) seen.push(`${last.kind}${last.count}${last.gap}`);
        for (let j = 1; j < game.obstacles.length; j += 1) {
          const a = game.obstacles[j - 1];
          const b = game.obstacles[j];
          expect(b.x - (a.x + a.width)).toBeGreaterThan(game.speed * 10);
        }
      }
      layouts.add(seen.slice(0, 6).join("|"));
    }
    expect(layouts.size).toBe(5);
  });
});
