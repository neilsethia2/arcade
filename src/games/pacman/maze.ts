/**
 * The Pac-Man maze: an original layout built to the classic rules. It is 28
 * tiles wide and 31 tall, left and right are mirror images, it has a tunnel
 * through each side, a chasers' house in the middle and a power pellet near
 * each corner, and no corridor ever dead-ends.
 *
 *   #  wall          .  dot            o  power pellet
 *   (space)  open floor with no dot (the middle of the maze)
 *   T  tunnel floor (wraps to the other side, and chasers slow down in it)
 *   -  the house door (only chasers pass)
 *   H  inside the house
 *   X  outside the maze (nothing is drawn)
 */
export const MAZE_ROWS: readonly string[] = [
  "############################",
  "#......#............#......#",
  "#.####.#.##########.#.####.#",
  "#o####.#.##########.#.####o#",
  "#..........................#",
  "#.##.####.########.####.##.#",
  "#.##.........##.........##.#",
  "#.####.##.##.##.##.##.####.#",
  "#......##..........##......#",
  "######.#####.##.#####.######",
  "XXXXX#.#####.##.#####.#XXXXX",
  "XXXXX#.##          ##.#XXXXX",
  "XXXXX#.## ###--### ##.#XXXXX",
  "XXXXX#.## #HHHHHH# ##.#XXXXX",
  "TTTTTT.   #HHHHHH#   .TTTTTT",
  "XXXXX#.## #HHHHHH# ##.#XXXXX",
  "XXXXX#.## ######## ##.#XXXXX",
  "XXXXX#.##          ##.#XXXXX",
  "XXXXX#.## ######## ##.#XXXXX",
  "######.## ######## ##.######",
  "#............##............#",
  "#.####.#####.##.#####.####.#",
  "#o..##................##..o#",
  "###.##.##.########.##.##.###",
  "#......##....##....##......#",
  "#.##########.##.##########.#",
  "#..........................#",
  "#.####.#.##########.#.####.#",
  "#.####.#.##########.#.####.#",
  "#......#............#......#",
  "############################",
];

export const COLS = 28;
export const ROWS = 31;

/** Where things start, in tiles. Half tiles mean "between two tiles". */
export const HERO_START = { x: 13.5, y: 22 };
/** The tile just above the door: where chasers leave the house and where eaten ones head back to. */
export const HOUSE_EXIT = { x: 13.5, y: 11 };
/** The middle of the house, where eaten chasers recover. */
export const HOUSE_CENTRE = { x: 13.5, y: 14 };
/** Where each chaser starts. The first starts outside; the others wait in the house. */
export const CHASER_STARTS = [
  { x: 13.5, y: 11 },
  { x: 13.5, y: 14 },
  { x: 11.5, y: 14 },
  { x: 15.5, y: 14 },
];
/** The corner each chaser heads for in "scatter" mode. They sit outside the maze so chasers circle the nearest block. */
export const SCATTER_CORNERS = [
  { x: 25, y: -3 },
  { x: 2, y: -3 },
  { x: 27, y: 32 },
  { x: 0, y: 32 },
];
/** The tile where the bonus fruit appears, just below the house. */
export const FRUIT_TILE = { x: 13.5, y: 17 };

export type Tile = "wall" | "dot" | "power" | "floor" | "tunnel" | "door" | "house" | "void";

const TILE_OF: Record<string, Tile> = {
  "#": "wall",
  ".": "dot",
  o: "power",
  " ": "floor",
  T: "tunnel",
  "-": "door",
  H: "house",
  X: "void",
};

export function tileAt(x: number, y: number): Tile {
  if (y < 0 || y >= ROWS) return "void";
  // Left and right wrap through the tunnel.
  const col = ((x % COLS) + COLS) % COLS;
  return TILE_OF[MAZE_ROWS[y][col]] ?? "void";
}

/** Tiles the hero may stand on. */
export function heroCanEnter(x: number, y: number): boolean {
  const tile = tileAt(x, y);
  return tile === "dot" || tile === "power" || tile === "floor" || tile === "tunnel";
}

/** The dots and pellets at the start of every board, as "x,y" keys. */
export function startingDots(): Map<string, "dot" | "power"> {
  const dots = new Map<string, "dot" | "power">();
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const tile = tileAt(x, y);
      if (tile === "dot" || tile === "power") dots.set(`${x},${y}`, tile);
    }
  }
  return dots;
}
