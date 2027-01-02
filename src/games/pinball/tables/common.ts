import type { FlipperDef, LampDef, Point, Post, RolloverDef, Sling, Wall } from "./types";

/**
 * The parts every table shares: the same cabinet (the arch over the top,
 * the plunger lane on the right, the one-way gate) and the same lower
 * playfield (two flippers, two slingshots, inlanes and outlanes). Real
 * machines share these too; what changes is the upper playfield.
 */

export const TABLE_WIDTH = 10;
export const TABLE_LENGTH = 20;
/** The playing area's right edge: the wall between it and the plunger lane. */
export const FIELD_RIGHT = 9.2;
export const FIELD_MIDDLE = FIELD_RIGHT / 2;
export const BALL_RADIUS = 0.27;
export const LANE_X = 9.6;
export const PLUNGER_REST = 1.0;
export const PLUNGER_TRAVEL = 0.7;
/** The top of the wall between the plunger lane and the playing area. */
export const LANE_TOP = 13.8;
/** A ball above this height has cleared the gate at the top of the plunger lane. */
export const GATE_TOP = 14.6;
export const ARCH = { x: 5, y: 15, r: 5 };
export const DRAIN_Y = -0.6;

export const p = (x: number, y: number): Point => ({ x, y });
/** Mirrors a point from the left half of the playing area to the right half. */
export const mirror = (point: Point): Point => ({ x: FIELD_RIGHT - point.x, y: point.y });

export function arc(cx: number, cy: number, r: number, fromDeg: number, toDeg: number, steps: number): Point[] {
  const points: Point[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    points.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return points;
}

/** The left orbit, used by every table: a curve at the bottom that turns balls coming down it back across the table. */
export const ORBIT_CURVE = { x: 1.2, y: 9.8, r: 1.2 };
export const ORBIT_WALL_FOOT = p(1.3, 10.4);
export const ORBIT_INNER_R = 3.7;
export const ORBIT_TOP_END = arc(ARCH.x, ARCH.y, ORBIT_INNER_R, 128, 128, 1)[0];
export const ORBIT_SWITCH = p(0.65, 13.5);
export const SPINNER_Y = 11.6;

/** The outside of the cabinet, with the orbit curve at the bottom left. */
export function outerWall(): Wall {
  return {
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
  };
}

/** The walls every table shares. */
export function sharedWalls(): Wall[] {
  return [
    outerWall(),
    { points: [p(FIELD_RIGHT, 0.3), p(FIELD_RIGHT, LANE_TOP)], style: "rail", bounce: 0.4 },
    { points: [p(FIELD_RIGHT, LANE_TOP), p(10, 14.5)], style: "gate", bounce: 0.3, oneWay: true },
    // The inside wall of the left orbit.
    { points: [ORBIT_WALL_FOOT, p(1.3, 15), ...arc(ARCH.x, ARCH.y, ORBIT_INNER_R, 180, 128, 14).slice(1)], style: "guide", bounce: 0.5 },
    // Inlane guides.
    { points: [p(0.7, 5.5), p(0.7, 3.2), p(2.95, 2.66)], style: "guide", bounce: 0.45 },
    { points: [p(0.7, 5.5), p(0.7, 3.2), p(2.95, 2.66)].map(mirror), style: "guide", bounce: 0.45 },
    // A short deflector on the right wall that turns balls sliding down it into the inlane.
    { points: [p(FIELD_RIGHT, 7.6), p(8.6, 6.6)], style: "guide", bounce: 0.45 },
  ];
}

export function sharedPosts(): Post[] {
  return [
    { x: 0.7, y: 5.5, r: 0.14, rubber: true },
    { ...mirror(p(0.7, 5.5)), r: 0.14, rubber: true },
    { ...ORBIT_WALL_FOOT, r: 0.14, rubber: true },
    { ...ORBIT_TOP_END, r: 0.12, rubber: true },
  ];
}

/** Top lanes: guides between them, rounded posts on the guides' ends, and a rollover in each lane. */
export function topLanes(guides: number[], y = 16.8): { walls: Wall[]; posts: Post[]; rollovers: RolloverDef[]; ids: string[] } {
  const walls = guides.map((x): Wall => ({ points: [p(x, y - 0.6), p(x, y + 0.6)], style: "laneGuide", bounce: 0.45 }));
  const posts = guides.flatMap((x): Post[] => [
    { x, y: y + 0.6, r: 0.1, rubber: false },
    { x, y: y - 0.6, r: 0.1, rubber: false },
  ]);
  const rollovers: RolloverDef[] = [];
  for (let i = 0; i + 1 < guides.length; i += 1) rollovers.push({ id: `lane${i}`, x: (guides[i] + guides[i + 1]) / 2, y, r: 0.35 });
  return { walls, posts, rollovers, ids: rollovers.map((rollover) => rollover.id) };
}

const LEFT_SLING = { top: p(1.5, 5.7), back: p(1.5, 4.15), foot: p(2.45, 3.7) };
export const SHARED_SLINGS: Sling[] = [
  { side: "left", ...LEFT_SLING },
  { side: "right", top: mirror(LEFT_SLING.top), back: mirror(LEFT_SLING.back), foot: mirror(LEFT_SLING.foot) },
];

/** The two main flippers. Tables differ in flipper length: longer is easier to control, shorter is harder. */
export function mainFlippers(length = 1.5): FlipperDef[] {
  return [
    { button: "left", pivot: p(2.78, 2.4), length, baseRadius: 0.27, tipRadius: 0.13, restAngle: -30, upAngle: 28 },
    { button: "right", pivot: mirror(p(2.78, 2.4)), length, baseRadius: 0.27, tipRadius: 0.13, restAngle: 210, upAngle: 152 },
  ];
}

export const MAIN_FLIPPERS: FlipperDef[] = mainFlippers();

export const INLANES = [p(1.1, 4.6), mirror(p(1.1, 4.6))];
export const OUTLANES = [p(0.35, 4.0), mirror(p(0.35, 4.0))];

export function sharedRollovers(): RolloverDef[] {
  return [
    { id: "inlane0", ...INLANES[0], r: 0.4, direction: -1 },
    { id: "inlane1", ...INLANES[1], r: 0.4, direction: -1 },
    { id: "outlane0", ...OUTLANES[0], r: 0.4, direction: -1 },
    { id: "outlane1", ...OUTLANES[1], r: 0.4, direction: -1 },
    { id: "orbit", ...ORBIT_SWITCH, r: 0.6, direction: 1 },
  ];
}

/** The lamps in the same place on every table: shoot again, the bonus multipliers, the lanes at the bottom. */
export function sharedLamps(laneColour: string): LampDef[] {
  return [
    { id: "shootAgain", shape: "circle", x: FIELD_MIDDLE, y: 3.25, size: 0.3, colour: "#ff3048" },
    ...[2, 3, 4, 5, 6].map((m, i): LampDef => ({ id: `bonus${m}`, shape: "circle", x: FIELD_MIDDLE - 1 + i * 0.5, y: 4.2, size: 0.17, colour: "#ffd23f" })),
    { id: "inlane0", shape: "circle", x: INLANES[0].x, y: 5.05, size: 0.14, colour: laneColour },
    { id: "inlane1", shape: "circle", x: INLANES[1].x, y: 5.05, size: 0.14, colour: laneColour },
    { id: "outlane0", shape: "circle", x: OUTLANES[0].x, y: 4.75, size: 0.14, colour: "#ffd23f" },
    { id: "outlane1", shape: "circle", x: OUTLANES[1].x, y: 4.75, size: 0.14, colour: "#ffd23f" },
  ];
}
