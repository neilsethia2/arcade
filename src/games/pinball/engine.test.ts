import { describe, expect, it } from "vitest";
import { BALL_SAVE_TIME, POINTS, STEP, ballsInPlay, newGame as makeGame, step, type Ball, type Game, type GameEvent, type Input } from "./engine";
import { galaxyState, galaxyRules } from "./rules/galaxy";
import { FIELD_RIGHT, MAIN_FLIPPERS as FLIPPERS, SHARED_SLINGS as SLINGS } from "./tables/common";
import { BLACK_HOLE, GALAXY } from "./tables/galaxy";

const BUMPERS = GALAXY.bumpers;
const DROP_TARGETS = GALAXY.banks[0].targets;
const TOP_LANES = GALAXY.rollovers.filter((r) => GALAXY.topLanes.includes(r.id));
const newGame = (random: () => number = Math.random) => makeGame(GALAXY, galaxyRules, random);

const idle: Input = { left: false, right: false, plunger: false };

/** A game with a fixed "random" number so the tests always see the same thing. */
function testGame(): Game {
  return newGame(() => 0.5);
}

function looseBall(game: Game, x: number, y: number, vx = 0, vy = 0): Ball {
  const ball: Ball = { id: 99, x, y, z: 0, vx, vy, state: "play", hole: "", holeTime: 0, ramp: -1, rampAt: 0, rampSpeed: 0, ignoreHoleUntil: 0, stillTime: 0 };
  game.balls = [ball];
  game.launchedThisBall = true;
  game.ballSaveUntil = 0;
  game.skillUntil = 0;
  return ball;
}

/** Runs the game for some seconds and gathers every event. */
function run(game: Game, seconds: number, input: Input | ((game: Game) => Input) = idle): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += STEP) {
    step(game, typeof input === "function" ? input(game) : input);
    events.push(...game.events);
  }
  return events;
}

const kinds = (events: GameEvent[]) => events.map((event) => event.kind);

function plunge(game: Game, pullSeconds: number): GameEvent[] {
  const events = run(game, pullSeconds, { ...idle, plunger: true });
  return events.concat(run(game, STEP, idle));
}

describe("ball physics", () => {
  it("rolls down the table under gravity and gets faster", () => {
    const game = testGame();
    const ball = looseBall(game, 2.2, 15);
    run(game, 0.3);
    expect(ball.y).toBeLessThan(14.2);
    expect(ball.vy).toBeLessThan(-6);
  });

  it("never escapes the table, however it is thrown and however the flippers are pressed", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let trial = 0; trial < 40; trial += 1) {
      const game = newGame(random);
      const angle = random() * Math.PI * 2;
      const speed = 20 + random() * 38;
      const ball = looseBall(game, 2 + random() * 6, 6 + random() * 9, Math.cos(angle) * speed, Math.sin(angle) * speed);
      for (let t = 0; t < 12 && game.balls.includes(ball); t += STEP) {
        step(game, { left: random() < 0.3, right: random() < 0.3, plunger: false });
        expect(ball.x).toBeGreaterThan(0.2);
        expect(ball.x).toBeLessThan(9.8);
        expect(ball.y).toBeLessThan(19.8);
      }
    }
  });

  it("a flip off a cradled ball sends it all the way up the table", () => {
    const game = testGame();
    const left = FLIPPERS[0];
    // Rest the ball on the raised left flipper, let it roll a little way down, then flip.
    const ball = looseBall(game, left.pivot.x + 1.0, left.pivot.y + 1.0);
    run(game, 1.2, { ...idle, left: true });
    run(game, 0.12, idle);
    let highest = 0;
    for (let t = 0; t < 1.5; t += STEP) {
      step(game, { ...idle, left: true });
      highest = Math.max(highest, ball.y);
    }
    expect(highest).toBeGreaterThan(13);
  });

  it("flippers are hit harder near the tip than near the base", () => {
    const shot = (along: number) => {
      const game = testGame();
      const left = FLIPPERS[0];
      const angle = (left.restAngle * Math.PI) / 180;
      const ball = looseBall(game, left.pivot.x + Math.cos(angle) * along, left.pivot.y + Math.sin(angle) * along + 0.42);
      run(game, 0.08, { ...idle, left: true });
      return Math.hypot(ball.vx, ball.vy);
    };
    expect(shot(1.3)).toBeGreaterThan(shot(0.45) + 8);
  });

  it("a bumper kicks the ball away and scores", () => {
    const game = testGame();
    const bumper = BUMPERS[2];
    const ball = looseBall(game, bumper.x, bumper.y - 1.2, 0, 8);
    const events = run(game, 0.3);
    expect(kinds(events)).toContain("bumper");
    expect(Math.hypot(ball.vx, ball.vy)).toBeGreaterThan(10);
    expect(game.score).toBeGreaterThanOrEqual(POINTS.bumper);
  });

  it("a slingshot kicks the ball back across the table", () => {
    const game = testGame();
    const sling = SLINGS[0];
    const midX = (sling.top.x + sling.foot.x) / 2;
    const midY = (sling.top.y + sling.foot.y) / 2;
    const ball = looseBall(game, midX + 0.9, midY + 0.3, -6, 0);
    const events = run(game, 0.25);
    expect(kinds(events)).toContain("sling");
    expect(ball.vx).toBeGreaterThan(6);
  });
});

