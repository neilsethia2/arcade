/**
 * The Pinball Galaxy table: where every wall, post, bumper, target and lane
 * sits. The rules (engine.ts) and the 3D drawing (scene.ts) both read this
 * one list, so what you see is exactly what the ball hits.
 *
 * Units: the table is 10 units wide (a real table is about 51 cm wide, so
 * one unit is about 5 cm) and 20 units long. x runs left to right, y runs
 * from the flippers (bottom) to the top arch. The plunger lane is the strip
 * on the right between x = 9.2 and x = 10.
 */

export interface Point {
  x: number;
  y: number;
}

export const TABLE_WIDTH = 10;
export const TABLE_LENGTH = 20;
/** The playing area's right edge: the wall between it and the plunger lane. */
export const FIELD_RIGHT = 9.2;
/** The playing area's middle, which the flippers and slings are mirrored around. */
export const FIELD_MIDDLE = FIELD_RIGHT / 2;
export const BALL_RADIUS = 0.27;

/** The plunger lane: the ball sits in the middle of it on top of the plunger. */
export const LANE_X = 9.6;
export const PLUNGER_REST = 1.0;
export const PLUNGER_TRAVEL = 0.7;
/** The top of the wall between the plunger lane and the playing area. */
export const LANE_TOP = 13.8;
/** A ball above this height has cleared the gate at the top of the plunger lane. */
export const GATE_TOP = 14.6;

/** The top arch is half a circle. */
export const ARCH = { x: 5, y: 15, r: 5 };
/** The inside wall of the left orbit follows a smaller circle round the same middle. */
export const ORBIT_INNER_R = 3.7;

export type WallStyle = "outer" | "rail" | "gate" | "guide" | "laneGuide";

export interface Wall {
  points: Point[];
  style: WallStyle;
  bounce: number;
  /** A one-way wall only stops a ball on its left-hand side (looking from the first point to the second). */
  oneWay?: boolean;
}

function arc(cx: number, cy: number, r: number, fromDeg: number, toDeg: number, steps: number): Point[] {
  const points: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    points.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return points;
}

const p = (x: number, y: number): Point => ({ x, y });
/** Mirrors a point from the left half of the playing area to the right half. */
const mirror = (point: Point): Point => ({ x: FIELD_RIGHT - point.x, y: point.y });

/** The curve at the bottom of the left orbit. */
export const ORBIT_CURVE = { x: 1.2, y: 9.8, r: 1.2 };
/** Where the inside wall of the orbit starts. */
export const ORBIT_WALL_FOOT = { x: 1.3, y: 10.4 };

export const ORBIT_TOP_END = arc(ARCH.x, ARCH.y, ORBIT_INNER_R, 128, 128, 1)[0];

export const WALLS: Wall[] = [
  // The outside of the cabinet: right side, the arch over the top, and the left side, where a
  // curve at the bottom of the orbit turns balls coming down it back out across the table.
  {
    points: [
      p(10, -1),
      p(10, 15),
      ...arc(ARCH.x, ARCH.y, ARCH.r, 0, 180, 60).slice(1),
      ...arc(ORBIT_CURVE.x, ORBIT_CURVE.y, ORBIT_CURVE.r, 180, 272, 12),
      p(0.95, 6.9),
      p(0, 6.5),
      p(0, -1),
    ],
    style: "outer",
    bounce: 0.42,
  },
  // The wall between the playing area and the plunger lane.
  { points: [p(FIELD_RIGHT, 0.3), p(FIELD_RIGHT, LANE_TOP)], style: "rail", bounce: 0.4 },
  // The one-way gate at the top of the plunger lane: balls go out, never back in.
  { points: [p(FIELD_RIGHT, LANE_TOP), p(10, 14.5)], style: "gate", bounce: 0.3, oneWay: true },
  // The inside wall of the left orbit.
  { points: [p(ORBIT_WALL_FOOT.x, ORBIT_WALL_FOOT.y), p(1.3, 15), ...arc(ARCH.x, ARCH.y, ORBIT_INNER_R, 180, 128, 14).slice(1)], style: "guide", bounce: 0.5 },
  // The three top lanes are split by four short guides.
  ...[3.4, 4.6, 5.8, 7.0].map((x): Wall => ({ points: [p(x, 16.2), p(x, 17.4)], style: "laneGuide", bounce: 0.45 })),
  // Inlane guides: the wall between each inlane and outlane, bending down to feed its flipper.
  { points: [p(0.7, 5.5), p(0.7, 3.2), p(2.95, 2.66)], style: "guide", bounce: 0.45 },
  { points: [p(0.7, 5.5), p(0.7, 3.2), p(2.95, 2.66)].map(mirror), style: "guide", bounce: 0.45 },
  // A short deflector on the right wall that turns balls sliding down it into the inlane.
  { points: [p(FIELD_RIGHT, 7.6), p(8.6, 6.6)], style: "guide", bounce: 0.45 },
  // A sloping cap over the drop targets so balls roll off it.
  { points: [p(8.84, 10.62), p(FIELD_RIGHT, 11.0)], style: "guide", bounce: 0.4 },
];

