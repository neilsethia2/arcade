import * as THREE from "three";
import type { BodyStyle } from "./cars";

/**
 * The 3D cars for Survival Race: smooth, rounded, glossy toy cars.
 *
 * Each body is "lofted": the car is cut into thin slices from nose to tail,
 * each slice is a rounded-box outline of a given width and height, and the
 * slices are joined into one smooth skin. Changing how wide and tall the
 * slices are along the car gives each design its shape (a long bonnet, a
 * wedge nose, a tall van). The cabin is a second, narrower loft whose
 * middle band is tinted glass, so every car gets wrap-around windows and a
 * painted roof.
 *
 * Every design here is original. A car faces +x (the way the game drives
 * it) and sits on y = 0.
 */

// ---------- Shared parts ----------

const tyreMaterial = new THREE.MeshStandardMaterial({ color: "#1a1b1f", roughness: 0.8 });
const rimMaterial = new THREE.MeshStandardMaterial({ color: "#d8dde4", roughness: 0.25, metalness: 0.85 });
const darkMaterial = new THREE.MeshStandardMaterial({ color: "#16181d", roughness: 0.55, metalness: 0.2 });
const chromeMaterial = new THREE.MeshStandardMaterial({ color: "#eef1f5", roughness: 0.15, metalness: 1 });
const headlightMaterial = new THREE.MeshStandardMaterial({ color: "#fffbe8", emissive: "#fff3c4", emissiveIntensity: 1.4, roughness: 0.2 });
const taillightMaterial = new THREE.MeshStandardMaterial({ color: "#d9121c", emissive: "#ff0d1a", emissiveIntensity: 0.55, roughness: 0.25 });
const flameMaterial = new THREE.MeshBasicMaterial({ color: "#8fd8ff", transparent: true, opacity: 0.85, depthWrite: false });
const SHARED = new Set<THREE.Material>([tyreMaterial, rimMaterial, darkMaterial, chromeMaterial, headlightMaterial, taillightMaterial, flameMaterial]);

/** A tyre with rounded shoulders, made by spinning its outline. */
function tyreGeometry(radius: number, width: number): THREE.BufferGeometry {
  const r = radius;
  const w = width / 2;
  const shoulder = Math.min(0.12, width * 0.3);
  const points: THREE.Vector2[] = [];
  points.push(new THREE.Vector2(r * 0.62, -w));
  for (let i = 0; i <= 5; i += 1) {
    const a = -Math.PI / 2 + (i / 5) * (Math.PI / 2);
    points.push(new THREE.Vector2(r - shoulder + Math.cos(a) * shoulder, -w + shoulder + Math.sin(a) * shoulder));
  }
  for (let i = 0; i <= 5; i += 1) {
    const a = (i / 5) * (Math.PI / 2);
    points.push(new THREE.Vector2(r - shoulder + Math.cos(a) * shoulder, w - shoulder + Math.sin(a) * shoulder));
  }
  points.push(new THREE.Vector2(r * 0.62, w));
  const geometry = new THREE.LatheGeometry(points, 36);
  // Lathe spins round y; turn it so the axle runs along z (across the car).
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

const geometryCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = make();
    geometryCache.set(key, geometry);
  }
  return geometry;
}

