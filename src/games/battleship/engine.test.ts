import { describe, expect, it } from "vitest";
import {
  FLEET,
  SIZE,
  allSunk,
  canPlace,
  chooseShot,
  fire,
  index,
  knowledgeOf,
  newWaters,
  randomFleet,
  shipCells,
  squareName,
  type Level,
  type Ship,
} from "./engine";

function seeded(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
}

describe("the fleet", () => {
  it("is the standard five ships: 5, 4, 3, 3 and 2 squares", () => {
    expect(FLEET.map((kind) => kind.length)).toEqual([5, 4, 3, 3, 2]);
  });

  it("places ships only on the grid and never overlapping", () => {
    const carrier: Ship = { id: "carrier", row: 0, col: 0, horizontal: true };
    expect(canPlace([], carrier)).toBe(true);
    expect(canPlace([], { ...carrier, col: 6 })).toBe(false);
    expect(canPlace([], { ...carrier, horizontal: false, row: 6 })).toBe(false);
    expect(canPlace([carrier], { id: "destroyer", row: 0, col: 4, horizontal: false })).toBe(false);
    expect(canPlace([carrier], { id: "destroyer", row: 1, col: 4, horizontal: false })).toBe(true);
  });

  it("lays out a random fleet legally, differently each time", () => {
    const random = seeded(5);
    const layouts = new Set<string>();
    for (let i = 0; i < 30; i += 1) {
      const ships = randomFleet(random);
      expect(ships).toHaveLength(5);
      const cells = ships.flatMap(shipCells);
      expect(new Set(cells).size).toBe(17);
      expect(cells.every((cell) => cell >= 0 && cell < 100)).toBe(true);
      layouts.add(JSON.stringify(ships));
    }
    expect(layouts.size).toBe(30);
  });
});

describe("firing", () => {
  const ships: Ship[] = [
    { id: "destroyer", row: 0, col: 0, horizontal: true },
    { id: "submarine", row: 5, col: 5, horizontal: false },
  ];

  it("reports miss, hit and sunk, naming the ship", () => {
    let waters = newWaters(ships);
    let result = fire(waters, index(9, 9));
    expect(result.outcome).toBe("miss");
    waters = result.waters;
    result = fire(waters, index(0, 0));
    expect(result.outcome).toBe("hit");
    waters = result.waters;
    result = fire(waters, index(0, 1));
    expect(result.outcome).toBe("sunk");
    expect(result.sunk?.id).toBe("destroyer");
  });

  it("ignores a square already called", () => {
    const first = fire(newWaters(ships), 0);
    expect(fire(first.waters, 0).outcome).toBe("repeat");
  });

  it("is over when every ship is sunk", () => {
    let waters = newWaters(ships);
    for (const cell of ships.flatMap(shipCells)) waters = fire(waters, cell).waters;
    expect(allSunk(waters)).toBe(true);
  });

  it("names squares like the board game", () => {
    expect(squareName(0)).toBe("A1");
    expect(squareName(index(9, 9))).toBe("J10");
  });
});

/** Shots the computer needs to sink a random fleet. */
function shotsToWin(level: Level, seed: number): number {
  const random = seeded(seed);
  let waters = newWaters(randomFleet(random));
  let shots = 0;
  while (!allSunk(waters) && shots < 100) {
    const cell = chooseShot(knowledgeOf(waters), level, random);
    const result = fire(waters, cell);
    expect(result.outcome).not.toBe("repeat");
    waters = result.waters;
    shots += 1;
  }
  return shots;
}

describe("the computer admiral", () => {
  const average = (level: Level) => {
    let total = 0;
    for (let seed = 1; seed <= 40; seed += 1) total += shotsToWin(level, seed);
    return total / 40;
  };

  it("never fires at the same square twice and always finishes", () => {
    for (const level of ["easy", "medium", "hard"] as Level[]) expect(shotsToWin(level, 3)).toBeLessThanOrEqual(SIZE * SIZE);
  });

  it("gets better with each level: Hard needs far fewer shots than Easy", () => {
    const easy = average("easy");
    const medium = average("medium");
    const hard = average("hard");
    expect(medium).toBeLessThan(easy - 15);
    expect(hard).toBeLessThan(medium);
    // A strong searcher sinks the fleet in roughly 40 to 50 shots on average.
    expect(hard).toBeLessThan(55);
  });

  it("finishes off a wounded ship next", () => {
    const ships: Ship[] = [{ id: "battleship", row: 4, col: 4, horizontal: true }, ...randomFleet(seeded(1)).filter((s) => s.id !== "battleship" && !shipCells(s).some((c) => Math.floor(c / 10) === 4))];
    let waters = newWaters(ships.filter((ship) => canPlace(ships.filter((o) => o !== ship), ship)));
    waters = fire(waters, index(4, 5)).waters;
    for (const level of ["medium", "hard"] as Level[]) {
      const shot = chooseShot(knowledgeOf(waters), level, seeded(2));
      expect([index(3, 5), index(5, 5), index(4, 4), index(4, 6)]).toContain(shot);
    }
  });
});