export interface Post {
  x: number;
  y: number;
  r: number;
  rubber: boolean;
}

export const POSTS: Post[] = [
  { x: 0.7, y: 5.5, r: 0.14, rubber: true },
  { ...mirror(p(0.7, 5.5)), r: 0.14, rubber: true },
  { ...ORBIT_WALL_FOOT, r: 0.14, rubber: true },
  { ...ORBIT_TOP_END, r: 0.12, rubber: true },
  ...[3.4, 4.6, 5.8, 7.0].flatMap((x): Post[] => [
    { x, y: 17.4, r: 0.1, rubber: false },
    { x, y: 16.2, r: 0.1, rubber: false },
  ]),
];

/** The three pop bumpers, each painted as a different planet. */
export const BUMPERS = [
  { x: 3.7, y: 14.4, r: 0.55, planet: "mars" },
  { x: 5.9, y: 14.4, r: 0.55, planet: "neptune" },
  { x: 4.8, y: 12.6, r: 0.55, planet: "saturn" },
] as const;

/** Slingshots: triangles above the inlanes. The kicking face runs from `top` to `foot`. */
export interface Sling {
  side: "left" | "right";
  top: Point;
  back: Point;
  foot: Point;
}

const LEFT_SLING = { top: p(1.5, 5.7), back: p(1.5, 4.15), foot: p(2.45, 3.7) };
export const SLINGS: Sling[] = [
  { side: "left", ...LEFT_SLING },
  { side: "right", top: mirror(LEFT_SLING.top), back: mirror(LEFT_SLING.back), foot: mirror(LEFT_SLING.foot) },
];

/** Flippers: where each one turns, how long it is, and its resting and raised angles (degrees, anticlockwise from pointing right). */
export interface FlipperDef {
  side: "left" | "right";
  pivot: Point;
  length: number;
  baseRadius: number;
  tipRadius: number;
  restAngle: number;
  upAngle: number;
}

export const FLIPPERS: FlipperDef[] = [
  { side: "left", pivot: p(2.78, 2.4), length: 1.5, baseRadius: 0.27, tipRadius: 0.13, restAngle: -30, upAngle: 28 },
  { side: "right", pivot: mirror(p(2.78, 2.4)), length: 1.5, baseRadius: 0.27, tipRadius: 0.13, restAngle: 210, upAngle: 152 },
];

/** The three drop targets along the right wall, facing left. */
export const DROP_TARGET_FACE_X = 8.84;
export const DROP_TARGET_HALF = 0.33;
export const DROP_TARGETS = [8.6, 9.4, 10.2].map((y) => ({ x: DROP_TARGET_FACE_X, y }));

/** The two comet targets on the orbit wall, facing right. */
export const STANDUP_FACE_X = 1.42;
export const STANDUP_HALF = 0.3;
export const STANDUPS = [11.3, 12.5].map((y) => ({ x: STANDUP_FACE_X, y }));

/** The black hole in the middle: it pulls the ball in and swallows slow ones. */
export const BLACK_HOLE = { x: FIELD_MIDDLE, y: 9.4, pull: 1.8, capture: 0.3 };

/** Rollover switches: the ball sets them off by rolling over them. */
export const TOP_LANES = [4.0, 5.2, 6.4].map((x) => ({ x, y: 16.8 }));
export const INLANES = [p(1.1, 4.6), mirror(p(1.1, 4.6))];
export const OUTLANES = [p(0.35, 4.0), mirror(p(0.35, 4.0))];
/** The spinner hangs across the orbit. */
export const SPINNER = { y: 11.6, left: 0, right: 1.3 };
/** A switch high in the orbit: a ball rolling up past it has made the orbit shot. */
export const ORBIT_SWITCH = p(0.65, 13.5);

/** Where a drained ball is gone for good. */
export const DRAIN_Y = -0.6;
