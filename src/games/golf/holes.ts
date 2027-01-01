/**
 * The nine holes of the Mini Golf course. Each is a closed outline of wall
 * (x to the right, y up the screen, in course units of about 10 cm), with
 * islands of wall inside, a tee and a cup, and any of: slopes that push the
 * ball, sand that slows it, water that costs a stroke, bumpers, and moving
 * obstacles.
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
