import { FIELD_MIDDLE, SHARED_SLINGS, SPINNER_Y, mainFlippers, p, sharedLamps, sharedPosts, sharedRollovers, sharedWalls, topLanes } from "./common";
import type { LampDef, TableDef, Wall } from "./types";

/**
 * Shark Bay: a shark toy patrols the top of the table. Hit it to hook it,
 * shoot its open mouth for multiball, finish the missions and survive the
 * Hunt. A boat scoop gives out mystery awards. All original.
 *
 * How it plays differently: the hardest table. Short flippers, but a
 * Lifeguard post pops up between them at the start of each ball and during
 * multiball, and orbit shots light a whirlpool in the middle that swallows
 * the ball and spins it out somewhere new.
 */

const lanes = topLanes([5.0, 6.2, 7.4, 8.6], 16.6);
export const SHARK = { id: "shark", y: 16.6, from: 2.9, to: 4.15, r: 0.7, period: 7 };
export const BOAT = { x: 8.35, y: 11.9 };
export const BARRELS = [3.9, 4.6, 5.3];
export const WHIRLPOOL = { x: FIELD_MIDDLE, y: 7.55 };

const circle = (id: string, x: number, y: number, size: number, colour: string): LampDef => ({ id, shape: "circle", x, y, size, colour });
const arrow = (id: string, x: number, y: number, colour: string, angle = 0, size = 0.75): LampDef => ({ id, shape: "arrow", x, y, size, colour, angle });

function pocket(left: number, right: number, bottom: number, top: number): Wall {
  return { points: [p(left, bottom), p(left, top), p(right, top), p(right, bottom)], style: "guide", bounce: 0.35 };
}

export const SHARK_MISSIONS = ["chum", "barrels", "radio"] as const;

