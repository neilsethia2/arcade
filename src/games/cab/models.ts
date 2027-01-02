import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CabKind, TrafficKind } from "./engine";

/**
 * Vehicles and people for Rush Hour Cab, built from shapes in code. The
 * cars are real-car proportions rather than toys: a side profile with
 * wheel arches is extruded and bevelled for the body, a narrower glass
 * cabin sits on top with a roof panel and pillars, and the details
 * (bumpers, grille, lights, mirrors, number plates) are added on. All
 * designs are generic; none copies a real make.
 */

interface Spec {
  length: number;
  width: number;
  floor: number;
  belt: number;
  front: number;
  rear: number;
  roof: number;
  cabinFront: number;
  cabinRear: number;
  roofFront: number;
  roofRear: number;
  wheel: number;
  axle: number;
  /** A solid cargo box behind the cab (vans). */
  cargoFrom?: number;
  windowBand?: boolean;
  /** An open load bed behind the cab (pickups). */
  bed?: number;
  /** Roof bars (SUVs). */
  rails?: boolean;
}

const SPECS: Record<TrafficKind | CabKind, Spec> = {
  taxi: { length: 4.7, width: 1.86, floor: 0.3, belt: 0.98, front: 0.82, rear: 0.95, roof: 1.5, cabinFront: 1.15, cabinRear: -1.55, roofFront: 0.35, roofRear: -0.98, wheel: 0.36, axle: 1.42 },
  sedan: { length: 4.6, width: 1.84, floor: 0.3, belt: 0.96, front: 0.8, rear: 0.94, roof: 1.46, cabinFront: 1.1, cabinRear: -1.5, roofFront: 0.3, roofRear: -0.95, wheel: 0.35, axle: 1.4 },
  hatch: { length: 3.9, width: 1.76, floor: 0.3, belt: 0.95, front: 0.8, rear: 0.98, roof: 1.52, cabinFront: 0.85, cabinRear: -1.82, roofFront: 0.05, roofRear: -1.7, wheel: 0.33, axle: 1.22 },
  van: { length: 5.0, width: 2.0, floor: 0.35, belt: 1.12, front: 0.98, rear: 1.12, roof: 2.3, cabinFront: 1.85, cabinRear: 0.55, roofFront: 1.15, roofRear: 0.55, wheel: 0.38, axle: 1.62, cargoFrom: 0.5 },
  suv: { length: 4.8, width: 2.0, floor: 0.45, belt: 1.2, front: 1.05, rear: 1.2, roof: 1.9, cabinFront: 1.25, cabinRear: -2.05, roofFront: 0.5, roofRear: -1.95, wheel: 0.42, axle: 1.5, rails: true },
  pickup: { length: 5.2, width: 2.0, floor: 0.45, belt: 1.15, front: 1.0, rear: 1.15, roof: 1.9, cabinFront: 1.35, cabinRear: 0.05, roofFront: 0.7, roofRear: 0.05, wheel: 0.42, axle: 1.7, bed: 0.0 },
  sports: { length: 4.4, width: 1.9, floor: 0.25, belt: 0.78, front: 0.6, rear: 0.78, roof: 1.18, cabinFront: 0.9, cabinRear: -1.35, roofFront: 0.05, roofRear: -0.85, wheel: 0.34, axle: 1.38 },
  bus: { length: 10, width: 2.5, floor: 0.45, belt: 1.5, front: 1.5, rear: 1.5, roof: 3.1, cabinFront: 4.92, cabinRear: -4.9, roofFront: 4.85, roofRear: -4.85, wheel: 0.52, axle: 3.3, windowBand: true },
};

export interface Vehicle {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Group[];
  steering: THREE.Group[];
  brake: THREE.MeshStandardMaterial;
  wheelRadius: number;
}

const shared = {
  glass: new THREE.MeshStandardMaterial({ color: "#1c2834", metalness: 0.4, roughness: 0.06 }),
  black: new THREE.MeshStandardMaterial({ color: "#1a1b1e", roughness: 0.7 }),
  trim: new THREE.MeshStandardMaterial({ color: "#2e3034", roughness: 0.55, metalness: 0.2 }),
  tyre: new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.9 }),
  rim: new THREE.MeshStandardMaterial({ color: "#c8ccd2", metalness: 0.85, roughness: 0.3 }),
  chrome: new THREE.MeshStandardMaterial({ color: "#e0e4ea", metalness: 1, roughness: 0.15 }),
  head: new THREE.MeshStandardMaterial({ color: "#fffaf0", emissive: "#fff2c8", emissiveIntensity: 0.6, roughness: 0.2 }),
  plate: new THREE.MeshStandardMaterial({ color: "#f2f2ea", roughness: 0.5 }),
};