function wheel(radius: number, width: number, side: number): THREE.Group {
  const group = new THREE.Group();
  const tyre = new THREE.Mesh(
    cached(`tyre${radius}-${width}`, () => tyreGeometry(radius, width)),
    tyreMaterial,
  );
  tyre.castShadow = true;
  group.add(tyre);
  // The rim: a silver disc with a dark hub and five spokes, on the outer face.
  const rim = new THREE.Mesh(
    cached(`rim${radius}-${width}`, () => {
      const g = new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width * 0.5, 30);
      g.rotateX(Math.PI / 2);
      return g;
    }),
    rimMaterial,
  );
  rim.position.z = side * width * 0.28;
  group.add(rim);
  const hubcap = new THREE.Mesh(
    cached(`hub${radius}-${width}`, () => {
      const g = new THREE.CylinderGeometry(radius * 0.18, radius * 0.22, width * 0.2, 12);
      g.rotateX(Math.PI / 2);
      return g;
    }),
    darkMaterial,
  );
  hubcap.position.z = side * width * 0.55;
  group.add(hubcap);
  for (let i = 0; i < 5; i += 1) {
    const spoke = new THREE.Mesh(
      cached(`spoke${radius}-${width}`, () => new THREE.BoxGeometry(radius * 0.12, radius * 0.9, width * 0.12)),
      darkMaterial,
    );
    spoke.rotation.z = (i / 5) * Math.PI * 2;
    spoke.position.z = side * width * 0.54;
    group.add(spoke);
  }
  group.name = "wheel";
  return group;
}

// ---------- Lofting ----------

/** A smooth curve through (t, value) points, for t from 0 (nose) to 1 (tail). */
function curve(points: Array<[number, number]>): (t: number) => number {
  return (t: number) => {
    if (t <= points[0][0]) return points[0][1];
    for (let i = 0; i < points.length - 1; i += 1) {
      const [t0, v0] = points[i];
      const [t1, v1] = points[i + 1];
      if (t <= t1) {
        const u = (t - t0) / (t1 - t0);
        const s = u * u * (3 - 2 * u);
        return v0 + (v1 - v0) * s;
      }
    }
    return points[points.length - 1][1];
  };
}

interface LoftSpec {
  /** Front and back of the shape along x. */
  front: number;
  back: number;
  /** Half the width at each point along the length. */
  halfWidth: (t: number) => number;
  /** Top and bottom height at each point. */
  top: (t: number) => number;
  bottom: (t: number) => number;
  /** How boxy the outline is: 2 is an ellipse, higher is squarer. */
  squareness: number;
  /** How much narrower the top is than the bottom (0 to 1), like a car's sloping sides. */
  tumblehome: number;
  /** How rounded the nose and tail are: lower is rounder, higher is blunter. */
  noseRound: number;
  tailRound: number;
  /**
   * Which material each part uses (0 paint, 1 glass, 2 trim, 3 dark sills), decided at
   * the middle of each face, for windows and stripes.
   */
  region?: (t: number, up: number, side: number) => number;
}

const SLICES = 46;
const AROUND = 44;

