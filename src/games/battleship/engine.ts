/**
 * The rules of Battleship and the computer admiral.
 *
 * Each side hides five ships on a 10 by 10 grid: a carrier (5 squares),
 * a battleship (4), a cruiser (3), a submarine (3) and a destroyer (2),
 * across or down, not overlapping. Players take turns calling one square.
 * The other side says "miss", "hit", or, when every square of a ship has
 * been hit, which ship was sunk. Sink the whole fleet to win.
 */

export const SIZE = 10;

export interface ShipKind {
  id: string;
  name: string;
  length: number;
}

export const FLEET: ShipKind[] = [
  { id: "carrier", name: "Carrier", length: 5 },
  { id: "battleship", name: "Battleship", length: 4 },
  { id: "cruiser", name: "Cruiser", length: 3 },
  { id: "submarine", name: "Submarine", length: 3 },
  { id: "destroyer", name: "Destroyer", length: 2 },
];

export interface Ship {
  id: string;
  row: number;
  col: number;
  horizontal: boolean;
}

export type Shot = "miss" | "hit";

export interface Waters {
  ships: Ship[];
  /** Shots received, by square index (row * 10 + col). */
  shots: Map<number, Shot>;
}

export type Level = "easy" | "medium" | "hard";

export const index = (row: number, col: number) => row * SIZE + col;

export function kindOf(id: string): ShipKind {
  return FLEET.find((kind) => kind.id === id)!;
}

export function shipCells(ship: Ship): number[] {
  const { length } = kindOf(ship.id);
  return Array.from({ length }, (_, i) => (ship.horizontal ? index(ship.row, ship.col + i) : index(ship.row + i, ship.col)));
}

/** True if the ship lies fully on the grid and clear of the other ships. */
export function canPlace(ships: Ship[], ship: Ship): boolean {
  const { length } = kindOf(ship.id);
  if (ship.row < 0 || ship.col < 0) return false;
  if (ship.horizontal ? ship.col + length > SIZE || ship.row >= SIZE : ship.row + length > SIZE || ship.col >= SIZE) return false;
  const taken = new Set(ships.filter((other) => other.id !== ship.id).flatMap(shipCells));
  return shipCells(ship).every((cell) => !taken.has(cell));
}

/** Places the whole fleet at random. */
export function randomFleet(random: () => number = Math.random): Ship[] {
  for (;;) {
    const ships: Ship[] = [];
    let ok = true;
    for (const kind of FLEET) {
      let placed = false;
      for (let attempt = 0; attempt < 200 && !placed; attempt += 1) {
        const horizontal = random() < 0.5;
        const ship: Ship = {
          id: kind.id,
          horizontal,
          row: Math.floor(random() * (horizontal ? SIZE : SIZE - kind.length + 1)),
          col: Math.floor(random() * (horizontal ? SIZE - kind.length + 1 : SIZE)),
        };
        if (canPlace(ships, ship)) {
          ships.push(ship);
          placed = true;
        }
      }
      if (!placed) ok = false;
    }
    if (ok) return ships;
  }
}

export function newWaters(ships: Ship[]): Waters {
  return { ships, shots: new Map() };
}

export function shipAt(waters: Waters, cell: number): Ship | undefined {
  return waters.ships.find((ship) => shipCells(ship).includes(cell));
}

export function isSunk(waters: Waters, ship: Ship): boolean {
  return shipCells(ship).every((cell) => waters.shots.get(cell) === "hit");
}

export function allSunk(waters: Waters): boolean {
  return waters.ships.every((ship) => isSunk(waters, ship));
}

export interface FireResult {
  waters: Waters;
  outcome: "miss" | "hit" | "sunk" | "repeat";
  /** The ship sunk by this shot. */
  sunk?: Ship;
}

/** Fires at a square. Firing at a square already called changes nothing. */
export function fire(waters: Waters, cell: number): FireResult {
  if (cell < 0 || cell >= SIZE * SIZE || waters.shots.has(cell)) return { waters, outcome: "repeat" };
  const ship = shipAt(waters, cell);
  const shots = new Map(waters.shots);
  shots.set(cell, ship ? "hit" : "miss");
  const next = { ...waters, shots };
  if (!ship) return { waters: next, outcome: "miss" };
  if (isSunk(next, ship)) return { waters: next, outcome: "sunk", sunk: ship };
  return { waters: next, outcome: "hit" };
}

// ---------- The computer admiral ----------

/**
 * What the shooter knows about the other side: which squares it has
 * called, the result, and which ships are sunk (and where, since a sunk
 * ship is shown).
 */
export interface Knowledge {
  shots: Map<number, Shot>;
  sunk: Ship[];
}