export const SHARK_BAY: TableDef = {
  id: "shark",
  name: "Shark Bay",
  tagline: "Hard. Short flippers and a moving shark, but a pop-up Lifeguard post and a whirlpool that spins the ball somewhere new.",
  walls: [
    ...sharedWalls(),
    ...lanes.walls,
    // Ramp mouths.
    pocket(2.45, 3.55, 10.9, 11.9),
    pocket(5.95, 7.05, 10.6, 11.6),
    // The boat scoop: open to the left, with a sloping roof so balls roll off it.
    { points: [p(7.9, 12.35), p(8.8, 12.75), p(8.8, 11.45), p(8.2, 11.45)], style: "guide", bounce: 0.35 },
    // A slope from the orbit wall onto the top flipper, so balls roll onto it instead of wedging beside it.
    { points: [p(1.3, 14.4), p(1.78, 13.97)], style: "guide", bounce: 0.4 },
    // A ridge behind the barrel targets.
    { points: [p(3.5, 9.82), p(4.6, 10.25), p(5.7, 9.82)], style: "guide", bounce: 0.4 },
  ],
  posts: [...sharedPosts(), ...lanes.posts],
  bumpers: [
    { x: 5.6, y: 14.0, r: 0.5, colour: "#ff7a1a", cap: "buoy" },
    { x: 7.2, y: 14.3, r: 0.5, colour: "#ffffff", cap: "buoy" },
    { x: 6.45, y: 12.75, r: 0.5, colour: "#ff3048", cap: "buoy" },
  ],
  slings: SHARED_SLINGS,
  flippers: [...mainFlippers(1.4), { button: "left", pivot: p(1.75, 13.7), length: 1.15, baseRadius: 0.24, tipRadius: 0.12, restAngle: -25, upAngle: 18 }],
  banks: [{ id: "barrels", colour: "#ffb13b", symbol: "barrel", targets: BARRELS.map((x) => ({ x, y: 9.5, half: 0.3, normal: -90 })) }],
  standups: [11.3, 12.5].map((y, i) => ({ id: `radio${i}`, x: 1.42, y, half: 0.3, normal: 0, colour: "#3dff8a", symbol: "bolt" as const })),
  holes: [
    { id: "boat", ...BOAT, kind: "scoop", pull: 0, capture: 0.36, maxSpeed: 18, eject: [-128], ejectSpeed: 9 },
    { id: "whirlpool", ...WHIRLPOOL, kind: "vortex", pull: 1.45, capture: 0.3, maxSpeed: 11, eject: [-150, -30, -115, -65], ejectSpeed: 9.5, look: "whirlpool" },
    { id: "mouth", x: SHARK.from, y: SHARK.y - 0.35, kind: "scoop", pull: 0, capture: 0.45, maxSpeed: 20, eject: [-80, -100], ejectSpeed: 9, rides: "shark" },
  ],
  spinners: [{ id: "spinner", y: SPINNER_Y, left: 0, right: 1.3 }],
  rollovers: [...sharedRollovers(), ...lanes.rollovers],
  topLanes: lanes.ids,
  ramps: [
    {
      id: "dockRamp",
      name: "Dock ramp",
      mouth: [p(2.45, 11.1), p(3.55, 11.1)],
      path: [p(3.0, 11.2), p(2.9, 13.4), p(2.2, 15.5), p(1.9, 17.3), p(3.0, 18.9), p(5.0, 19.4), p(7.0, 18.9), p(8.4, 17.2), p(8.75, 14.5), p(8.6, 10.5), p(8.2, 7.3), p(8.1, 5.9)],
      height: 2.3,
      crest: 0.42,
      colour: "#ffb13b",
    },
    {
      id: "loopRamp",
      name: "Loop ramp",
      mouth: [p(5.95, 10.8), p(7.05, 10.8)],
      path: [p(6.5, 10.9), p(7.2, 13.0), p(8.0, 15.2), p(7.6, 17.2), p(6.0, 18.4), p(4.0, 18.5), p(2.4, 17.6), p(1.9, 15.5), p(2.0, 12.0), p(1.8, 8.8), p(1.35, 7.2), p(1.1, 5.9)],
      height: 3.0,
      crest: 0.32,
      colour: "#38e8ff",
    },
  ],
  discs: [],
  movers: [SHARK],
  centerPost: { x: FIELD_MIDDLE, y: 1.05, r: 0.2 },
  lamps: [
    ...sharedLamps("#38e8ff"),
    circle("extraBall", FIELD_MIDDLE, 5.05, 0.25, "#ff8a1f"),
    arrow("dockArrow", 3.0, 10.25, "#ffb13b"),
    arrow("loopArrow", 6.5, 9.95, "#38e8ff"),
    arrow("orbitArrow", 2.2, 8.15, "#3dff8a", 45, 0.8),
    arrow("boatArrow", 7.45, 11.5, "#ffffff", 60, 0.6),
    arrow("sharkArrow", FIELD_MIDDLE - 0.9, 12.3, "#ff3048", 25, 0.8),
    ...BARRELS.map((x, i) => circle(`barrel${i}`, x, 8.85, 0.15, "#ffb13b")),
    circle("radio0", 1.95, 11.3, 0.15, "#3dff8a"),
    circle("radio1", 1.95, 12.5, 0.15, "#3dff8a"),
    // Missions and hooks sit in a ring round the whirlpool; the Hunt lamp glows in its eye.
    ...SHARK_MISSIONS.map((id, i) => {
      const a = ((200 + i * 70) * Math.PI) / 180;
      return circle(`mission-${id}`, WHIRLPOOL.x + Math.cos(a) * 1.28, WHIRLPOOL.y + Math.sin(a) * 1.28, 0.19, ["#ff3048", "#ffb13b", "#3dff8a"][i]);
    }),
    ...[1, 2, 3].map((n) => {
      const a = ((160 - (n - 1) * 70) * Math.PI) / 180;
      return circle(`hook${n}`, WHIRLPOOL.x + Math.cos(a) * 1.28, WHIRLPOOL.y + Math.sin(a) * 1.28, 0.14, "#ffffff");
    }),
    circle("hunt", FIELD_MIDDLE, 5.95, 0.26, "#ff3048"),
    circle("lifeguard", FIELD_MIDDLE, 1.55, 0.13, "#ff3048"),
    ...lanes.rollovers.map((lane) => circle(lane.id, lane.x, 16.1, 0.19, "#38e8ff")),
  ],
};