function loft(spec: LoftSpec): THREE.BufferGeometry {
  const positions: number[] = [];
  const e = 2 / spec.squareness;
  const ts: number[] = [];
  const ups: number[] = [];
  const sides: number[] = [];
  for (let i = 0; i <= SLICES; i += 1) {
    const t = i / SLICES;
    const x = spec.front + (spec.back - spec.front) * t;
    // Pinch the ends in so the nose and tail close up smoothly.
    const d = 2 * t - 1;
    const round = d < 0 ? spec.noseRound : spec.tailRound;
    const pinch = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(d), round)), 1 / round);
    const hw = spec.halfWidth(t) * pinch;
    const top = spec.top(t);
    const bottom = spec.bottom(t);
    const mid = (top + bottom) / 2;
    const half = ((top - bottom) / 2) * (0.55 + 0.45 * pinch);
    for (let j = 0; j < AROUND; j += 1) {
      const a = (j / AROUND) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const side = Math.sign(c) * Math.pow(Math.abs(c), e);
      const up = Math.sign(s) * Math.pow(Math.abs(s), e);
      const narrow = up > 0 ? 1 - spec.tumblehome * up : 1;
      positions.push(x, mid + up * half, side * hw * narrow);
      ts.push(t);
      ups.push(up);
      sides.push(side);
    }
  }
  // Sort the faces by material so each material is one draw.
  const byRegion: number[][] = [[], [], [], []];
  for (let i = 0; i < SLICES; i += 1) {
    for (let j = 0; j < AROUND; j += 1) {
      const a = i * AROUND + j;
      const b = i * AROUND + ((j + 1) % AROUND);
      const c = (i + 1) * AROUND + j;
      const d = (i + 1) * AROUND + ((j + 1) % AROUND);
      const region = spec.region ? spec.region((ts[a] + ts[d]) / 2, (ups[a] + ups[b] + ups[c] + ups[d]) / 4, (sides[a] + sides[b] + sides[c] + sides[d]) / 4) : 0;
      byRegion[region].push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const indices: number[] = [];
  byRegion.forEach((list, region) => {
    if (list.length === 0) return;
    geometry.addGroup(indices.length, list.length, region);
    indices.push(...list);
  });
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// ---------- Designs ----------

interface Design {
  length: number;
  width: number;
  /** Height of the top of the body along the car, and of its underside. */
  bodyTop: Array<[number, number]>;
  bodyBottom: number;
  noseRound: number;
  tailRound: number;
  /** How boxy the body is (3.4 if not given); vans and buses are squarer. */
  squareness?: number;
  /** The cabin: where it starts and ends along the car (0 nose, 1 tail) and its roof height. */
  cabin: { from: number; to: number; roof: number; base: number; widthScale: number; slopeFront: number; slopeBack: number } | null;
  wheelRadius: number;
  wheelWidth: number;
  /** Front and back axles as fractions of the length. */
  axles: [number, number];
  spoiler?: boolean;
  stripes?: boolean;
  extras?: "bed" | "rollbar" | "hover" | "rocket" | "spare";
}

const DESIGNS: Record<BodyStyle, Design> = {
  // A low, rounded sports coupe.
  roadster: {
    length: 3.8,
    width: 2.0,
    bodyTop: [[0, 0.72], [0.2, 0.92], [0.45, 1.0], [0.8, 1.06], [1, 1.0]],
    bodyBottom: 0.34,
    noseRound: 2.6,
    tailRound: 5,
    cabin: { from: 0.33, to: 0.8, roof: 1.56, base: 0.92, widthScale: 0.8, slopeFront: 0.45, slopeBack: 0.35 },
    wheelRadius: 0.42,
    wheelWidth: 0.34,
    axles: [0.2, 0.78],
  },
  // A stubby off-road buggy on big wheels with a roll bar.
  buggy: {
    length: 3.3,
    width: 1.75,
    bodyTop: [[0, 0.75], [0.25, 0.95], [0.7, 1.0], [1, 0.92]],
    bodyBottom: 0.62,
    noseRound: 2.2,
    tailRound: 3,
    cabin: null,
    wheelRadius: 0.58,
    wheelWidth: 0.42,
    axles: [0.18, 0.8],
    extras: "rollbar",
  },
  // A tall, friendly delivery van.
  van: {
    length: 4.2,
    width: 2.0,
    bodyTop: [[0, 0.9], [0.14, 1.2], [1, 1.25]],
    bodyBottom: 0.36,
    noseRound: 2.4,
    tailRound: 8,
    squareness: 5,
    cabin: { from: 0.1, to: 0.97, roof: 2.05, base: 1.15, widthScale: 0.95, slopeFront: 0.5, slopeBack: 0.04 },
    wheelRadius: 0.42,
    wheelWidth: 0.34,
    axles: [0.2, 0.8],
  },
  // A pickup truck with an open bed.
  pickup: {
    length: 4.3,
    width: 2.0,
    bodyTop: [[0, 0.95], [0.15, 1.12], [1, 1.15]],
    bodyBottom: 0.4,
    noseRound: 3,
    tailRound: 8,
    cabin: { from: 0.28, to: 0.58, roof: 1.85, base: 1.1, widthScale: 0.9, slopeFront: 0.35, slopeBack: 0.1 },
    wheelRadius: 0.48,
    wheelWidth: 0.38,
    axles: [0.2, 0.8],
    extras: "bed",
  },
  // A muscle car: long bonnet, short deck, racing stripes.
  muscle: {
    length: 4.1,
    width: 2.05,
    bodyTop: [[0, 0.82], [0.12, 1.0], [0.55, 1.05], [1, 1.05]],
    bodyBottom: 0.34,
    noseRound: 5,
    tailRound: 7,
    cabin: { from: 0.44, to: 0.82, roof: 1.6, base: 0.98, widthScale: 0.82, slopeFront: 0.45, slopeBack: 0.45 },
    wheelRadius: 0.44,
    wheelWidth: 0.4,
    axles: [0.19, 0.8],
    stripes: true,
    spoiler: true,
  },
  // A wedge-shaped supercar, very low.
  racer: {
    length: 4.1,
    width: 2.1,
    bodyTop: [[0, 0.56], [0.35, 0.84], [0.7, 0.98], [1, 0.96]],
    bodyBottom: 0.3,
    noseRound: 2,
    tailRound: 6,
    cabin: { from: 0.34, to: 0.72, roof: 1.38, base: 0.84, widthScale: 0.72, slopeFront: 0.6, slopeBack: 0.5 },
    wheelRadius: 0.42,
    wheelWidth: 0.42,
    axles: [0.2, 0.8],
    spoiler: true,
  },
  // A chunky off-roader with a spare wheel on the back.
  jeep: {
    length: 3.9,
    width: 2.05,
    bodyTop: [[0, 1.0], [0.1, 1.2], [1, 1.22]],
    bodyBottom: 0.55,
    noseRound: 6,
    tailRound: 8,
    squareness: 5,
    cabin: { from: 0.38, to: 0.95, roof: 2.0, base: 1.18, widthScale: 0.92, slopeFront: 0.18, slopeBack: 0.05 },
    wheelRadius: 0.56,
    wheelWidth: 0.46,
    axles: [0.2, 0.8],
    extras: "spare",
  },
  // A round little city car.
  bubble: {
    length: 3.2,
    width: 1.85,
    bodyTop: [[0, 0.8], [0.2, 1.0], [1, 1.05]],
    bodyBottom: 0.32,
    noseRound: 2,
    tailRound: 2.6,
    cabin: { from: 0.22, to: 0.9, roof: 1.85, base: 0.98, widthScale: 0.86, slopeFront: 0.55, slopeBack: 0.35 },
    wheelRadius: 0.38,
    wheelWidth: 0.3,
    axles: [0.2, 0.8],
  },
  // A monster truck on huge wheels.
  monster: {
    length: 3.8,
    width: 2.1,
    bodyTop: [[0, 1.75], [0.15, 1.95], [1, 1.95]],
    bodyBottom: 1.3,
    noseRound: 4,
    tailRound: 7,
    cabin: { from: 0.32, to: 0.75, roof: 2.6, base: 1.9, widthScale: 0.88, slopeFront: 0.35, slopeBack: 0.2 },
    wheelRadius: 0.82,
    wheelWidth: 0.62,
    axles: [0.2, 0.82],
  },
  // A hover car that floats on glowing pads.
  hover: {
    length: 4.0,
    width: 2.05,
    bodyTop: [[0, 0.8], [0.4, 1.05], [1, 1.0]],
    bodyBottom: 0.45,
    noseRound: 2,
    tailRound: 3,
    cabin: { from: 0.3, to: 0.75, roof: 1.45, base: 0.9, widthScale: 0.72, slopeFront: 0.6, slopeBack: 0.6 },
    wheelRadius: 0,
    wheelWidth: 0,
    axles: [0.22, 0.78],
    extras: "hover",
  },
  // A school-bus-style coach.
  bus: {
    length: 5.2,
    width: 2.1,
    bodyTop: [[0, 1.0], [0.08, 1.2], [1, 1.25]],
    bodyBottom: 0.4,
    noseRound: 4,
    tailRound: 10,
    squareness: 6,
    cabin: { from: 0.12, to: 0.98, roof: 2.3, base: 1.2, widthScale: 0.97, slopeFront: 0.25, slopeBack: 0.03 },
    wheelRadius: 0.46,
    wheelWidth: 0.36,
    axles: [0.2, 0.82],
  },
  // A rocket car: a sleek tube with a fin and a jet.
  rocket: {
    length: 4.6,
    width: 1.7,
    bodyTop: [[0, 0.9], [0.3, 1.25], [1, 1.25]],
    bodyBottom: 0.35,
    noseRound: 1.6,
    tailRound: 4,
    cabin: { from: 0.3, to: 0.55, roof: 1.6, base: 1.1, widthScale: 0.6, slopeFront: 0.7, slopeBack: 0.7 },
    wheelRadius: 0.38,
    wheelWidth: 0.3,
    axles: [0.25, 0.78],
    extras: "rocket",
  },
};

/** How tall a car is, for placing things above it. */
export function designHeight(style: BodyStyle): number {
  const design = DESIGNS[style];
  return design.cabin ? design.cabin.roof : Math.max(...design.bodyTop.map(([, y]) => y)) + 0.8;
}

export function designLength(style: BodyStyle): number {
  return DESIGNS[style].length;
}

function paintMaterial(colour: string): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: colour,
    roughness: 0.38,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
  });
}

