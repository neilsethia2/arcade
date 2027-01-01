import * as THREE from "three";
import { COLUMNS, EDGE, HALF, type HopperState, type Row } from "./engine";

/**
 * Road Hopper in chunky voxel 3D: grass strips with blocky trees, roads with
 * little boxy cars, rivers with drifting logs, railway lines with flashing
 * signals, and a round-eared hamster hero. All original designs.
 */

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

  private buildRow(row: Row): RowMeshes {
    const group = new THREE.Group();
    group.position.z = -row.z;
    const night = this.look === "night";
    const movers: THREE.Object3D[] = [];
    let light: THREE.Mesh | null = null;
    if (row.kind === "grass") {
      const shade = row.z % 2 === 0 ? (night ? "#2f6a3a" : "#8fe06a") : night ? "#2a5f34" : "#84d461";
      group.add(this.block(WIDTH, 0.3, 1, shade, 0, -0.3));
      // Darker grass outside the play area.
      for (const side of [-1, 1]) group.add(this.block(EDGE - HALF, 0.32, 1, night ? "#1f4a28" : "#6cbf4c", side * (HALF + 0.5 + (EDGE - HALF) / 2), -0.3));
      for (const x of row.trees) {
        group.add(this.block(0.32, 0.4, 0.32, "#7a4a28", x, 0));
        const tall = (Math.abs(x * 7 + row.z * 3) % 3) + 1;
        group.add(this.block(0.8, 0.5 * tall, 0.8, night ? "#1f6a3a" : "#3fae4a", x, 0.4));
      }
    } else if (row.kind === "road") {
      group.add(this.block(WIDTH, 0.3, 1, night ? "#2a2d38" : "#4a4f5c", 0, -0.32));
      for (let x = -EDGE; x < EDGE; x += 1.2) group.add(this.block(0.5, 0.02, 0.06, "#e8e8e8", x, -0.02, 0.47));
      for (const mover of row.movers) {
        const car = new THREE.Group();
        const colour = CAR_COLOURS[mover.colour % CAR_COLOURS.length];
        const length = mover.length;
        car.add(this.block(length - 0.1, 0.38, 0.74, colour, length / 2, 0.12));
        car.add(this.block(Math.max(0.5, length * 0.5), 0.3, 0.62, "#ffffff", length / 2 + (row.speed > 0 ? -0.08 : 0.08), 0.5));
        car.add(this.block(Math.max(0.4, length * 0.5) - 0.1, 0.2, 0.64, "#2a3a55", length / 2 + (row.speed > 0 ? -0.08 : 0.08), 0.55));
        for (const wx of [0.22, length - 0.22]) for (const wz of [-0.38, 0.38]) car.add(this.block(0.24, 0.24, 0.1, "#1a1a1a", wx, 0, wz));
        const front = row.speed > 0 ? length - 0.02 : 0.02;
        car.add(this.block(0.04, 0.1, 0.16, "#fff8c0", front, 0.26, -0.22, night ? 3 : 0.6));
        car.add(this.block(0.04, 0.1, 0.16, "#fff8c0", front, 0.26, 0.22, night ? 3 : 0.6));
        group.add(car);
        movers.push(car);
      }
    } else if (row.kind === "river") {
      const water = new THREE.Mesh(this.box, new THREE.MeshStandardMaterial({ color: night ? "#1a3a8a" : "#3aa8ff", roughness: 0.15, metalness: 0.1, emissive: night ? "#0a1a4a" : "#0a3a6a", emissiveIntensity: 0.3 }));
      water.scale.set(WIDTH, 0.3, 1);
      water.position.set(0, -0.5, 0);
      water.receiveShadow = true;
      water.name = "water";
      group.add(water);
      for (const mover of row.movers) {
        const log = new THREE.Group();
        log.add(this.block(mover.length - 0.1, 0.3, 0.7, "#8a5a32", mover.length / 2, -0.32));
        log.add(this.block(mover.length - 0.1, 0.06, 0.5, "#a86e3e", mover.length / 2, -0.02));
        group.add(log);
        movers.push(log);
      }
    } else {
      group.add(this.block(WIDTH, 0.3, 1, night ? "#3a3440" : "#8a8078", 0, -0.32));
      for (let x = -EDGE; x < EDGE; x += 0.6) group.add(this.block(0.18, 0.06, 0.9, "#6a4a32", x, -0.04));
      group.add(this.block(WIDTH, 0.08, 0.08, "#c8ccd6", 0, 0.02, -0.28));
      group.add(this.block(WIDTH, 0.08, 0.08, "#c8ccd6", 0, 0.02, 0.28));
      // The signal post with its warning light.
      group.add(this.block(0.12, 1.2, 0.12, "#555a66", HALF + 0.8, 0, -0.45));
      light = this.block(0.26, 0.26, 0.12, "#440808", HALF + 0.8, 1.2, -0.45);
      group.add(light);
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
        if (object) object.position.x = mover.x;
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