describe("the plunger", () => {
  it("a gentle pull leaves the ball in the lane to try again", () => {
    const game = testGame();
    plunge(game, 0.3);
    run(game, 2);
    expect(game.balls[0].state).toBe("lane");
    expect(game.balls[0].y).toBeLessThan(2);
  });

  it("a full pull fires the ball out into play and starts the ball save", () => {
    const game = testGame();
    const events = plunge(game, 1);
    run(game, 1.5);
    expect(kinds(events)).toContain("launch");
    expect(game.balls[0].state).toBe("play");
    expect(game.ballSaveUntil).toBeGreaterThan(game.time);
  });

  it("the gate stops balls rolling back into the plunger lane", () => {
    const game = testGame();
    const ball = looseBall(game, 9.7, 15.2, 0, -3);
    run(game, 1.5);
    expect(ball.x).toBeLessThan(FIELD_RIGHT);
    expect(ball.state).toBe("play");
  });
});

describe("targets, lanes and the black hole", () => {
  it("knocking down all three drop targets lights the lock, then they pop back up", () => {
    const game = testGame();
    const events: GameEvent[] = [];
    for (const target of DROP_TARGETS) {
      looseBall(game, target.x - 1, target.y, 14, 0);
      events.push(...run(game, 0.25));
    }
    expect(kinds(events).filter((kind) => kind === "target")).toHaveLength(3);
    expect(kinds(events)).toContain("bankComplete");
    expect(galaxyState(game).lockLit).toBe(true);
    run(game, 1.5);
    expect(game.banks[0]).toEqual([false, false, false]);
  });

  it("rolling through all three top lanes raises the bonus multiplier, and flipping moves the lit lanes", () => {
    const game = testGame();
    const events: GameEvent[] = [];
    for (const lane of TOP_LANES) {
      looseBall(game, lane.x, lane.y + 0.5, 0, -2);
      events.push(...run(game, 0.3));
    }
    expect(kinds(events)).toContain("lanesComplete");
    expect(game.bonusMultiplier).toBe(2);
    game.lanes = [true, false, false];
    run(game, STEP, { ...idle, right: true });
    expect(game.lanes).toEqual([false, true, false]);
    run(game, STEP, idle);
    run(game, STEP, { ...idle, left: true });
    expect(game.lanes).toEqual([true, false, false]);
  });

  it("the skill shot pays out when the plunged ball drops into the flashing lane", () => {
    const game = testGame();
    game.launchedThisBall = true;
    game.skillUntil = game.time + 5;
    const lane = TOP_LANES[game.skillLane];
    game.balls = [{ id: 1, x: lane.x, y: lane.y + 0.5, z: 0, vx: 0, vy: -2, state: "play", hole: "", holeTime: 0, ramp: -1, rampAt: 0, rampSpeed: 0, ignoreHoleUntil: 0, stillTime: 0 }];
    const events = run(game, 0.3);
    expect(kinds(events)).toContain("skillShot");
  });

  it("the black hole swallows a slow ball and spits it back out", () => {
    const game = testGame();
    const ball = looseBall(game, BLACK_HOLE.x + 0.9, BLACK_HOLE.y + 0.4, -1, 0);
    const events = run(game, 3);
    expect(kinds(events)).toContain("hole");
    expect(kinds(events)).toContain("holeEject");
    expect(ball.state).toBe("play");
    expect(ball.vy).toBeLessThan(0);
  });

  it("a fast ball is bent by the black hole but flies past", () => {
    const game = testGame();
    const ball = looseBall(game, BLACK_HOLE.x - 2.2, BLACK_HOLE.y + 0.5, 40, 0);
    const events = run(game, 0.15);
    expect(kinds(events)).not.toContain("hole");
    expect(ball.x).toBeGreaterThan(BLACK_HOLE.x + 1);
  });

  it("two locked balls start a three-ball multiball", () => {
    const game = testGame();
    galaxyState(game).lockLit = true;
    looseBall(game, BLACK_HOLE.x + 0.5, BLACK_HOLE.y, -1, 0);
    let events = run(game, 1);
    expect(kinds(events)).toContain("lock");
    expect(game.balls.some((ball) => ball.state === "lane")).toBe(true);
    galaxyState(game).lockLit = true;
    looseBall(game, BLACK_HOLE.x + 0.5, BLACK_HOLE.y, -1, 0);
    events = run(game, 2.2);
    expect(kinds(events)).toContain("multiball");
    expect(game.multiball).toBe(true);
    expect(ballsInPlay(game)).toBe(3);
  });
});

