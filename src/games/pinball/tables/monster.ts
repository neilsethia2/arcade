import { FIELD_MIDDLE, FIELD_RIGHT, OUTLANES, SHARED_SLINGS, mainFlippers, p, sharedLamps, sharedPosts, sharedRollovers, sharedWalls, topLanes } from "./common";
import type { LampDef, TableDef, Wall } from "./types";

/**
 * Monster Catch: find a wild creature, battle it with ramp and orbit shots,
 * then catch it in the Catch Orb. Two crossing wire ramps, a spinning disc
 * in the middle and a third flipper up on the right. All creatures are
 * original.
 *
 * How it plays differently: the friendliest table. Longer flippers, a Zap
 * Saver kickback in the left outlane that fires drained balls back up, and
 * no spinner in the orbit, so orbit shots fly round fast.
 */

const lanes = topLanes([3.4, 4.6, 5.8, 7.0]);
export const DISC = { x: FIELD_MIDDLE, y: 8.2, r: 0.85 };
export const CATCH_ORB = { x: 2.25, y: 13.75 };

/** The creatures to catch, in the order their lamps sit round the disc. */
export const CREATURES = [
  { id: "zapsquirrel", name: "Zapscurry", colour: "#8a7dff" },
  { id: "leaf", name: "Sproutle", colour: "#5fd068" },
  { id: "ember", name: "Cindermole", colour: "#ff6a2a" },
  { id: "bubble", name: "Bubblefin", colour: "#38b6ff" },
  { id: "rock", name: "Pebblebun", colour: "#b08a6a" },
  { id: "wind", name: "Gustowl", colour: "#c9e9ff" },
  { id: "frost", name: "Frostpip", colour: "#8ff0ff" },
  { id: "glow", name: "Lumimoth", colour: "#d27bff" },
] as const;

/** A U-shaped pocket on the playfield that leads into a ramp or a scoop. */
function pocket(left: number, right: number, bottom: number, top: number): Wall {
  return { points: [p(left, bottom), p(left, top), p(right, top), p(right, bottom)], style: "guide", bounce: 0.35 };
}

const circle = (id: string, x: number, y: number, size: number, colour: string): LampDef => ({ id, shape: "circle", x, y, size, colour });
const arrow = (id: string, x: number, y: number, colour: string, angle = 0, size = 0.75): LampDef => ({ id, shape: "arrow", x, y, size, colour, angle });

export const MONSTER: TableDef = {
  id: "monster",
  name: "Monster Catch",
  tagline: "Easy. Long flippers, a spinning disc and a kickback that saves a drained ball. Battle creatures on two ramps, then catch them.",
  walls: [
    ...sharedWalls(),
    ...lanes.walls,
    { points: [p(8.84, 10.62), p(FIELD_RIGHT, 11.0)], style: "guide", bounce: 0.4 },
    // Ramp mouths and the Catch Orb pocket.
    pocket(2.5, 3.6, 10.8, 11.9),
    pocket(5.85, 6.95, 11.0, 12.1),
    pocket(1.85, 2.65, 13.35, 14.3),
    // A slope from the right wall onto the top flipper, so balls dropping from the gate roll onto it.
    { points: [p(FIELD_RIGHT, 13.6), p(8.92, 13.12)], style: "guide", bounce: 0.4 },
  ],
  posts: [...sharedPosts(), ...lanes.posts],
  bumpers: [
    { x: 4.0, y: 14.55, r: 0.5, colour: "#ffd23f", cap: "spark" },
    { x: 5.9, y: 14.65, r: 0.5, colour: "#ff6a2a", cap: "flame" },
    { x: 4.95, y: 13.15, r: 0.5, colour: "#38b6ff", cap: "wave" },
  ],
  slings: SHARED_SLINGS,
  flippers: [...mainFlippers(1.62), { button: "right", pivot: p(8.75, 12.9), length: 1.15, baseRadius: 0.24, tipRadius: 0.12, restAngle: 205, upAngle: 160 }],
  banks: [{ id: "trainer", colour: "#ffd23f", symbol: "bolt", targets: [8.6, 9.4, 10.2].map((y) => ({ x: 8.84, y, half: 0.33, normal: 180 })) }],
  standups: [11.3, 12.5].map((y, i) => ({ id: `berry${i}`, x: 1.42, y, half: 0.3, normal: 0, colour: "#ff4fd8", symbol: "star" as const })),
  holes: [{ id: "catchOrb", ...CATCH_ORB, kind: "scoop", pull: 0, capture: 0.36, maxSpeed: 18, eject: [-62], ejectSpeed: 9 }],
  spinners: [],
  rollovers: [...sharedRollovers(), ...lanes.rollovers],
  topLanes: lanes.ids,
  ramps: [
    {
      id: "leftRamp",
      name: "Left ramp",
      mouth: [p(2.5, 11.0), p(3.6, 11.0)],
      path: [p(3.05, 11.1), p(3.0, 13.5), p(3.2, 16.2), p(4.2, 18.3), p(6.0, 18.9), p(7.6, 18.2), p(8.5, 16.3), p(8.7, 13.5), p(8.55, 10.0), p(8.2, 7.2), p(8.1, 5.9)],
      height: 2.2,
      crest: 0.36,
      colour: "#ffd23f",
    },
    {
      id: "rightRamp",
      name: "Right ramp",
      mouth: [p(5.85, 11.2), p(6.95, 11.2)],
      path: [p(6.4, 11.3), p(6.6, 13.6), p(6.9, 16.2), p(6.2, 18.0), p(4.4, 18.75), p(2.6, 18.2), p(1.9, 16.2), p(2.0, 12.5), p(1.9, 9.0), p(1.4, 7.2), p(1.1, 5.9)],
      height: 3.0,
      crest: 0.3,
      colour: "#38b6ff",
    },
  ],
  discs: [{ ...DISC, spin: 0.9 }],
  movers: [],
  kickbacks: [{ id: "zap", rollover: "outlane0", x: 0.28, speed: 15 }],
  lamps: [
    ...sharedLamps("#ffd23f"),
    circle("extraBall", FIELD_MIDDLE, 5.05, 0.25, "#ff8a1f"),
    arrow("leftRampArrow", 3.05, 10.2, "#ffd23f", 0),
    arrow("rightRampArrow", 6.4, 10.4, "#38b6ff", 0),
    arrow("orbitArrow", 2.2, 8.15, "#5fd068", 45, 0.8),
    arrow("catchArrow", 2.25, 12.75, "#38e8ff", 0, 0.6),
    ...CREATURES.map((creature, index) => {
      const a = ((90 - index * 45) * Math.PI) / 180;
      return circle(`creature-${creature.id}`, DISC.x + Math.cos(a) * 1.3, DISC.y + Math.sin(a) * 1.3, 0.17, creature.colour);
    }),
    ...[8.6, 9.4, 10.2].map((y, i): LampDef => ({ id: `trainer${i}`, shape: "rect", x: 8.38, y, size: 0.16, colour: "#ffd23f" })),
    circle("berry0", 1.95, 11.3, 0.15, "#ff4fd8"),
    circle("berry1", 1.95, 12.5, 0.15, "#ff4fd8"),
    circle("battle", FIELD_MIDDLE, 6.35, 0.24, "#ff3048"),
    { id: "kickback-zap", shape: "arrow", x: OUTLANES[0].x, y: 3.55, size: 0.5, colour: "#8a7dff", angle: 0 },
    ...lanes.rollovers.map((lane) => circle(lane.id, lane.x, 16.3, 0.19, "#ffd23f")),
  ],
};