const paints = new Map<string, THREE.MeshPhysicalMaterial>();
function paint(colour: string) {
  let material = paints.get(colour);
  if (!material) {
    material = new THREE.MeshPhysicalMaterial({ color: colour, metalness: 0.05, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 });
    paints.set(colour, material);
  }
  return material;
}

const geometries = new Map<string, THREE.BufferGeometry>();
function cached(id: string, make: () => THREE.BufferGeometry) {
  let geometry = geometries.get(id);
  if (!geometry) {
    geometry = make();
    geometries.set(id, geometry);
  }
  return geometry;
}

/** Turns a side profile (x along the car, y up) into a solid across the car's width. */
function extrudeProfile(shape: THREE.Shape, width: number, bevel: number) {
  const depth = Math.max(0.05, width - bevel * 2);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 10 });
  geometry.rotateY(-Math.PI / 2);
  geometry.translate(depth / 2, 0, 0);
  geometry.computeVertexNormals();
  return geometry;
}

function bodyShape(s: Spec) {
  const L = s.length / 2;
  const shape = new THREE.Shape();
  const arch = s.wheel + 0.09;
  shape.moveTo(-L, s.floor);
  for (const z of [-s.axle, s.axle]) {
    shape.lineTo(z - arch, s.floor);
    shape.lineTo(z - arch, s.wheel);
    shape.absarc(z, s.wheel, arch, Math.PI, 0, true);
    shape.lineTo(z + arch, s.floor);
  }
  shape.lineTo(L, s.floor);
  shape.lineTo(L + 0.04, s.floor + (s.front - s.floor) * 0.45);
  shape.quadraticCurveTo(L + 0.02, s.front, L - 0.18, s.front);
  if (s.windowBand) shape.lineTo(s.cabinFront, s.belt);
  else shape.quadraticCurveTo((L + s.cabinFront) / 2, s.front + (s.belt - s.front) * 0.9, s.cabinFront, s.belt);
  shape.lineTo(s.cabinRear, s.belt);
  shape.lineTo(-L + 0.16, s.rear);
  shape.quadraticCurveTo(-L - 0.02, s.rear, -L - 0.04, s.floor + (s.rear - s.floor) * 0.45);
  shape.lineTo(-L, s.floor);
  return shape;
}

function cabinShape(s: Spec) {
  const shape = new THREE.Shape();
  shape.moveTo(s.cabinRear, s.belt - 0.02);
  shape.lineTo(s.cabinFront, s.belt - 0.02);
  shape.lineTo(s.roofFront, s.roof);
  shape.lineTo(s.roofRear, s.roof);
  shape.lineTo(s.cabinRear, s.belt - 0.02);
  return shape;
}