describe("balls, bonus and the end of the game", () => {
  it("a ball that drains straight away is saved and fired back in", () => {
    const game = testGame();
    plunge(game, 1);
    run(game, 0.5);
    game.balls[0].x = 4.6;
    game.balls[0].y = 0;
    game.balls[0].vx = 0;
    game.balls[0].vy = -10;
    const events = run(game, 2);
    expect(kinds(events)).toContain("ballSaved");
    expect(game.ballNumber).toBe(1);
    expect(ballsInPlay(game)).toBe(1);
  });

  it("after the ball save runs out, a drain ends the ball, counts the bonus and serves the next", () => {
    const game = testGame();
    looseBall(game, 4.6, 0.5, 0, -10);
    game.bonus = 1000;
    game.bonusMultiplier = 3;
    const before = game.score;
    let events = run(game, 0.5);
    expect(kinds(events)).toContain("ballOver");
    expect(game.score - before).toBe(3000);
    events = run(game, 3);
    expect(kinds(events)).toContain("newBall");
    expect(game.ballNumber).toBe(2);
    expect(game.balls[0].state).toBe("lane");
  });

  it("the game ends after the third ball", () => {
    const game = testGame();
    const events: GameEvent[] = [];
    for (let ball = 0; ball < 3; ball += 1) {
      looseBall(game, 4.6, 0.5, 0, -10);
      events.push(...run(game, 3.5));
    }
    expect(game.phase).toBe("over");
    expect(kinds(events)).toContain("gameOver");
  });

  it("an extra ball collected at the black hole means shooting again with the same ball", () => {
    const game = testGame();
    game.extraBallLit = true;
    looseBall(game, BLACK_HOLE.x + 0.5, BLACK_HOLE.y, -1, 0);
    let events = run(game, 0.5);
    expect(kinds(events)).toContain("extraBall");
    looseBall(game, 4.6, 0.5, 0, -10);
    events = run(game, 3.5);
    expect(events.find((event) => event.kind === "newBall")).toMatchObject({ number: 1, shootAgain: true });
  });

  it("bumping the table too much tilts it: flippers die and nothing scores", () => {
    const game = testGame();
    looseBall(game, 4, 12, 0, 0);
    let events: GameEvent[] = [];
    for (let i = 0; i < 6; i += 1) events = events.concat(run(game, STEP, { ...idle, nudge: true }));
    expect(kinds(events)).toContain("tiltWarning");
    expect(kinds(events)).toContain("tilt");
    const score = game.score;
    const bumper = BUMPERS[2];
    looseBall(game, bumper.x, bumper.y - 1, 0, 4);
    run(game, 0.4, { ...idle, left: true });
    expect(game.score).toBe(score);
    expect(game.flippers[0].angle).toBeCloseTo((FLIPPERS[0].restAngle * Math.PI) / 180);
  });

  it("finishing a mission pays out and lights a different one; three missions light the extra ball", () => {
    const game = testGame();
    galaxyState(game).mission = "asteroids";
    galaxyState(game).progress = 24;
    const bumper = BUMPERS[2];
    looseBall(game, bumper.x, bumper.y - 1.2, 0, 8);
    const events = run(game, 0.3);
    expect(events.some((event) => event.kind === "award" && event.name === "mission-asteroids")).toBe(true);
    expect(galaxyState(game).mission).not.toBe("asteroids");
    galaxyState(game).done.push("moon");
    galaxyState(game).mission = "asteroids";
    galaxyState(game).progress = 24;
    looseBall(game, bumper.x, bumper.y - 1.2, 0, 8);
    const more = run(game, 0.3);
    expect(kinds(more)).toContain("extraBallLit");
    expect(game.extraBallLit).toBe(true);
  });

  it("a ball stuck somewhere is shaken loose", () => {
    const game = testGame();
    const ball = looseBall(game, 6, 12, 0, 0);
    // Pin it in place as if wedged.
    const events: GameEvent[] = [];
    for (let t = 0; t < 5; t += STEP) {
      ball.x = 6;
      ball.y = 12;
      if (events.some((event) => event.kind === "ballSearch")) break;
      ball.vx = 0;
      ball.vy = 0;
      step(game, idle);
      events.push(...game.events);
    }
    expect(kinds(events)).toContain("ballSearch");
  });

  it("the ball save lasts ten seconds from the launch", () => {
    const game = testGame();
    plunge(game, 1);
    const start = game.time;
    run(game, 1.2);
    expect(game.ballSaveUntil - start).toBeGreaterThan(BALL_SAVE_TIME - 0.2);
    expect(game.ballSaveUntil - start).toBeLessThan(BALL_SAVE_TIME + 1.3);
    expect(game.balls[0].state).toBe("play");
  });
});
