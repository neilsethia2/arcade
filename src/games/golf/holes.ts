/**
 * The Mini Golf courses. Each hole is a closed outline of wall (x to the
 * right, y up the screen, in course units of about 10 cm), with islands of
 * wall inside, a tee and a cup, and any of: slopes that push the ball, sand
 * that slows it, water that costs a stroke, bumpers, and moving obstacles.
 * The Adventure course adds pipes that carry the ball under a wall, dips
 * and humps, boost pads and a drawbridge that slides across the water.
 * Holes a player draws in the Course Builder come as squares of carpet
 * with walls round their edges instead of an outline.
 */

export interface P {
  x: number;
  y: number;
}

export interface Slope {
  outline: P[];
  /** The push, in units per second per second. */
  push: P;
}

export interface Spinner {
  x: number;
  y: number;
  /** Length of each arm. */
  arm: number;
  arms: number;
  /** Turns per second. */
  speed: number;
}

export interface Slider {
  /** A bar that slides back and forth between two points. */
  from: P;
  to: P;
  length: number;
  period: number;
  /** Direction of the bar itself (degrees). */
  angle: number;
}

/** A pipe: a ball rolling into its mouth comes out of the other end, heading the way the exit points. */
export interface Tunnel {
  from: P;
  to: P;
  /** Degrees. */
  exitAngle: number;
  r: number;
}

/** A round dip (strength above 0, it gathers the ball in) or hump (below 0, it throws the ball off). */
export interface Bowl {
  x: number;
  y: number;
  r: number;
  strength: number;
}

/** A platform over water that slides back and forth; a ball on it doesn't get wet. */
export interface Bridge {
  outline: P[];
  /** How far it slides from where it starts, and how long there and back takes. */
  move: P;
  period: number;
}

export interface Hole {
  name: string;
  par: number;
  outline: P[];
  islands: P[][];
  tee: P;
  cup: P;
  slopes: Slope[];
  sand: P[][];
  water: P[][];
  bumpers: Array<{ x: number; y: number; r: number }>;
  spinners: Spinner[];
  sliders: Slider[];
  tunnels?: Tunnel[];
  bowls?: Bowl[];
  bridges?: Bridge[];
  /** Strong slopes drawn as glowing arrows. */
  boosts?: Slope[];
  /** For a built hole: the squares of carpet (their lower-left corners), the walls round them, and solid blocks. */
  cells?: P[];
  extraWalls?: Array<[P, P]>;
  blocks?: P[][];
}

const p = (x: number, y: number): P => ({ x, y });
const rect = (x1: number, y1: number, x2: number, y2: number): P[] => [p(x1, y1), p(x2, y1), p(x2, y2), p(x1, y2)];

const base = { islands: [], slopes: [], sand: [], water: [], bumpers: [], spinners: [], sliders: [] };

export const HOLES: Hole[] = [
  { ...base, name: "The Warm-Up", par: 2, outline: rect(0, 0, 16, 4), tee: p(2, 2), cup: p(14, 2) },
  {
    ...base,
    name: "Dogleg",
    par: 3,
    outline: [p(0, 0), p(12, 0), p(12, 10), p(8, 10), p(8, 4), p(0, 4)],
    tee: p(2, 2),
    cup: p(10, 8.5),
  },
  {
    ...base,
    name: "The Block",
    par: 2,
    outline: rect(0, 0, 16, 6),
    islands: [rect(7, 1.6, 9, 4.4)],
    tee: p(2, 3),
    cup: p(14, 3),
  },
  {
    ...base,
    name: "Uphill",
    par: 3,
    outline: rect(0, 0, 18, 5),
    slopes: [{ outline: rect(6, 0, 12, 5), push: p(-5.5, 0) }],
    tee: p(2, 2.5),
    cup: p(15.5, 2.5),
  },
  {
    ...base,
    name: "The Windmill",
    par: 3,
    outline: rect(0, 0, 18, 6),
    islands: [rect(8, 0, 10, 2.4), rect(8, 3.6, 10, 6)],
    spinners: [{ x: 9, y: 3, arm: 1.6, arms: 4, speed: 0.35 }],
    tee: p(2, 3),
    cup: p(15.5, 3),
  },
  {
    ...base,
    name: "The Bunker",
    par: 3,
    outline: [p(0, 0), p(16, 0), p(16, 7), p(0, 7)],
    sand: [[p(9, 1.5), p(12.5, 1), p(13, 5.5), p(9.5, 6)]],
    islands: [rect(5, 0, 6, 4.5)],
    tee: p(2, 2),
    cup: p(14.5, 3.5),
  },
  {
    ...base,
    name: "The Bridge",
    par: 3,
    outline: rect(0, 0, 18, 7),
    water: [rect(6, 0, 11, 2.6), rect(6, 4.4, 11, 7)],
    tee: p(2, 3.5),
    cup: p(15.5, 3.5),
  },
  {
    ...base,
    name: "Pinball",
    par: 3,
    outline: [p(0, 0), p(16, 0), p(16, 8), p(0, 8)],
    bumpers: [
      { x: 6, y: 2.5, r: 0.7 },
      { x: 6, y: 5.5, r: 0.7 },
      { x: 9, y: 4, r: 0.7 },
      { x: 12, y: 2, r: 0.6 },
      { x: 12, y: 6, r: 0.6 },
    ],
    tee: p(2, 4),
    cup: p(14.5, 4),
  },
  {
    ...base,
    name: "The Finale",
    par: 4,
    outline: [p(0, 0), p(10, 0), p(10, 4), p(6, 4), p(6, 8), p(18, 8), p(18, 12), p(0, 12), p(0, 8), p(2, 8), p(2, 4), p(0, 4)],
    sliders: [{ from: p(12, 9), to: p(12, 11), length: 1.6, period: 2.6, angle: 90 }],
    slopes: [{ outline: rect(2, 4, 6, 8), push: p(0, -2.5) }],
    tee: p(8, 2),
    cup: p(16, 10),
  },
];

