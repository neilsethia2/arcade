/**
 * The cars in the Survival Race garage. Every one is an original low-poly
 * design built from simple shapes (see CarModel.ts); none copies a real
 * make or another game's car.
 *
 * Stats are small trade-offs rather than straight upgrades: heavier cars
 * shove harder but turn wider, light cars turn quickly but get pushed about.
 */

export type BodyStyle = "roadster" | "buggy" | "van" | "pickup" | "muscle" | "racer" | "jeep" | "bubble" | "monster" | "hover" | "bus" | "rocket";

export interface CarDef {
  id: string;
  name: string;
  style: BodyStyle;
  /** Main paint and a second colour for stripes or trim. */
  paint: string;
  trim: string;
  price: number;
  /** Top speed in world units a second. */
  speed: number;
  /** How quickly it turns, in radians a second. */
  turn: number;
  /** How hard it is to push around (and how hard it pushes). */
  mass: number;
}

export const CARS: CarDef[] = [
  { id: "pebble", name: "Pebble", style: "roadster", paint: "#e3262b", trim: "#b3151a", price: 0, speed: 16.6, turn: 2.97, mass: 1 },
  { id: "dune", name: "Dune Hopper", style: "buggy", paint: "#ffb020", trim: "#2b2b2b", price: 150, speed: 17.6, turn: 3.19, mass: 0.85 },
  { id: "parcel", name: "Parcel", style: "van", paint: "#3d8bff", trim: "#ffffff", price: 250, speed: 15.6, turn: 2.64, mass: 1.35 },
  { id: "haybale", name: "Haybale", style: "pickup", paint: "#4fbf5a", trim: "#f3e3b0", price: 350, speed: 16.4, turn: 2.75, mass: 1.25 },
  { id: "thunder", name: "Thunder", style: "muscle", paint: "#8a3dff", trim: "#ffd23f", price: 500, speed: 18.2, turn: 2.86, mass: 1.15 },
  { id: "comet", name: "Comet", style: "racer", paint: "#ff3fa4", trim: "#ffffff", price: 650, speed: 19.1, turn: 3.08, mass: 0.95 },
  { id: "trail", name: "Trail Boss", style: "jeep", paint: "#6b7f3a", trim: "#d9c38a", price: 800, speed: 16.9, turn: 2.86, mass: 1.3 },
  { id: "bubble", name: "Bubble", style: "bubble", paint: "#33d1c4", trim: "#ffffff", price: 950, speed: 17.2, turn: 3.52, mass: 0.8 },
  { id: "stomp", name: "Stomper", style: "monster", paint: "#e2452f", trim: "#1d1d1d", price: 1200, speed: 16.6, turn: 2.64, mass: 1.6 },
  { id: "glide", name: "Glider", style: "hover", paint: "#b8c4d6", trim: "#35f2ff", price: 1500, speed: 18.7, turn: 3.3, mass: 1 },
  { id: "bigyellow", name: "Big Yellow", style: "bus", paint: "#ffcc1a", trim: "#1d1d1d", price: 1800, speed: 15.5, turn: 2.42, mass: 1.9 },
  { id: "rocket", name: "Sky Rocket", style: "rocket", paint: "#f4f4f4", trim: "#ff4d2e", price: 2500, speed: 19.7, turn: 3.08, mass: 1.1 },
];

export function carById(id: string): CarDef {
  return CARS.find((car) => car.id === id) ?? CARS[0];
}

/** Paint colours for the computer cars, so each one is easy to tell apart. */
export const RIVAL_PAINTS = ["#ff7a1a", "#2fd4ff", "#a45bff", "#2ecc71", "#ff4fa3", "#f5d90a", "#ffffff", "#ff3b3b"];
