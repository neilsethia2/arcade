/**
 * Hexagon maths for the Survival Race arena. Tiles are pointy-topped
 * hexagons addressed by "axial" coordinates (q, r), the usual way to number
 * a hex grid. World positions are x (left to right) and z (front to back).
 */

/** Distance from a tile's middle to one of its corners, in world units. */
export const HEX_RADIUS = 1.12;
const SQRT3 = Math.sqrt(3);

export interface Hex {
  q: number;
  r: number;
}

export function hexKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function hexToWorld(q: number, r: number): { x: number; z: number } {
  return { x: HEX_RADIUS * SQRT3 * (q + r / 2), z: HEX_RADIUS * 1.5 * r };
}

/** The tile a world position is over (whether or not that tile exists). */
export function worldToHex(x: number, z: number): Hex {
  const q = ((SQRT3 / 3) * x - z / 3) / HEX_RADIUS;
  const r = ((2 / 3) * z) / HEX_RADIUS;
  return roundHex(q, r);
}

function roundHex(q: number, r: number): Hex {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  // Avoid "-0" so keys stay tidy.
  return { q: rq + 0, r: rr + 0 };
}

/** How many steps apart two tiles are. */
export function hexDistance(a: Hex, b: Hex): number {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
}

/** Every tile within `rings` steps of the middle tile. */
export function hexDisc(rings: number): Hex[] {
  const tiles: Hex[] = [];
  for (let q = -rings; q <= rings; q += 1) {
    for (let r = Math.max(-rings, -q - rings); r <= Math.min(rings, -q + rings); r += 1) tiles.push({ q, r });
  }
  return tiles;
}
