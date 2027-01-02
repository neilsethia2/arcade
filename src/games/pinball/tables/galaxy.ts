import { FIELD_MIDDLE, FIELD_RIGHT, MAIN_FLIPPERS, SHARED_SLINGS, SPINNER_Y, p, sharedLamps, sharedPosts, sharedRollovers, sharedWalls, topLanes } from "./common";
import type { LampDef, TableDef } from "./types";

/** Pinball Galaxy: planet bumpers, drop targets, comet targets and a black hole in the middle. */

const lanes = topLanes([3.4, 4.6, 5.8, 7.0]);
export const BLACK_HOLE = { x: FIELD_MIDDLE, y: 9.4 };

export const GALAXY_MISSION_IDS = ["mercury", "asteroids", "moon", "flare", "comet", "dive"] as const;
const MISSION_COLOURS = ["#c9c9e8", "#e0955a", "#eef0ff", "#ffb030", "#38e8ff", "#c04dff"];

const arrow = (id: string, x: number, y: number, colour: string, angle = 0, size = 0.75): LampDef => ({ id, shape: "arrow", x, y, size, colour, angle });
const circle = (id: string, x: number, y: number, size: number, colour: string): LampDef => ({ id, shape: "circle", x, y, size, colour });

export const GALAXY: TableDef = {
  id: "galaxy",
  name: "Pinball Galaxy",
  tagline: "Medium. Planet bumpers, a spinner in the orbit and a black hole in the middle. Lock two balls for multiball.",
  walls: [
    ...sharedWalls(),
    ...lanes.walls,
    // A sloping cap over the drop targets so balls roll off it.
    { points: [p(8.84, 10.62), p(FIELD_RIGHT, 11.0)], style: "guide", bounce: 0.4 },
  ],
  posts: [...sharedPosts(), ...lanes.posts],
  bumpers: [
    { x: 3.7, y: 14.4, r: 0.55, colour: "#ff5a2a", cap: "mars" },
    { x: 5.9, y: 14.4, r: 0.55, colour: "#2e8bff", cap: "neptune" },
    { x: 4.8, y: 12.6, r: 0.55, colour: "#ffc23a", cap: "saturn" },
  ],
  slings: SHARED_SLINGS,
  flippers: MAIN_FLIPPERS,
  banks: [{ id: "moon", colour: "#ff4fd8", symbol: "moon", targets: [8.6, 9.4, 10.2].map((y) => ({ x: 8.84, y, half: 0.33, normal: 180 })) }],
  standups: [11.3, 12.5].map((y, i) => ({ id: `comet${i}`, x: 1.42, y, half: 0.3, normal: 0, colour: "#38e8ff", symbol: "star" as const })),
  holes: [{ id: "blackHole", ...BLACK_HOLE, kind: "vortex", pull: 1.8, capture: 0.3, maxSpeed: 12, eject: [-115, -65], ejectSpeed: 9 }],
  spinners: [{ id: "spinner", y: SPINNER_Y, left: 0, right: 1.3 }],
  rollovers: [...sharedRollovers(), ...lanes.rollovers],
  topLanes: lanes.ids,
  ramps: [],
  discs: [],
  movers: [],
  lamps: [
    ...sharedLamps("#ff4fd8"),
    circle("extraBall", FIELD_MIDDLE, 5.05, 0.25, "#ff8a1f"),
    circle("lock1", FIELD_MIDDLE - 0.38, 6.2, 0.2, "#3dff8a"),
    circle("lock2", FIELD_MIDDLE + 0.38, 6.2, 0.2, "#3dff8a"),
    arrow("lockArrow", FIELD_MIDDLE, 7.25, "#3dff8a"),
    ...GALAXY_MISSION_IDS.map((id, index) => {
      const a = ((-60 + index * 60) * Math.PI) / 180;
      return circle(`mission-${id}`, BLACK_HOLE.x + Math.cos(a) * 1.35, BLACK_HOLE.y + Math.sin(a) * 1.35, 0.2, MISSION_COLOURS[index]);
    }),
    arrow("orbitArrow", 2.2, 8.15, "#38e8ff", 45, 0.8),
    ...[8.6, 9.4, 10.2].map((y, i): LampDef => ({ id: `moon${i}`, shape: "rect", x: 8.38, y, size: 0.16, colour: "#ff4fd8" })),
    circle("comet0", 1.95, 11.3, 0.15, "#38e8ff"),
    circle("comet1", 1.95, 12.5, 0.15, "#38e8ff"),
    circle("superSpinner", 0.65, 10.75, 0.17, "#ffe23f"),
    ...lanes.rollovers.map((lane) => circle(lane.id, lane.x, 16.3, 0.19, "#8fd8ff")),
  ],
};
