import { describe, expect, it } from "vitest";
import {
  boxesBeside,
  capturingLines,
  chooseLine,
  components,
  controlValue,
  freeLines,
  horizontalLine,
  isOver,
  lineGeometry,
  newGame,
  outcomeOf,
  play,
  safeLines,
  sidesOf,
  verticalLine,
  type DotsState,
  type Level,
  type Player,
} from "./engine";

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

function drawAll(state: DotsState, lines: number[]): DotsState {
  return lines.reduce((current, line) => ({ ...play({ ...current, turn: current.turn }, line) }), state);
}

describe("board geometry", () => {
  it("counts lines and boxes", () => {
    const game = newGame(3, 3);
    expect(game.lines).toHaveLength(24);
    expect(game.boxes).toHaveLength(9);
    const big = newGame(5, 5);
    expect(big.lines).toHaveLength(60);
  });

  it("numbers horizontal lines first, then vertical ones", () => {
    const game = newGame(3, 2);
    expect(lineGeometry(game, horizontalLine(game, 2, 1))).toEqual({ horizontal: true, col: 2, row: 1 });
    expect(lineGeometry(game, verticalLine(game, 3, 1))).toEqual({ horizontal: false, col: 3, row: 1 });
  });

  it("knows which boxes each line borders", () => {
    const game = newGame(3, 3);
    expect(boxesBeside(game, horizontalLine(game, 0, 0))).toEqual([0]);
    expect(boxesBeside(game, horizontalLine(game, 1, 1)).sort()).toEqual([1, 4]);
    expect(boxesBeside(game, verticalLine(game, 3, 2))).toEqual([8]);
    for (let box = 0; box < 9; box += 1) {
      for (const side of sidesOf(game, box)) expect(boxesBeside(game, side)).toContain(box);
    }
  });
});

describe("playing", () => {
  it("passes the turn when no box is finished", () => {
    const game = play(newGame(3, 3), 0);
    expect(game.turn).toBe(2);
    expect(game.lines[0]).toBe(1);
    expect(game.last).toBe(0);
  });

  it("ignores a line that is already drawn", () => {
    const game = play(newGame(3, 3), 0);
    expect(play(game, 0)).toBe(game);
  });

  it("gives the box and another turn to whoever draws the fourth side", () => {
    let game = newGame(2, 2);
    const [top, bottom, left, right] = sidesOf(game, 0);
    game = play(game, top); // player 1
    game = play(game, bottom); // player 2
    game = play(game, left); // player 1
    expect(game.turn).toBe(2);
    game = play(game, right); // player 2 finishes the box
    expect(game.boxes[0]).toBe(2);
    expect(game.scores).toEqual([0, 1]);
    expect(game.turn).toBe(2);
  });

  it("can finish two boxes with one line", () => {
    let game = newGame(2, 1);
    const shared = verticalLine(game, 1, 0);
    const others = freeLines(game).filter((line) => line !== shared);
    for (const line of others) game = play({ ...game, turn: 1 }, line);
    game = play({ ...game, turn: 1 }, shared);
    expect(game.scores[0]).toBe(2);
    expect(isOver(game)).toBe(true);
    expect(outcomeOf(game)).toEqual({ kind: "win", winner: 1 });
  });

  it("sees a draw", () => {
    const game: DotsState = { ...newGame(2, 1), lines: [1, 1, 1, 1, 1, 1, 1], boxes: [1, 2], scores: [1, 1] };
    expect(outcomeOf(game)).toEqual({ kind: "draw" });
  });
});

