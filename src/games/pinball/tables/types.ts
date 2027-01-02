/**
 * What a pinball table is made of. Every table is a list of these parts;
 * the physics (engine.ts) and the 3D drawing (scene.ts) both read it, so
 * what you see is exactly what the ball hits.
 *
 * Units: the cabinet is 10 units wide and 20 long (one unit is about 5 cm
 * on a real machine). x runs left to right, y from the flippers to the top.
 */

export interface Point {
  x: number;
  y: number;
}

export type TableId = "galaxy" | "monster" | "shark";

export type WallStyle = "outer" | "rail" | "gate" | "guide" | "laneGuide";

export interface Wall {
  points: Point[];
  style: WallStyle;
  bounce: number;
  /** A one-way wall only stops a ball on its left-hand side (looking from the first point to the second), moving into it. */
  oneWay?: boolean;
}

export interface Post {
  x: number;
  y: number;
  r: number;
  rubber: boolean;
}

export interface Bumper {
  x: number;
  y: number;
  r: number;
  /** Colour of the bumper's body and glow. */
  colour: string;
  /** Which picture goes on its cap (see the table's art). */
  cap: string;
}

/** A slingshot: a triangle whose kicking face runs from `top` to `foot`. */
export interface Sling {
  side: "left" | "right";
  top: Point;
  back: Point;
  foot: Point;
}

export interface FlipperDef {
  /** Which button works it. */
  button: "left" | "right";
  pivot: Point;
  length: number;
  baseRadius: number;
  tipRadius: number;
  /** Degrees, anticlockwise from pointing right. */
  restAngle: number;
  upAngle: number;
}

/** A target: a flat face the ball hits. `normal` is the direction the face looks, in degrees. */
export interface TargetDef {
  x: number;
  y: number;
  half: number;
  normal: number;
}

/** A row of drop targets that fall when hit and pop back up once all are down. */
export interface DropBank {
  id: string;
  targets: TargetDef[];
  colour: string;
  symbol: "star" | "moon" | "barrel" | "bolt";
}

export interface StandupDef extends TargetDef {
  id: string;
  colour: string;
  symbol: "star" | "moon" | "barrel" | "bolt";
}

/**
 * A hole in the playfield. A "vortex" pulls balls in from around it (the
 * black hole); a "scoop" only takes a ball rolling straight into it.
 */
export interface HoleDef {
  id: string;
  x: number;
  y: number;
  kind: "vortex" | "scoop";
  /** How far the pull reaches (vortex only). */
  pull: number;
  capture: number;
  /** A ball faster than this skims past instead of dropping in. */
  maxSpeed: number;
  /** Directions (degrees) it may spit the ball out in, and how hard. */
  eject: number[];
  ejectSpeed: number;
  /** For a hole that rides on a moving toy: the toy's id. */
  rides?: string;
  /** How a vortex is drawn: a black hole (the default) or a whirlpool of water. */
  look?: "blackHole" | "whirlpool";
}

/**
 * A kickback: when lit, a ball rolling down this outlane is fired straight
 * back up it instead of draining. It goes out once used, until lit again.
 */
export interface KickbackDef {
  id: string;
  /** The outlane rollover it sits on. */
  rollover: string;
  /** Where across the lane the ball is lined up before it's fired, so it clears the posts. */
  x: number;
  speed: number;
}

/** A post between the flippers that pops up to stop the ball draining down the middle. */
export interface CenterPostDef {
  x: number;
  y: number;
  r: number;
}

export interface SpinnerDef {
  id: string;
  y: number;
  left: number;
  right: number;
}

/** A switch under the playfield that the ball rolls over. `direction` 1 only counts balls rolling up the table, -1 only down. */
export interface RolloverDef {
  id: string;
  x: number;
  y: number;
  r: number;
  direction?: 1 | -1;
}

/**
 * A raised wire ramp. The ball enters across the mouth (between the two
 * mouth points, rolling up the table), rides the ramp's path, and drops
 * off its end. If it is too slow to climb over the top it rolls back out.
 */
export interface RampDef {
  id: string;
  name: string;
  mouth: [Point, Point];
  /** The centre line of the ramp, from the mouth to where it drops the ball. */
  path: Point[];
  /** Height of the highest point above the playfield. */
  height: number;
  /** Where along the path (0 to 1) the highest point is. */
  crest: number;
  colour: string;
}

/** A round plate set into the playfield that spins and flings the ball sideways. */
export interface DiscDef {
  x: number;
  y: number;
  r: number;
  /** Turns per second, positive anticlockwise. */
  spin: number;
}

/** A toy that slides side to side and can be hit, such as the shark. */
export interface MoverDef {
  id: string;
  y: number;
  from: number;
  to: number;
  r: number;
  /** Seconds for one trip across and back. */
  period: number;
}

export type LampShape = "circle" | "arrow" | "rect";

export interface LampDef {
  id: string;
  shape: LampShape;
  x: number;
  y: number;
  /** Radius for a circle, height for an arrow, width for a rect. */
  size: number;
  colour: string;
  /** Degrees (arrows point up at 0, turning anticlockwise). */
  angle?: number;
}

export interface TableDef {
  id: TableId;
  name: string;
  tagline: string;
  walls: Wall[];
  posts: Post[];
  bumpers: Bumper[];
  slings: Sling[];
  flippers: FlipperDef[];
  banks: DropBank[];
  standups: StandupDef[];
  holes: HoleDef[];
  spinners: SpinnerDef[];
  rollovers: RolloverDef[];
  /** Ids of the top-lane rollovers, left to right (they light, and flipping shifts them). */
  topLanes: string[];
  ramps: RampDef[];
  discs: DiscDef[];
  movers: MoverDef[];
  kickbacks?: KickbackDef[];
  centerPost?: CenterPostDef;
  lamps: LampDef[];
}