export function knowledgeOf(waters: Waters): Knowledge {
  return { shots: waters.shots, sunk: waters.ships.filter((ship) => isSunk(waters, ship)) };
}

const neighbours = (cell: number): number[] => {
  const row = Math.floor(cell / SIZE);
  const col = cell % SIZE;
  const result: number[] = [];
  if (row > 0) result.push(cell - SIZE);
  if (row < SIZE - 1) result.push(cell + SIZE);
  if (col > 0) result.push(cell - 1);
  if (col < SIZE - 1) result.push(cell + 1);
  return result;
};

function pick<T>(items: T[], random: () => number): T {
  return items[Math.floor(random() * items.length)];
}

/** Hits on ships not yet sunk: the computer should finish these off first. */
function openHits(knowledge: Knowledge): number[] {
  const sunkCells = new Set(knowledge.sunk.flatMap(shipCells));
  return [...knowledge.shots.entries()].filter(([cell, shot]) => shot === "hit" && !sunkCells.has(cell)).map(([cell]) => cell);
}

/**
 * For each square, in how many ways the ships still afloat could cover it
 * given everything known. Squares next to unfinished hits count for much
 * more, so the computer closes in on a wounded ship.
 */
export function heatMap(knowledge: Knowledge): number[] {
  const heat = new Array(SIZE * SIZE).fill(0);
  const afloat = FLEET.filter((kind) => !knowledge.sunk.some((ship) => ship.id === kind.id));
  const hits = new Set(openHits(knowledge));
  for (const kind of afloat) {
    for (const horizontal of [true, false]) {
      for (let row = 0; row < SIZE; row += 1) {
        for (let col = 0; col < SIZE; col += 1) {
          if (horizontal ? col + kind.length > SIZE : row + kind.length > SIZE) continue;
          const cells = Array.from({ length: kind.length }, (_, i) => (horizontal ? index(row, col + i) : index(row + i, col)));
          // A ship cannot lie over a miss or over a ship already sunk.
          if (cells.some((cell) => knowledge.shots.get(cell) === "miss" || (knowledge.shots.get(cell) === "hit" && !hits.has(cell)))) continue;
          const covered = cells.filter((cell) => hits.has(cell)).length;
          const weight = covered > 0 ? 1 + covered * 30 : 1;
          for (const cell of cells) if (!knowledge.shots.has(cell)) heat[cell] += weight;
        }
      }
    }
  }
  return heat;
}

/** The computer's shot. */
export function chooseShot(knowledge: Knowledge, level: Level, random: () => number = Math.random): number {
  const open = Array.from({ length: SIZE * SIZE }, (_, i) => i).filter((cell) => !knowledge.shots.has(cell));

  if (level === "easy") return pick(open, random);

  if (level === "medium") {
    // Target: finish a wounded ship, following a line once two hits show its direction.
    const hits = openHits(knowledge);
    if (hits.length > 0) {
      const lined = hits.filter((cell) => hits.some((other) => other !== cell && neighbours(cell).includes(other)));
      const candidates: number[] = [];
      for (const cell of lined.length > 0 ? lined : hits) {
        for (const next of neighbours(cell)) {
          if (knowledge.shots.has(next)) continue;
          if (lined.length > 0) {
            // Only along the line of hits.
            const partner = lined.find((other) => other !== cell && neighbours(cell).includes(other))!;
            const sameRow = Math.floor(partner / SIZE) === Math.floor(cell / SIZE);
            if (sameRow !== (Math.floor(next / SIZE) === Math.floor(cell / SIZE))) continue;
          }
          candidates.push(next);
        }
      }
      if (candidates.length > 0) return pick(candidates, random);
      const around = hits.flatMap(neighbours).filter((cell) => !knowledge.shots.has(cell));
      if (around.length > 0) return pick(around, random);
    }
    // Hunt: squares of one colour on a chessboard, since every ship covers at least two squares.
    const checker = open.filter((cell) => (Math.floor(cell / SIZE) + (cell % SIZE)) % 2 === 0);
    return pick(checker.length > 0 ? checker : open, random);
  }

  // Hard: the square most likely to hold a ship.
  const heat = heatMap(knowledge);
  let best = -1;
  let bestCells: number[] = [];
  for (const cell of open) {
    if (heat[cell] > best) {
      best = heat[cell];
      bestCells = [cell];
    } else if (heat[cell] === best) bestCells.push(cell);
  }
  return pick(bestCells.length > 0 ? bestCells : open, random);
}

/** Letters down the side and numbers across the top, as on the board game: "B7". */
export function squareName(cell: number): string {
  return `${"ABCDEFGHIJ"[Math.floor(cell / SIZE)]}${(cell % SIZE) + 1}`;
}
