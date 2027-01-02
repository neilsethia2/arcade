import * as THREE from "three";
import { COLUMNS, EDGE, HALF, turtleDepth, type HopperState, type Row, type Zone } from "./engine";

/**
 * Road Hopper in chunky voxel 3D: grass strips with blocky trees, roads with
 * little boxy cars, rivers with drifting logs, railway lines with flashing
 * signals, and a round-eared hamster hero. All original designs.
 *
 * Each zone has its own ground and scenery: meadow trees, town pavements
 * with lamp posts and hydrants, a swamp with reeds and murky water, snow
 * with pine trees and snowmen, a desert with cacti and rocks. Roads carry
 * cars, long lorries or low sports cars; rivers carry logs, lily pads,
 * diving turtles or ice floes.
 */

interface ZoneLook {
  ground: [string, string];
  edge: string;
  water: string;
  road: string;
}

const ZONE_LOOKS: Record<Zone, { day: ZoneLook; night: ZoneLook }> = {
  meadow: { day: { ground: ["#8fe06a", "#84d461"], edge: "#6cbf4c", water: "#3aa8ff", road: "#4a4f5c" }, night: { ground: ["#2f6a3a", "#2a5f34"], edge: "#1f4a28", water: "#1a3a8a", road: "#2a2d38" } },
  town: { day: { ground: ["#cfd2d8", "#c4c8cf"], edge: "#a9adb6", water: "#3a98e8", road: "#3a3e48" }, night: { ground: ["#4a4d58", "#43464f"], edge: "#34363e", water: "#18347a", road: "#22242c" } },
  swamp: { day: { ground: ["#6f9f45", "#66943f"], edge: "#4f7a32", water: "#3f8f6a", road: "#4a4a40" }, night: { ground: ["#2a4a22", "#26441f"], edge: "#1c3418", water: "#173f33", road: "#26261f" } },
  snow: { day: { ground: ["#f4f7ff", "#e8eefb"], edge: "#d2ddf0", water: "#6fc2ff", road: "#5a6070" }, night: { ground: ["#8d97b8", "#8590b0"], edge: "#6c7696", water: "#22488e", road: "#30343f" } },
  desert: { day: { ground: ["#f2d48e", "#eacb80"], edge: "#d9b064", water: "#3aa8ff", road: "#6a5c4c" }, night: { ground: ["#7a6844", "#72613f"], edge: "#5c4e32", water: "#1a3a8a", road: "#3a3128" } },
};

const WIDTH = EDGE * 2 + 2;
const CAR_COLOURS = ["#ff5a4e", "#2f8fff", "#ffc23a", "#3fcf6a", "#b05aff", "#ff8ac8"];

export type HopperLook = "day" | "night";

interface RowMeshes {
  group: THREE.Group;
  movers: THREE.Object3D[];
  coin: THREE.Mesh | null;
  light: THREE.Mesh | null;
}