const glassMaterial = new THREE.MeshPhysicalMaterial({ color: "#121c2c", roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 });
SHARED.add(glassMaterial);

/**
 * Builds a car. The group has named parts the scene animates: "body"
 * (leans into turns), "wheel" (spins), "wings" (fold out to glide),
 * "flame" (flickers) and "hover" (bobs).
 */
export function buildCar(style: BodyStyle, paintColour: string, trimColour: string): THREE.Group {
  const design = DESIGNS[style];
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.name = "body";
  group.add(body);
  const paint = paintMaterial(paintColour);
  const trim = paintMaterial(trimColour);
  const skin = [paint, glassMaterial, trim, darkMaterial];
  const L = design.length;
  const front = L / 2;
  const back = -L / 2;
  const halfW = design.width / 2;
  const top = curve(design.bodyTop);

  // The main body, pinched in between the wheels so the wheel arches stand out,
  // with racing stripes for the designs that have them.
  const [frontAxle, backAxle] = design.axles;
  const arches = (t: number) =>
    design.wheelRadius > 0
      ? 0.9 + 0.1 * (Math.exp(-(((t - frontAxle) / 0.075) ** 2)) + Math.exp(-(((t - backAxle) / 0.075) ** 2)))
      : 1;
  const bodyMesh = new THREE.Mesh(
    loft({
      front,
      back,
      halfWidth: (t) => halfW * arches(t),
      top,
      bottom: () => design.bodyBottom,
      squareness: design.squareness ?? 3.4,
      tumblehome: 0.12,
      noseRound: design.noseRound,
      tailRound: design.tailRound,
      region: (_t, up, side) => {
        if (design.stripes && up > 0.5 && Math.abs(side) < 0.26 && Math.abs(side) > 0.08) return 2;
        return 0;
      },
    }),
    skin,
  );
  bodyMesh.castShadow = true;
  body.add(bodyMesh);

  // The cabin, with a glass band round it and a painted roof.
  if (design.cabin) {
    const cab = design.cabin;
    const cabin = new THREE.Mesh(
      loft({
        front: front - L * cab.from,
        back: front - L * cab.to,
        halfWidth: () => halfW * cab.widthScale,
        top: (t) => {
          // The roof slopes down into the windscreen and the rear window.
          const rise = Math.min(1, t / Math.max(0.01, cab.slopeFront), (1 - t) / Math.max(0.01, cab.slopeBack));
          return cab.base + (cab.roof - cab.base) * (0.25 + 0.75 * Math.sin((rise * Math.PI) / 2));
        },
        bottom: () => cab.base - 0.25,
        squareness: design.squareness ? design.squareness - 0.5 : 3,
        tumblehome: 0.28,
        noseRound: 3,
        tailRound: 3,
        // Windows all round: side windows, windscreen and rear window, with a painted roof and sills.
        region: (t, up) => (up > -0.2 && up < 0.7 && t > 0.04 && t < 0.96 ? 1 : 0),
      }),
      skin,
    );
    cabin.castShadow = true;
    body.add(cabin);
  }

  // Lights, rear panel and exhausts.
  const headY = Math.max(design.bodyBottom + 0.22, top(0.03) - 0.16);
  const tailY = Math.max(design.bodyBottom + 0.25, top(0.97) - 0.2);
  for (const side of [-1, 1]) {
    const head = new THREE.Mesh(cached("headlight", () => new THREE.SphereGeometry(0.16, 16, 12)), headlightMaterial);
    head.scale.set(0.6, 0.7, 1.35);
    head.position.set(front - 0.16, headY, side * halfW * 0.6);
    body.add(head);
    const tail = new THREE.Mesh(cached("taillight", () => new THREE.SphereGeometry(0.14, 16, 12)), taillightMaterial);
    tail.scale.set(0.5, 0.75, 1.5);
    tail.position.set(back + 0.12, tailY, side * halfW * 0.6);
    body.add(tail);
  }
  const rearPanel = new THREE.Mesh(cached("rearPanel", () => new THREE.BoxGeometry(0.06, 0.2, 1)), darkMaterial);
  rearPanel.scale.z = halfW * 0.8;
  rearPanel.position.set(back + 0.08, design.bodyBottom + 0.2, 0);
  body.add(rearPanel);
  if (design.wheelRadius > 0 && design.extras !== "rocket") {
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(
        cached("pipe", () => {
          const g = new THREE.CylinderGeometry(0.07, 0.07, 0.3, 10);
          g.rotateZ(Math.PI / 2);
          return g;
        }),
        chromeMaterial,
      );
      pipe.position.set(back + 0.02, design.bodyBottom + 0.04, side * 0.38);
      body.add(pipe);
      const flame = new THREE.Mesh(
        cached("flame", () => {
          const g = new THREE.ConeGeometry(0.1, 0.55, 10);
          g.rotateZ(Math.PI / 2);
          return g;
        }),
        flameMaterial,
      );
      flame.position.set(back - 0.36, design.bodyBottom + 0.04, side * 0.38);
      flame.name = "flame";
      body.add(flame);
    }
  }

  if (design.spoiler) {
    const deck = top(0.96);
    const wing = new THREE.Mesh(cached("spoilerWing", () => new THREE.BoxGeometry(0.42, 0.06, 1)), trim);
    wing.scale.z = design.width * 0.95;
    wing.position.set(back + 0.32, deck + 0.3, 0);
    wing.castShadow = true;
    body.add(wing);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(cached("spoilerPost", () => new THREE.BoxGeometry(0.12, 0.3, 0.06)), darkMaterial);
      post.position.set(back + 0.34, deck + 0.14, side * halfW * 0.6);
      body.add(post);
    }
  }

  if (design.extras === "rollbar") {
    const bar = new THREE.Mesh(cached("rollbar", () => new THREE.TorusGeometry(0.72, 0.07, 8, 20, Math.PI)), darkMaterial);
    bar.rotation.y = Math.PI / 2;
    bar.position.set(-0.3, 1.0, 0);
    body.add(bar);
    const seat = new THREE.Mesh(cached("seat", () => new THREE.BoxGeometry(0.5, 0.45, 1.0)), darkMaterial);
    seat.position.set(-0.05, 1.15, 0);
    body.add(seat);
  }
  if (design.extras === "bed") {
    const bedLength = L * 0.36;
    const bed = new THREE.Mesh(cached("bed", () => new THREE.BoxGeometry(1, 0.08, 1)), darkMaterial);
    bed.scale.set(bedLength, 1, design.width * 0.78);
    bed.position.set(back + bedLength / 2 + 0.15, 1.16, 0);
    body.add(bed);
  }
  if (design.extras === "spare") {
    const spare = new THREE.Mesh(cached("spareTyre", () => tyreGeometry(0.4, 0.3)), tyreMaterial);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(back - 0.12, 1.35, 0);
    body.add(spare);
  }
  if (design.extras === "rocket") {
    const nozzle = new THREE.Mesh(
      cached("nozzle", () => {
        const g = new THREE.CylinderGeometry(0.42, 0.3, 0.4, 16, 1, true);
        g.rotateZ(Math.PI / 2);
        return g;
      }),
      chromeMaterial,
    );
    nozzle.position.set(back - 0.05, 0.8, 0);
    body.add(nozzle);
    const flame = new THREE.Mesh(
      cached("rocketFlame", () => {
        const g = new THREE.ConeGeometry(0.34, 1.2, 14);
        g.rotateZ(Math.PI / 2);
        return g;
      }),
      new THREE.MeshBasicMaterial({ color: "#ffb347", transparent: true, opacity: 0.9, depthWrite: false }),
    );
    flame.position.set(back - 0.75, 0.8, 0);
    flame.name = "flame";
    body.add(flame);
    const fin = new THREE.Mesh(cached("fin", () => new THREE.BoxGeometry(0.9, 0.7, 0.07)), trim);
    fin.position.set(back + 0.5, 1.55, 0);
    fin.rotation.z = -0.35;
    body.add(fin);
  }

  // Wheels, or glowing pads for the hover car.
  if (design.wheelRadius > 0) {
    for (const t of design.axles) {
      for (const side of [-1, 1]) {
        const w = wheel(design.wheelRadius, design.wheelWidth, side);
        w.position.set(front - L * t, design.wheelRadius, side * (halfW - design.wheelWidth * 0.32));
        group.add(w);
      }
    }
  } else if (design.extras === "hover") {
    const glow = new THREE.MeshBasicMaterial({ color: trimColour });
    for (const t of design.axles) {
      for (const side of [-1, 1]) {
        const pad = new THREE.Mesh(cached("pad", () => new THREE.CylinderGeometry(0.42, 0.5, 0.22, 18)), darkMaterial);
        pad.position.set(front - L * t, 0.4, side * halfW * 0.72);
        pad.castShadow = true;
        const ring = new THREE.Mesh(cached("padRing", () => new THREE.TorusGeometry(0.42, 0.07, 8, 24)), glow);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(front - L * t, 0.28, side * halfW * 0.72);
        ring.name = "hover";
        group.add(pad, ring);
      }
    }
  }

  // Wings for gliding, hidden until the second jump.
  const wings = new THREE.Group();
  wings.name = "wings";
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.9, 0);
  wingShape.lineTo(-0.7, 0);
  wingShape.lineTo(-0.45, 2.1);
  wingShape.lineTo(0.15, 2.1);
  wingShape.closePath();
  const wingGeometry = new THREE.ExtrudeGeometry(wingShape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.03, bevelSegments: 1 });
  // Lay the wing flat, reaching out along +z.
  wingGeometry.rotateX(Math.PI / 2);
  const wingY = Math.max(design.bodyBottom + 0.3, top(0.5) - 0.12);
  const wingMaterial = new THREE.MeshPhysicalMaterial({ color: paintColour, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(-0.1, wingY, side * halfW * 0.85);
    const w = new THREE.Mesh(wingGeometry, wingMaterial);
    w.castShadow = true;
    // The left wing is the right one turned over, so it reaches out the other way.
    if (side < 0) w.rotation.x = Math.PI;
    pivot.add(w);
    pivot.userData.side = side;
    wings.add(pivot);
  }
  wings.visible = false;
  body.add(wings);

  return group;
}

/** Frees the GPU memory a car's own shapes and paints used (shared parts stay). */
export function disposeObject(object: THREE.Object3D): void {
  const cachedGeometries = new Set(geometryCache.values());
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !cachedGeometries.has(mesh.geometry)) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) if (!SHARED.has(m)) m.dispose();
  });
}