function box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(cached(`box${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d)), material);
  mesh.position.set(x, y, z);
  return mesh;
}

function makeWheel(s: Spec, spokes: boolean) {
  const spin = new THREE.Group();
  const tyre = new THREE.Mesh(
    cached(`tyre${s.wheel}`, () => new THREE.CylinderGeometry(s.wheel, s.wheel, 0.26, 24).rotateZ(Math.PI / 2)),
    shared.tyre,
  );
  const rim = new THREE.Mesh(
    cached(`rim${s.wheel}`, () => new THREE.CylinderGeometry(s.wheel * 0.62, s.wheel * 0.62, 0.275, 18).rotateZ(Math.PI / 2)),
    shared.rim,
  );
  spin.add(tyre, rim);
  if (spokes) {
    for (let i = 0; i < 5; i += 1) {
      const spoke = box(0.29, s.wheel * 0.9, 0.06, shared.trim, 0, 0, 0);
      spoke.rotation.x = (i / 5) * Math.PI * 2;
      spin.add(spoke);
    }
  }
  tyre.castShadow = true;
  return spin;
}

let taxiSign: THREE.CanvasTexture | null = null;
let checker: THREE.CanvasTexture | null = null;

function taxiTextures() {
  if (!taxiSign) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 80;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffe66a";
    ctx.fillRect(0, 0, 256, 80);
    ctx.fillStyle = "#1a1a1a";
    ctx.font = "900 58px Fredoka, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TAXI", 128, 44);
    taxiSign = new THREE.CanvasTexture(canvas);
    taxiSign.colorSpace = THREE.SRGBColorSpace;
    const c2 = document.createElement("canvas");
    c2.width = 256;
    c2.height = 32;
    const g = c2.getContext("2d")!;
    for (let i = 0; i < 16; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        g.fillStyle = (i + j) % 2 ? "#111111" : "#f6f6f0";
        g.fillRect(i * 16, j * 16, 16, 16);
      }
    }
    checker = new THREE.CanvasTexture(c2);
    checker.colorSpace = THREE.SRGBColorSpace;
  }
  return { sign: taxiSign, checker: checker! };
}

export function buildVehicle(kind: TrafficKind | CabKind, colour: string, sign = kind === "taxi"): Vehicle {
  const s = SPECS[kind];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const L = s.length / 2;
  const W = s.width / 2;
  const paintMaterial = paint(colour);

  const shell = new THREE.Mesh(cached(`body${kind}`, () => extrudeProfile(bodyShape(s), s.width, 0.08)), paintMaterial);
  shell.castShadow = true;
  body.add(shell);
  const cabinWidth = s.width - 0.24;
  const cabin = new THREE.Mesh(cached(`cabin${kind}`, () => extrudeProfile(cabinShape(s), cabinWidth, 0.05)), shared.glass);
  cabin.castShadow = true;
  body.add(cabin);
  // Roof panel and pillars in the body colour.
  const roofLength = s.roofFront - s.roofRear;
  body.add(box(cabinWidth - 0.04, 0.07, roofLength + 0.02, paintMaterial, 0, s.roof + 0.02, (s.roofFront + s.roofRear) / 2));
  if (s.cargoFrom !== undefined) {
    // Van: a tall body behind the cab.
    const cargoLength = s.cargoFrom + L - 0.08;
    const cargo = box(s.width - 0.04, s.roof - s.belt + 0.02, cargoLength, paintMaterial, 0, (s.roof + s.belt) / 2, -L + 0.08 + cargoLength / 2);
    cargo.castShadow = true;
    body.add(cargo);
  } else if (s.bed !== undefined) {
    // Pickup: an open bed behind the cab, with side walls.
    const bedLength = s.bed + L - 0.1;
    for (const side of [-1, 1]) body.add(box(0.1, 0.42, bedLength, paintMaterial, side * (W - 0.06), s.belt + 0.2, -L + 0.1 + bedLength / 2));
    body.add(box(s.width - 0.1, 0.42, 0.1, paintMaterial, 0, s.belt + 0.2, -L + 0.12));
    body.add(box(s.width - 0.2, 0.05, bedLength, shared.black, 0, s.belt, -L + 0.1 + bedLength / 2));
  } else if (s.windowBand) {
    // Bus: pillars between the side windows.
    for (let z = -L + 1.2; z < L - 0.5; z += 1.5) body.add(box(cabinWidth + 0.04, s.roof - s.belt, 0.14, paintMaterial, 0, (s.roof + s.belt) / 2, z));
    body.add(box(s.width - 0.02, 0.2, s.length - 0.1, paintMaterial, 0, s.roof + 0.05, 0));
  } else {
    const middle = (s.roofFront + s.roofRear) / 2 - 0.05;
    body.add(box(cabinWidth + 0.03, s.roof - s.belt, 0.12, shared.black, 0, (s.roof + s.belt) / 2, middle));
  }

  // Bumpers, grille, lights, plates, mirrors.
  body.add(box(s.width + 0.02, 0.2, 0.22, shared.trim, 0, s.floor + 0.1, L - 0.05));
  body.add(box(s.width + 0.02, 0.2, 0.22, shared.trim, 0, s.floor + 0.1, -L + 0.05));
  body.add(box(s.width * 0.42, 0.16, 0.06, shared.black, 0, s.front - 0.2, L + 0.02));
  for (const side of [-1, 1]) {
    body.add(box(0.42, 0.13, 0.08, shared.head, side * (W - 0.3), s.front - 0.12, L));
    body.add(box(0.12, 0.08, 0.2, paintMaterial, side * (W + 0.06), s.belt + 0.12, s.cabinFront - 0.2));
  }
  const brake = new THREE.MeshStandardMaterial({ color: "#a01018", emissive: "#ff1a28", emissiveIntensity: 0.35, roughness: 0.3 });
  for (const side of [-1, 1]) body.add(box(0.46, 0.2, 0.1, brake, side * (W - 0.3), s.rear - 0.16, -L - 0.04));
  body.add(box(0.5, 0.13, 0.03, shared.plate, 0, s.floor + 0.3, L + 0.08));
  body.add(box(0.5, 0.13, 0.03, shared.plate, 0, s.floor + 0.3, -L - 0.08));

  if (s.rails) for (const side of [-1, 1]) body.add(box(0.06, 0.06, roofLength * 0.9, shared.chrome, side * (cabinWidth / 2 - 0.12), s.roof + 0.12, (s.roofFront + s.roofRear) / 2));
  if (kind === "sports") {
    // A low spoiler.
    body.add(box(s.width * 0.9, 0.05, 0.3, shared.black, 0, s.rear + 0.22, -L + 0.2));
    for (const side of [-1, 1]) body.add(box(0.05, 0.2, 0.12, shared.black, side * s.width * 0.35, s.rear + 0.1, -L + 0.2));
  }
  if (sign) {
    const { sign: signTexture, checker: band } = taxiTextures();
    const signMaterial = new THREE.MeshStandardMaterial({ map: signTexture, emissive: "#ffffff", emissiveMap: signTexture, emissiveIntensity: 0.5, roughness: 0.4 });
    const signBox = box(0.78, 0.24, 0.3, signMaterial, 0, s.roof + 0.18, (s.roofFront + s.roofRear) / 2);
    signBox.rotation.y = Math.PI / 2;
    body.add(signBox);
    const stripeMaterial = new THREE.MeshStandardMaterial({ map: band, roughness: 0.4 });
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(cached("stripe", () => new THREE.PlaneGeometry(2.6, 0.14)), stripeMaterial);
      stripe.position.set(side * (W + 0.012), s.belt - 0.2, (s.cabinFront + s.cabinRear) / 2);
      stripe.rotation.y = side * (Math.PI / 2);
      body.add(stripe);
    }
  }

  const wheels: THREE.Group[] = [];
  const steering: THREE.Group[] = [];
  for (const z of [s.axle, -s.axle]) {
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (W - 0.2), s.wheel, z);
      const spin = makeWheel(s, sign || kind === "sports");
      pivot.add(spin);
      root.add(pivot);
      wheels.push(spin);
      if (z > 0) steering.push(pivot);
    }
  }
  return { root, body, wheels, steering, brake, wheelRadius: s.wheel };
}

/**
 * A lighter version for traffic and parked cars: the body's parts are merged
 * into one mesh per material, so each car costs a handful of draw calls.
 */
export function buildLightVehicle(kind: TrafficKind, colour: string): Vehicle {
  const vehicle = buildVehicle(kind, colour);
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  vehicle.body.updateMatrixWorld(true);
  for (const child of [...vehicle.body.children]) {
    if (!(child instanceof THREE.Mesh)) continue;
    const geometry = (child.geometry as THREE.BufferGeometry).clone();
    geometry.applyMatrix4(child.matrix);
    const clean = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(clean.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") clean.deleteAttribute(name);
    if (!clean.attributes.uv) clean.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((clean.attributes.position.count) * 2), 2));
    const list = groups.get(child.material as THREE.Material) ?? [];
    list.push(clean);
    groups.set(child.material as THREE.Material, list);
    vehicle.body.remove(child);
  }
  for (const [material, list] of groups) {
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.castShadow = material !== shared.head;
    vehicle.body.add(mesh);
  }
  return vehicle;
}

/** Lets the night make headlights glow brighter. */
export function setHeadlights(strength: number) {
  shared.head.emissiveIntensity = 0.6 + strength * 2.4;
}

export interface Person {
  root: THREE.Group;
  arm: THREE.Group;
  shirt: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
}

export function buildPerson(): Person {
  const root = new THREE.Group();
  const shirt = new THREE.MeshStandardMaterial({ color: "#e84a3c", roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: "#e0ac84", roughness: 0.7 });
  const hair = new THREE.MeshStandardMaterial({ color: "#1a1410", roughness: 0.9 });
  const trousers = shared.trim;
  for (const side of [-1, 1]) root.add(box(0.15, 0.86, 0.18, trousers, side * 0.11, 0.43, 0));
  const torso = new THREE.Mesh(cached("torso", () => new THREE.CylinderGeometry(0.2, 0.24, 0.72, 12)), shirt);
  torso.position.y = 1.2;
  torso.castShadow = true;
  root.add(torso);
  const head = new THREE.Mesh(cached("head", () => new THREE.SphereGeometry(0.15, 14, 10)), skin);
  head.position.y = 1.72;
  root.add(head);
  const cap = new THREE.Mesh(cached("hair", () => new THREE.SphereGeometry(0.16, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), hair);
  cap.position.y = 1.74;
  root.add(cap);
  root.add(box(0.1, 0.62, 0.11, shirt, -0.29, 1.2, 0));
  const arm = new THREE.Group();
  arm.position.set(0.29, 1.5, 0);
  arm.add(box(0.1, 0.62, 0.11, shirt, 0, -0.28, 0));
  root.add(arm);
  return { root, arm, shirt, skin, hair };
}