describe("what the computer looks at", () => {
  it("tells safe lines from ones that hand over a box", () => {
    let game = newGame(3, 3);
    const [top, bottom] = sidesOf(game, 4);
    game = drawAll(game, [top, bottom]);
    const [, , left, right] = sidesOf(game, 4);
    expect(safeLines(game)).not.toContain(left);
    expect(safeLines(game)).not.toContain(right);
    expect(capturingLines(game)).toEqual([]);
  });

  it("finds a box ready to take", () => {
    let game = newGame(3, 3);
    const [top, bottom, left, right] = sidesOf(game, 0);
    game = drawAll(game, [top, bottom, left]);
    expect(capturingLines(game)).toEqual([right]);
  });

  it("splits a finished opening into chains", () => {
    // A 3 by 1 strip with its top and bottom drawn is one chain of three.
    let game = newGame(3, 1);
    for (let col = 0; col < 3; col += 1) {
      game = drawAll(game, [horizontalLine(game, col, 0), horizontalLine(game, col, 1)]);
    }
    const pieces = components(game);
    expect(pieces).toHaveLength(1);
    expect(pieces?.[0].kind).toBe("chain");
    expect(pieces?.[0].boxes.sort()).toEqual([0, 1, 2]);
  });

  it("recognises a loop", () => {
    // 2 by 2 with every outside line drawn: the four boxes join up in a ring.
    let game = newGame(2, 2);
    const inner = [horizontalLine(game, 0, 1), horizontalLine(game, 1, 1), verticalLine(game, 1, 0), verticalLine(game, 1, 1)];
    const outer = freeLines(game).filter((line) => !inner.includes(line));
    game = drawAll(game, outer);
    const pieces = components(game);
    expect(pieces).toHaveLength(1);
    expect(pieces?.[0].kind).toBe("loop");
    expect(pieces?.[0].boxes).toHaveLength(4);
  });

  it("counts chain control the classic way", () => {
    expect(controlValue([])).toBe(0);
    expect(controlValue([{ kind: "chain", size: 3 }])).toBe(3);
    // Two chains of three: keep control on the first (3 - 4 = -1) then take the last (3): net 2.
    expect(controlValue([{ kind: "chain", size: 3 }, { kind: "chain", size: 3 }])).toBe(2);
    expect(controlValue([{ kind: "chain", size: 1 }, { kind: "chain", size: 1 }])).toBe(0);
    expect(controlValue([{ kind: "loop", size: 4 }])).toBe(4);
  });
});

function playOut(cols: number, rows: number, levels: Record<Player, Level>, random: () => number): DotsState {
  let game = newGame(cols, rows, random() < 0.5 ? 1 : 2);
  let guard = 0;
  while (!isOver(game) && guard < 500) {
    game = play(game, chooseLine(game, levels[game.turn], random));
    guard += 1;
  }
  return game;
}

describe("the computer opponent", () => {
  it("always plays a free line and finishes games", () => {
    const random = seeded(7);
    for (const level of ["easy", "medium", "hard"] as Level[]) {
      const end = playOut(3, 3, { 1: level, 2: level }, random);
      expect(isOver(end)).toBe(true);
      expect(end.scores[0] + end.scores[1]).toBe(9);
    }
  });

  it("on Medium never gives a box away while a safe line exists", () => {
    const random = seeded(11);
    for (let round = 0; round < 20; round += 1) {
      let game = newGame(4, 4);
      while (!isOver(game)) {
        const safe = safeLines(game);
        const captures = capturingLines(game);
        const line = chooseLine(game, "medium", random);
        if (captures.length === 0 && safe.length > 0) expect(safe).toContain(line);
        game = play(game, line);
      }
    }
  });

  it("takes a box that is offered, on Medium and Hard", () => {
    let game = newGame(3, 3);
    const [top, bottom, left, right] = sidesOf(game, 0);
    game = drawAll(game, [top, bottom, left]);
    game = { ...game, turn: 2 };
    expect(chooseLine(game, "medium", seeded(1))).toBe(right);
    expect(chooseLine(game, "hard", seeded(1))).toBe(right);
  });

  it("Hard beats Easy nearly every time", () => {
    const random = seeded(2024);
    let hardWins = 0;
    const rounds = 30;
    for (let round = 0; round < rounds; round += 1) {
      const end = playOut(3, 3, { 1: "hard", 2: "easy" }, random);
      if (end.scores[0] > end.scores[1]) hardWins += 1;
    }
    expect(hardWins).toBeGreaterThanOrEqual(27);
  });

  it("Hard beats Medium most of the time on a bigger board", () => {
    const random = seeded(99);
    let hardWins = 0;
    let mediumWins = 0;
    const rounds = 16;
    for (let round = 0; round < rounds; round += 1) {
      const end = playOut(5, 5, { 1: "hard", 2: "medium" }, random);
      if (end.scores[0] > end.scores[1]) hardWins += 1;
      if (end.scores[1] > end.scores[0]) mediumWins += 1;
    }
    expect(hardWins).toBeGreaterThan(mediumWins * 2);
  });

  it("thinks quickly even on the biggest board", () => {
    const random = seeded(5);
    const started = performance.now();
    playOut(7, 7, { 1: "hard", 2: "hard" }, random);
    expect(performance.now() - started).toBeLessThan(8000);
  });
});
