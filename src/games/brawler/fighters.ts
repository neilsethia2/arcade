/**
 * Street Brawler's fighters, all original. Each has a build (speed, power,
 * reach, size), a look for the drawing, and two special moves chosen from:
 *   blast    a thrown energy ball           ↓ ↘ → + punch
 *   rising   a jumping uppercut, untouchable at the start   → ↓ ↘ + punch
 *   cyclone  a travelling spin kick         ↓ ↙ ← + kick
 *   rush     a shoulder charge              hold ← for a moment, then → + punch
 *   shock    a burst of lightning round the body   punch, punch, punch quickly
 */

export type Special = "blast" | "rising" | "cyclone" | "rush" | "shock";

export interface FighterDef {
  id: string;
  name: string;
  from: string;
  speed: number;
  power: number;
  reach: number;
  /** Health: bigger fighters can take more. */
  health: number;
  height: number;
  specials: [Special, Special];
  look: {
    skin: string;
    hair: string;
    hairStyle: "spiky" | "ponytail" | "bald" | "long" | "bun" | "mohawk";
    top: string;
    trim: string;
    pants: string;
    gloves: string;
    bare: boolean;
  };
  /** The colour of their blast or lightning. */
  energy: string;
}

export const FIGHTERS: FighterDef[] = [
  {
    id: "kai",
    name: "Kai",
    from: "Harbour dojo",
    speed: 1,
    power: 1,
    reach: 1,
    health: 1000,
    height: 1,
    specials: ["blast", "rising"],
    look: { skin: "#e8b08a", hair: "#2a1a10", hairStyle: "spiky", top: "#f4f4f4", trim: "#1a1a1a", pants: "#f4f4f4", gloves: "#d8262e", bare: false },
    energy: "#5ac8ff",
  },
  {
    id: "rosa",
    name: "Rosa",
    from: "Market square",
    speed: 1.2,
    power: 0.9,
    reach: 1.05,
    health: 920,
    height: 0.95,
    specials: ["cyclone", "shock"],
    look: { skin: "#f0c8a0", hair: "#1a1a2a", hairStyle: "bun", top: "#2f6fd8", trim: "#ffd23f", pants: "#2f6fd8", gloves: "#f4f4f4", bare: false },
    energy: "#ffe23f",
  },
  {
    id: "brick",
    name: "Brick",
    from: "Steel mill",
    speed: 0.78,
    power: 1.3,
    reach: 1,
    health: 1200,
    height: 1.12,
    specials: ["rush", "shock"],
    look: { skin: "#c88a60", hair: "#8a2a1a", hairStyle: "mohawk", top: "#3a3a3a", trim: "#ff8a1f", pants: "#5a4030", gloves: "#1a1a1a", bare: true },
    energy: "#ff8a1f",
  },
  {
    id: "zara",
    name: "Zara",
    from: "Desert fort",
    speed: 1.08,
    power: 1,
    reach: 1.1,
    health: 980,
    height: 1,
    specials: ["blast", "cyclone"],
    look: { skin: "#8a5a3a", hair: "#1a0e08", hairStyle: "ponytail", top: "#c83a8a", trim: "#f4e0a0", pants: "#3a2a4a", gloves: "#f4e0a0", bare: false },
    energy: "#ff5ad8",
  },
  {
    id: "volt",
    name: "Volt",
    from: "Neon city",
    speed: 1.02,
    power: 1.05,
    reach: 1.15,
    health: 1000,
    height: 1.05,
    specials: ["shock", "rising"],
    look: { skin: "#f0d0b0", hair: "#e8e8ff", hairStyle: "long", top: "#1a1a2a", trim: "#35f2ff", pants: "#1a1a2a", gloves: "#35f2ff", bare: false },
    energy: "#35f2ff",
  },
  {
    id: "monk",
    name: "Tenzin",
    from: "Mountain temple",
    speed: 0.95,
    power: 1.1,
    reach: 1,
    health: 1050,
    height: 1.02,
    specials: ["rush", "blast"],
    look: { skin: "#d8a070", hair: "#2a1a10", hairStyle: "bald", top: "#ff8a1f", trim: "#c8262e", pants: "#ff8a1f", gloves: "#c8262e", bare: false },
    energy: "#ffb347",
  },
];

export const STAGES = [
  { id: "harbour", name: "Harbour at dusk" },
  { id: "rooftop", name: "Temple rooftop" },
  { id: "street", name: "Neon street" },
] as const;