export class HopperScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
  private sun: THREE.DirectionalLight;
  private rows = new Map<number, RowMeshes>();
  private hero: THREE.Group;
  private hawk: THREE.Group;
  private look: HopperLook;
  private box = new THREE.BoxGeometry(1, 1, 1);
  private materials = new Map<string, THREE.MeshStandardMaterial>();
  private focusX = 0;
  private focusZ = 0;
  private clock = 0;

  constructor(canvas: HTMLCanvasElement, look: HopperLook) {
    this.look = look;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(look === "night" ? "#0b1230" : "#8fd3ff");
    this.scene.add(new THREE.HemisphereLight(look === "night" ? "#7080ff" : "#ffffff", look === "night" ? "#101020" : "#6a8a5a", look === "night" ? 0.7 : 1.4));
    this.sun = new THREE.DirectionalLight(look === "night" ? "#a8b8ff" : "#fff3dc", look === "night" ? 0.9 : 2.2);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun, this.sun.target);
    this.hero = this.buildHero();
    this.scene.add(this.hero);
    this.hawk = this.buildHawk();
    this.hawk.visible = false;
    this.scene.add(this.hawk);
  }

  private mat(colour: string, emissive = 0): THREE.MeshStandardMaterial {
    const key = `${colour}-${emissive}`;
    let material = this.materials.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.8, emissive: emissive ? colour : "#000000", emissiveIntensity: emissive });
      this.materials.set(key, material);
    }
    return material;
  }

  /** A box of the given size and colour, sitting with its bottom at y. */
  private block(w: number, h: number, d: number, colour: string, x = 0, y = 0, z = 0, emissive = 0): THREE.Mesh {
    const mesh = new THREE.Mesh(this.box, this.mat(colour, emissive));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildHero(): THREE.Group {
    const group = new THREE.Group();
    const body = new THREE.Group();
    body.name = "body";
    body.add(this.block(0.62, 0.5, 0.62, "#e8b070", 0, 0, 0));
    body.add(this.block(0.44, 0.34, 0.08, "#fff3e0", 0, 0.04, -0.3));
    body.add(this.block(0.16, 0.16, 0.1, "#e8b070", -0.2, 0.5, 0.05));
    body.add(this.block(0.16, 0.16, 0.1, "#e8b070", 0.2, 0.5, 0.05));
    body.add(this.block(0.08, 0.08, 0.04, "#ff9ab0", -0.2, 0.54, 0.0));
    body.add(this.block(0.08, 0.08, 0.04, "#ff9ab0", 0.2, 0.54, 0.0));
    body.add(this.block(0.08, 0.1, 0.04, "#111111", -0.14, 0.28, -0.32));
    body.add(this.block(0.08, 0.1, 0.04, "#111111", 0.14, 0.28, -0.32));
    body.add(this.block(0.1, 0.07, 0.05, "#ff6f91", 0, 0.2, -0.33));
    group.add(body);
    return group;
  }

  private buildHawk(): THREE.Group {
    const group = new THREE.Group();
    group.add(this.block(0.8, 0.5, 1.4, "#6b4a2a"));
    group.add(this.block(2.8, 0.12, 0.8, "#4a321c", 0, 0.25, 0.1));
    group.add(this.block(0.5, 0.45, 0.5, "#f4efe6", 0, 0.2, -0.85));
    group.add(this.block(0.18, 0.14, 0.25, "#ffc23a", 0, 0.2, -1.2));
    return group;
  }

  /** The thing standing on a grass square: a tree in the meadow, a lamp post in town, a cactus in the desert... */
  private obstacle(group: THREE.Group, zone: Zone, x: number, z: number) {
    const night = this.look === "night";
    const pick = Math.abs(x * 7 + z * 13) % 4;
    if (zone === "town") {
      if (pick === 0) {
        group.add(this.block(0.1, 1.5, 0.1, "#5a5f6a", x, 0));
        group.add(this.block(0.36, 0.08, 0.18, "#5a5f6a", x + 0.13, 1.5));
        group.add(this.block(0.2, 0.1, 0.16, "#fff3b0", x + 0.22, 1.42, 0, night ? 4 : 0.8));
      } else if (pick === 1) {
        group.add(this.block(0.3, 0.45, 0.3, "#e0302a", x, 0));
        group.add(this.block(0.44, 0.1, 0.14, "#e0302a", x, 0.22));
        group.add(this.block(0.18, 0.12, 0.18, "#c02020", x, 0.45));
      } else if (pick === 2) {
        group.add(this.block(0.42, 0.55, 0.36, "#2f6fd8", x, 0.28));
        group.add(this.block(0.1, 0.3, 0.1, "#333", x, 0));
      } else {
        group.add(this.block(0.7, 0.35, 0.7, "#8a6a4a", x, 0));
        group.add(this.block(0.6, 0.35, 0.6, night ? "#1f6a3a" : "#4fbf5a", x, 0.35));
        group.add(this.block(0.14, 0.14, 0.14, "#ff6fa8", x + 0.15, 0.7, 0.1));
      }
    } else if (zone === "desert") {
      if (pick < 3) {
        const tall = 0.9 + pick * 0.3;
        group.add(this.block(0.34, tall, 0.34, "#3f9a4a", x, 0));
        group.add(this.block(0.22, 0.14, 0.2, "#3f9a4a", x - 0.27, tall * 0.45));
        group.add(this.block(0.18, 0.36, 0.18, "#3f9a4a", x - 0.36, tall * 0.45));
        group.add(this.block(0.22, 0.14, 0.2, "#3f9a4a", x + 0.27, tall * 0.6));
        group.add(this.block(0.18, 0.3, 0.18, "#3f9a4a", x + 0.36, tall * 0.6));
      } else {
        group.add(this.block(0.8, 0.45, 0.7, "#b08a60", x, 0));
        group.add(this.block(0.5, 0.25, 0.45, "#c49a6c", x - 0.05, 0.45));
      }
    } else if (zone === "snow") {
      if (pick === 0) {
        group.add(this.block(0.6, 0.5, 0.6, "#ffffff", x, 0));
        group.add(this.block(0.44, 0.4, 0.44, "#ffffff", x, 0.5));
        group.add(this.block(0.06, 0.06, 0.2, "#ff8a1f", x, 0.7, -0.3));
        group.add(this.block(0.4, 0.2, 0.4, "#222", x, 0.9));
      } else {
        group.add(this.block(0.24, 0.3, 0.24, "#6a4a32", x, 0));
        [0.9, 0.7, 0.48].forEach((size, i) => {
          group.add(this.block(size, 0.42, size, night ? "#1a4a30" : "#2a6a3a", x, 0.3 + i * 0.38));
          group.add(this.block(size * 0.9, 0.08, size * 0.9, "#ffffff", x, 0.3 + i * 0.38 + 0.42));
        });
      }
    } else if (zone === "swamp") {
      if (pick === 0) {
        for (let i = 0; i < 5; i += 1) group.add(this.block(0.06, 0.6 + (i % 3) * 0.25, 0.06, "#6a8a3a", x - 0.24 + i * 0.12, 0, (i % 2) * 0.15 - 0.07));
        group.add(this.block(0.08, 0.18, 0.08, "#7a4a28", x, 0.9));
      } else if (pick === 1) {
        group.add(this.block(0.18, 0.3, 0.18, "#f4efe6", x, 0));
        group.add(this.block(0.55, 0.2, 0.55, "#d83a3a", x, 0.3));
        group.add(this.block(0.08, 0.04, 0.08, "#ffffff", x + 0.12, 0.5, 0.1));
      } else {
        group.add(this.block(0.32, 0.6, 0.32, "#5a3e28", x, 0));
        group.add(this.block(1.0, 0.5, 1.0, night ? "#1a4a2a" : "#4a7a2a", x, 0.6));
        group.add(this.block(0.8, 0.5, 0.2, night ? "#1a4a2a" : "#4a7a2a", x, 0.2, 0.42));
      }
    } else {
      group.add(this.block(0.32, 0.4, 0.32, "#7a4a28", x, 0));
      const tall = (Math.abs(x * 7 + z * 3) % 3) + 1;
      group.add(this.block(0.8, 0.5 * tall, 0.8, night ? "#1f6a3a" : "#3fae4a", x, 0.4));
      if (pick === 3) group.add(this.block(0.14, 0.14, 0.14, "#ff3b4a", x + 0.3, 0.5 * tall, -0.2));
    }
  }

  private buildRow(row: Row): RowMeshes {
    const group = new THREE.Group();
    group.position.z = -row.z;
    const night = this.look === "night";
    const zone: Zone = row.zone ?? "meadow";
    const palette = ZONE_LOOKS[zone][night ? "night" : "day"];
    const movers: THREE.Object3D[] = [];
    let light: THREE.Mesh | null = null;
    if (row.kind === "grass") {
      const shade = palette.ground[((row.z % 2) + 2) % 2];
      group.add(this.block(WIDTH, 0.3, 1, shade, 0, -0.3));
      // Darker ground outside the play area.
      for (const side of [-1, 1]) group.add(this.block(EDGE - HALF, 0.32, 1, palette.edge, side * (HALF + 0.5 + (EDGE - HALF) / 2), -0.3));
      if (zone === "town") for (let x = -EDGE; x < EDGE; x += 1) group.add(this.block(0.02, 0.01, 1, "#9a9ea8", x + 0.5, 0.0));
      for (const x of row.trees) this.obstacle(group, zone, x, row.z);
      // A few flowers, tufts or pebbles for texture.
      for (let i = 0; i < 3; i += 1) {
        const fx = ((row.z * 37 + i * 53) % (COLUMNS * 10)) / 10 - HALF;
        if (row.trees.includes(Math.round(fx))) continue;
        const colour = zone === "snow" ? "#c8d8f0" : zone === "desert" ? "#c8a060" : zone === "town" ? "#aab0b8" : ["#ffffff", "#ffd23f", "#ff7aa8"][i];
        group.add(this.block(0.1, 0.06, 0.1, colour, fx, 0, ((i * 0.31) % 0.6) - 0.3));
      }
    } else if (row.kind === "road") {
      group.add(this.block(WIDTH, 0.3, 1, palette.road, 0, -0.32));
      const highway = row.variant === "highway";
      for (let x = -EDGE; x < EDGE; x += 1.2) group.add(this.block(0.5, 0.02, 0.06, highway ? "#ffd23f" : "#e8e8e8", x, -0.02, 0.47));
      if (highway) group.add(this.block(WIDTH, 0.02, 0.04, "#e8e8e8", 0, -0.02, -0.47));
      for (const mover of row.movers) {
        const car = this.vehicle(mover.type ?? "car", mover.length, CAR_COLOURS[mover.colour % CAR_COLOURS.length], row.speed > 0, night);
        group.add(car);
        movers.push(car);
      }
    } else if (row.kind === "river") {
      const water = new THREE.Mesh(this.box, new THREE.MeshStandardMaterial({ color: palette.water, roughness: 0.15, metalness: 0.1, emissive: palette.water, emissiveIntensity: 0.12 }));
      water.scale.set(WIDTH, 0.3, 1);
      water.position.set(0, -0.5, 0);
      water.receiveShadow = true;
      water.name = "water";
      group.add(water);
      for (const mover of row.movers) {
        const thing = new THREE.Group();
        const type = mover.type ?? "log";
        if (type === "pad") {
          const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 18, 1, false, 0.3, Math.PI * 2 - 0.6), this.mat("#3f9a3a"));
          pad.position.set(0.5, -0.32, 0);
          pad.receiveShadow = true;
          thing.add(pad);
          if (Math.abs(mover.x * 7 + row.z) % 3 < 1) thing.add(this.block(0.14, 0.12, 0.14, "#ff9ad0", 0.6, -0.29, 0.1));
        } else if (type === "turtle") {
          for (let i = 0; i < mover.length; i += 1) {
            thing.add(this.block(0.72, 0.26, 0.7, "#2f7a3a", i + 0.5, -0.36));
            thing.add(this.block(0.5, 0.12, 0.5, "#4f9a4a", i + 0.5, -0.1));
            thing.add(this.block(0.2, 0.16, 0.2, "#8ac85a", i + 0.5 + (row.speed > 0 ? 0.42 : -0.42), -0.32));
          }
        } else if (type === "floe") {
          thing.add(this.block(mover.length - 0.1, 0.2, 0.8, "#f4faff", mover.length / 2, -0.32));
          thing.add(this.block(mover.length * 0.5, 0.08, 0.5, "#dceeff", mover.length * 0.45, -0.12));
        } else {
          thing.add(this.block(mover.length - 0.1, 0.3, 0.7, "#8a5a32", mover.length / 2, -0.32));
          thing.add(this.block(mover.length - 0.1, 0.06, 0.5, "#a86e3e", mover.length / 2, -0.02));
          thing.add(this.block(0.06, 0.26, 0.5, "#c8945a", 0.05, -0.3));
          thing.add(this.block(0.06, 0.26, 0.5, "#c8945a", mover.length - 0.15, -0.3));
        }
        thing.userData.turtle = type === "turtle";
        group.add(thing);
        movers.push(thing);
      }
    } else {
      group.add(this.block(WIDTH, 0.3, 1, night ? "#3a3440" : zone === "snow" ? "#b8bcc8" : zone === "desert" ? "#a8906a" : "#8a8078", 0, -0.32));
      for (let x = -EDGE; x < EDGE; x += 0.6) group.add(this.block(0.18, 0.06, 0.9, "#6a4a32", x, -0.04));
      group.add(this.block(WIDTH, 0.08, 0.08, "#c8ccd6", 0, 0.02, -0.28));
      group.add(this.block(WIDTH, 0.08, 0.08, "#c8ccd6", 0, 0.02, 0.28));
      // The signal post with its warning light; a double line has two lights.
      group.add(this.block(0.12, 1.2, 0.12, "#555a66", HALF + 0.8, 0, -0.45));
      light = this.block(0.26, 0.26, 0.12, "#440808", HALF + 0.8, 1.2, -0.45);
      group.add(light);
      if (row.variant === "double") group.add(this.block(0.26, 0.1, 0.12, "#ffd23f", HALF + 0.8, 1.02, -0.45));
    }
    if (row.coin !== null) {
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 20), new THREE.MeshStandardMaterial({ color: "#ffc531", metalness: 0.6, roughness: 0.3, emissive: "#a86a00", emissiveIntensity: 0.4 }));
      coin.rotation.x = Math.PI / 2;
      coin.position.set(row.coin, 0.35, 0);
      coin.castShadow = true;
      group.add(coin);
      this.scene.add(group);
      return { group, movers, coin, light };
    }
    this.scene.add(group);
    return { group, movers, coin: null, light };
  }

  /** A car, a lorry or a low sports car, facing the way its lane runs. */
  private vehicle(type: string, length: number, colour: string, right: boolean, night: boolean): THREE.Group {
    const car = new THREE.Group();
    const front = right ? length - 0.02 : 0.02;
    const lamp = (z: number) => car.add(this.block(0.04, 0.1, 0.16, "#fff8c0", front, 0.26, z, night ? 3 : 0.6));
    if (type === "truck") {
      const cabX = right ? length - 0.45 : 0.45;
      car.add(this.block(0.8, 0.7, 0.76, colour, cabX, 0.12));
      car.add(this.block(0.1, 0.3, 0.64, "#2a3a55", right ? length - 0.08 : 0.08, 0.45));
      const boxX = right ? (length - 0.9) / 2 : 0.9 + (length - 0.9) / 2;
      car.add(this.block(length - 1.0, 0.9, 0.8, "#f0f0f0", boxX, 0.14));
      car.add(this.block(length - 1.05, 0.2, 0.82, colour, boxX, 0.5));
      for (const wx of [0.3, length / 2, length - 0.3]) for (const wz of [-0.4, 0.4]) car.add(this.block(0.28, 0.28, 0.1, "#1a1a1a", wx, 0, wz));
    } else if (type === "racer") {
      car.add(this.block(length - 0.05, 0.24, 0.72, colour, length / 2, 0.1));
      car.add(this.block(0.5, 0.18, 0.56, "#1a2540", length / 2 + (right ? -0.05 : 0.05), 0.34));
      const tail = right ? 0.08 : length - 0.08;
      car.add(this.block(0.1, 0.18, 0.72, "#111", tail, 0.36));
      car.add(this.block(0.12, 0.04, 0.74, colour, tail, 0.54));
      car.add(this.block(length * 0.6, 0.02, 0.1, "#ffffff", length / 2, 0.35, 0));
      for (const wx of [0.2, length - 0.2]) for (const wz of [-0.38, 0.38]) car.add(this.block(0.24, 0.22, 0.1, "#1a1a1a", wx, 0, wz));
    } else {
      car.add(this.block(length - 0.1, 0.38, 0.74, colour, length / 2, 0.12));
      car.add(this.block(Math.max(0.5, length * 0.5), 0.3, 0.62, "#ffffff", length / 2 + (right ? -0.08 : 0.08), 0.5));
      car.add(this.block(Math.max(0.4, length * 0.5) - 0.1, 0.2, 0.64, "#2a3a55", length / 2 + (right ? -0.08 : 0.08), 0.55));
      for (const wx of [0.22, length - 0.22]) for (const wz of [-0.38, 0.38]) car.add(this.block(0.24, 0.24, 0.1, "#1a1a1a", wx, 0, wz));
    }
    lamp(-0.22);
    lamp(0.22);
    return car;
  }

  private trainFor(row: RowMeshes, length: number): THREE.Group {
    const train = new THREE.Group();
    for (let i = 0; i < length; i += 3.5) {
      train.add(this.block(3.3, 0.9, 0.82, i === 0 ? "#ff3048" : "#2f5fcf", i + 1.65, 0.08));
      train.add(this.block(3.0, 0.22, 0.6, "#ffffff", i + 1.65, 0.6));
    }
    row.group.add(train);
    return train;
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    const view = 7.2;
    Object.assign(this.camera, { left: -view * aspect, right: view * aspect, top: view, bottom: -view });
    this.camera.updateProjectionMatrix();
  }

  render(state: HopperState, dt: number) {
    this.clock += dt;
    // Add meshes for new rows and drop ones that have scrolled away.
    for (const row of state.rows.values()) if (!this.rows.has(row.z)) this.rows.set(row.z, this.buildRow(row));
    for (const [z, meshes] of this.rows) {
      const row = state.rows.get(z);
      if (!row) {
        this.scene.remove(meshes.group);
        this.rows.delete(z);
        continue;
      }
      if (row.kind === "rail") {
        if (row.movers.length > 0 && meshes.movers.length === 0) meshes.movers.push(this.trainFor(meshes, row.movers[0].length));
        if (row.movers.length === 0 && meshes.movers.length > 0) {
          for (const mover of meshes.movers) meshes.group.remove(mover);
          meshes.movers = [];
        }
        if (meshes.light) meshes.light.material = this.mat(row.warning && Math.floor(this.clock * 6) % 2 === 0 ? "#ff2020" : "#440808", row.warning ? 3 : 0);
      }
      row.movers.forEach((mover, i) => {
        const object = meshes.movers[i];
        if (!object) return;
        object.position.x = mover.x;
        // Diving turtles sink under the water and come back up.
        if (object.userData.turtle) object.position.y = -turtleDepth(mover, state.time) * 0.45;
      });
      if (meshes.coin) {
        meshes.coin.visible = row.coin !== null;
        meshes.coin.rotation.z += dt * 3;
      }
    }

    // The hero: an arc through the air on each hop, with a squash on landing.
    const t = state.hop;
    const x = state.fromX + (state.x - state.fromX) * Math.min(1, t);
    const z = state.fromZ + (state.z - state.fromZ) * Math.min(1, t);
    const arc = Math.sin(Math.min(1, t) * Math.PI) * 0.45;
    this.hero.position.set(x, arc, -z);
    const body = this.hero.getObjectByName("body")!;
    const squash = t >= 1 ? 1 : 1 - Math.sin(t * Math.PI) * -0.12;
    body.scale.set(1, squash, 1);
    const turn = { up: 0, down: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[state.facing];
    this.hero.rotation.y = turn;
    if (state.dead === "car" || state.dead === "train") body.scale.set(1.3, 0.15, 1.3);
    this.hero.visible = !(state.dead === "water" || state.dead === "drift") || this.clock % 0.3 < 0.15;

    // The hawk swoops in from above.
    this.hawk.visible = state.dead === "hawk";
    if (this.hawk.visible) {
      const swoop = Math.min(1, (this.hawk.userData.t = (this.hawk.userData.t ?? 0) + dt * 1.6));
      this.hawk.position.set(x, 6 - swoop * 5.4, -z - 6 + swoop * 6);
      if (swoop >= 1) this.hero.position.y = 1.2 + (this.clock % 1);
    } else this.hawk.userData.t = 0;

    // The camera drifts forward, keeping the hero in the lower middle of the view.
    const targetZ = Math.max(state.scroll, state.z - 1);
    this.focusZ += (targetZ - this.focusZ) * Math.min(1, dt * 4);
    this.focusX += (Math.max(-2, Math.min(2, x)) - this.focusX) * Math.min(1, dt * 3);
    this.camera.position.set(this.focusX + 5, 12, -this.focusZ + 9);
    this.camera.lookAt(this.focusX, 0, -this.focusZ - 2.5);
    this.sun.position.set(this.focusX + 6, 14, -this.focusZ + 6);
    this.sun.target.position.set(this.focusX, 0, -this.focusZ - 3);
    this.renderer.render(this.scene, this.camera);
    void COLUMNS;
  }

  reset() {
    for (const meshes of this.rows.values()) this.scene.remove(meshes.group);
    this.rows.clear();
    this.focusX = 0;
    this.focusZ = 0;
  }

  dispose() {
    this.reset();
    this.box.dispose();
    for (const material of this.materials.values()) material.dispose();
    this.renderer.dispose();
  }
}