/** The Adventure course: harder holes with pipes, dips and humps, boosts and a drawbridge. */
export const ADVENTURE: Hole[] = [
  {
    ...base,
    name: "Fork in the Road",
    par: 3,
    outline: rect(0, 0, 18, 8),
    islands: [rect(5, 2.6, 13, 5.4)],
    sand: [rect(7, 0, 11, 2.6)],
    bumpers: [{ x: 9, y: 6.7, r: 0.45 }],
    tee: p(2, 4),
    cup: p(16, 4),
  },
  {
    ...base,
    name: "The Pipe",
    par: 2,
    outline: rect(0, 0, 16, 6),
    islands: [rect(7, 0, 8.2, 6)],
    tunnels: [{ from: p(5.6, 3), to: p(9.6, 3), exitAngle: 0, r: 0.5 }],
    tee: p(2, 3),
    cup: p(14, 3),
  },
  {
    ...base,
    name: "The Crater",
    par: 3,
    outline: rect(0, 0, 16, 9),
    bowls: [
      { x: 13, y: 4.5, r: 2, strength: 3 },
      { x: 8, y: 2.3, r: 1.9, strength: -7 },
      { x: 8, y: 6.7, r: 1.9, strength: -7 },
    ],
    tee: p(2, 4.5),
    cup: p(13, 4.5),
  },
  {
    ...base,
    name: "Drawbridge",
    par: 3,
    outline: rect(0, 0, 18, 7),
    water: [rect(7, 0, 11, 7)],
    bridges: [{ outline: rect(7, 0.2, 11, 2.4), move: p(0, 4.4), period: 5 }],
    tee: p(2, 3.5),
    cup: p(15.5, 3.5),
  },
  {
    ...base,
    name: "Zig Zag",
    par: 4,
    outline: [p(0, 0), p(14, 0), p(14, 10), p(0, 10), p(0, 7), p(11, 7), p(11, 3), p(0, 3)],
    boosts: [{ outline: rect(11, 3.4, 14, 6.6), push: p(0, 9) }],
    sand: [rect(4, 7, 6, 10)],
    tee: p(2, 1.5),
    cup: p(2, 8.5),
  },
  {
    ...base,
    name: "Twin Mills",
    par: 3,
    outline: rect(0, 0, 20, 6),
    islands: [rect(6, 0, 7.5, 2.2), rect(6, 3.8, 7.5, 6), rect(12.5, 0, 14, 2.2), rect(12.5, 3.8, 14, 6)],
    spinners: [
      { x: 6.75, y: 3, arm: 1.4, arms: 4, speed: 0.4 },
      { x: 13.25, y: 3, arm: 1.4, arms: 4, speed: -0.3 },
    ],
    tee: p(2, 3),
    cup: p(17.5, 3),
  },
  {
    ...base,
    name: "Island Green",
    par: 3,
    outline: rect(0, 0, 18, 10),
    water: [rect(7, 0, 18, 3), rect(7, 7, 18, 10), rect(7, 3, 9.5, 4.4), rect(7, 5.6, 9.5, 7)],
    bumpers: [{ x: 17, y: 5, r: 0.45 }],
    tee: p(2, 5),
    cup: p(14, 5),
  },
  {
    ...base,
    name: "Pinball Alley",
    par: 3,
    outline: rect(0, 0, 18, 8),
    boosts: [{ outline: rect(3, 3, 5, 5), push: p(12, 0) }],
    bumpers: [
      { x: 8, y: 2, r: 0.55 },
      { x: 8, y: 6, r: 0.55 },
      { x: 10.5, y: 4, r: 0.55 },
      { x: 13, y: 2.5, r: 0.5 },
      { x: 13, y: 5.5, r: 0.5 },
    ],
    sliders: [{ from: p(6, 1.2), to: p(6, 6.8), length: 1.6, period: 3, angle: 90 }],
    tee: p(1.5, 4),
    cup: p(16.5, 4),
  },
  {
    ...base,
    name: "Grand Finale",
    par: 4,
    outline: [p(0, 0), p(12, 0), p(12, 12), p(8, 12), p(8, 4), p(0, 4)],
    water: [rect(4.5, 0, 6.5, 1.3)],
    islands: [rect(8, 5.2, 9.1, 6.8), rect(10.9, 5.2, 12, 6.8)],
    spinners: [{ x: 10, y: 6, arm: 1.2, arms: 3, speed: 0.35 }],
    bowls: [{ x: 10, y: 10.2, r: 1.6, strength: 2.5 }],
    tee: p(2, 2),
    cup: p(10, 10.2),
  },
];

export const COURSES = { classic: HOLES, adventure: ADVENTURE } as const;
export type CourseId = keyof typeof COURSES | "mine";

