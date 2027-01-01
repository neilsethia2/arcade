import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildCar, designHeight, disposeObject } from "./CarModel";
import {
  DROP_TIME,
  RISE_TIME,
  RAMP_HEIGHT,
  RAMP_LENGTH,
  RAMP_WIDTH,
  SHAKE_TIME,
  arenaRadius,
  topSpeed,
  type Car,
  type PickupKind,
  type Ramp,
  type World,
  type WorldEvent,
} from "./engine";
import { HEX_RADIUS } from "./hex";

/**
 * Draws a Survival Race world in 3D with three.js. The rules live in
 * engine.ts; this file turns the current state into a picture.
 *
 * The look follows the original game: a huge, thick floor of pale hexagon
 * tiles under a bright sky, tiles taking the colour of whichever car drove
 * over them before they crumble away, and a chase camera riding just above
 * and behind your car. "Neon Night" swaps in a dark navy sky and cyan,
 * purple, lavender and pink tiles.
 *
 * Drawing is kept light: the tiles are one instanced mesh and only the
 * tiles that are changing are updated each frame, only the cars cast
 * shadows (from a small shadow area that follows the player), and effects
 * reuse a fixed pool of pieces.
 */

export type LookId = "sunny" | "night";

interface Look {
  skyTop: string;
  skyHorizon: string;
  skyBelow: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  /** Tile top colours; each tile picks one and varies it slightly. */
  tiles: string[];
  /** How much the tile colours vary, in lightness. */
  tileVariation: number;
  /** Colour of the tiles' sides. */
  walls: string;
  sun: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  /** How much a trail tile takes its car's colour (0 to 1). */
  trailTint: number;
  /** How strongly tiles glow in their own colour. */
  glow: number;
  stars: boolean;
}

const LOOKS: Record<LookId, Look> = {
  sunny: {
    skyTop: "#1fb0e6",
    skyHorizon: "#c9eef7",
    skyBelow: "#9fdcec",
    fog: "#cdeef7",
    fogNear: 28,
    fogFar: 120,
    tiles: ["#f7f9fb", "#f2f5f8", "#fbfcfd"],
    tileVariation: 0.015,
    walls: "#aeb8c2",
    sun: "#ffffff",
    sunIntensity: 1.9,
    hemiSky: "#ffffff",
    hemiGround: "#b8d4dd",
    hemiIntensity: 1.2,
    exposure: 1.0,
    trailTint: 0.42,
    glow: 0,
    stars: false,
  },
  night: {
    skyTop: "#03040b",
    skyHorizon: "#111634",
    skyBelow: "#05071a",
    fog: "#0c1130",
    fogNear: 30,
    fogFar: 120,
    tiles: ["#47d3ff", "#86e8ff", "#8b5cff", "#b9a2ff", "#d9c8ff", "#ff5fc8"],
    tileVariation: 0.06,
    walls: "#4b4f72",
    sun: "#dfe4ff",
    sunIntensity: 1.5,
    hemiSky: "#b9c0ff",
    hemiGround: "#1a1840",
    hemiIntensity: 1.2,
    exposure: 1.05,
    trailTint: 0.7,
    glow: 0.22,
    stars: true,
  },
};

const TILE_DEPTH = 2.6;
/** The tiles are drawn slightly smaller than their spacing, leaving the thin lines between them. */
const TILE_SCALE = 0.982;
/** The rounded-off top edge of each tile: how far in and down it slopes. */
const BEVEL_IN = 0.2;
const BEVEL_DOWN = 0.14;
const DEBRIS = 260;
const COINS = 40;
const PICKUP_POOL = 10;

/**
 * Drawing quality, from 3 (sharpest, full Retina, soft shadows) down to 0
 * (lower resolution, no shadow map). The game starts at 2 and steps down
 * by itself if frames take too long, so it stays smooth on slower Macs.
 */
export type Quality = 0 | 1 | 2 | 3;

interface Piece {
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  size: number;
}

/** Where a rival's label goes on screen, for the page to draw. */
export interface Label {
  id: number;
  name: string;
  paint: string;
  /** Position in the canvas, from 0 to 1 across and down. */
  x: number;
  y: number;
  /** On screen (show the name) or off it (show an arrow at the edge). */
  onScreen: boolean;
  /** For arrows: the direction to point, in radians (0 is right). */
  angle: number;
  distance: number;
}

export class SurvivalScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(56, 1, 0.3, 700);
  private look: Look;
  private tiles: THREE.InstancedMesh | null = null;
  private tileBase: THREE.Color[] = [];
  private tileSpin: number[] = [];
  private tileState: string[] = [];
  private cars = new Map<number, THREE.Group>();
  private blobs = new Map<number, THREE.Mesh>();
  private carPaint = new Map<number, THREE.Color>();
  private lastHeading = new Map<number, number>();
  private lean = new Map<number, number>();
  private crown: THREE.Group;
  private coins: THREE.InstancedMesh;
  private dust!: THREE.Points;
  private dustData: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number }> = [];
  private dustNext = 0;
  private debris: THREE.InstancedMesh;
  private pieces: Piece[] = [];
  private nextPiece = 0;
  private sun: THREE.DirectionalLight;
  private dummy = new THREE.Object3D();
  private colour = new THREE.Color();
  private cameraYaw = 0;
  private cameraPosition = new THREE.Vector3(0, 60, 60);
  private cameraTarget = new THREE.Vector3();
  private clock = 0;
  private blobTexture: THREE.Texture;
  private environment: THREE.Texture | null;
  private quality: Quality = 2;
  private ramps: THREE.Group[] = [];
  private rampSpin: number[] = [];
  private pickups: Record<PickupKind, THREE.Group[]>;
  private springs = new Map<number, { offset: number; speed: number; pitch: number }>();
  private fov = 56;
  private riseGlow = new THREE.Color("#8fe3ff");
  private baseFov = 56;

  constructor(canvas: HTMLCanvasElement, lookId: LookId) {
    this.look = LOOKS[lookId];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(pixelRatioFor(this.quality));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = this.look.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.fog = new THREE.Fog(this.look.fog, this.look.fogNear, this.look.fogFar);
    // Soft reflections, so the glossy paint and glass catch the light like a toy car's.
    this.environment = studioEnvironment(this.renderer);
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.45;
    const fill = this.environment ? 0 : 0.35;
    this.scene.add(this.makeSky());
    if (this.look.stars) this.scene.add(this.makeStars());
    else this.scene.add(makeSunAndClouds());

    // Without reflections, a little more soft light makes up the difference.
    this.scene.add(new THREE.HemisphereLight(this.look.hemiSky, this.look.hemiGround, this.look.hemiIntensity + fill));
    this.sun = new THREE.DirectionalLight(this.look.sun, this.look.sunIntensity);
    this.sun.castShadow = true;
    // A small shadow area that follows the player keeps shadows crisp and cheap.
    Object.assign(this.sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 120 });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.blobTexture = makeBlobTexture();
    this.crown = makeCrown();
    this.crown.visible = false;
    this.scene.add(this.crown);

    // Coins: gold discs standing on their edge.
    const coinGeometry = new THREE.CylinderGeometry(0.62, 0.62, 0.14, 24);
    coinGeometry.rotateX(Math.PI / 2);
    this.coins = new THREE.InstancedMesh(
      coinGeometry,
      new THREE.MeshStandardMaterial({ color: "#ffc531", metalness: 0.55, roughness: 0.3, emissive: "#a86a00", emissiveIntensity: 0.45 }),
      COINS,
    );
    this.coins.castShadow = true;
    this.coins.count = 0;
    this.scene.add(this.coins);

    // Crumbs of tile and sparks from crashes, all from one pool.
    this.debris = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), DEBRIS);
    const hidden = new THREE.Matrix4().makeTranslation(0, -999, 0).scale(new THREE.Vector3(0.001, 0.001, 0.001));
    for (let i = 0; i < DEBRIS; i += 1) {
      this.pieces.push({ life: 0, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, size: 1 });
      this.debris.setColorAt(i, new THREE.Color("#ffffff"));
      this.debris.setMatrixAt(i, hidden);
    }
    this.scene.add(this.debris);
    this.dust = this.makeDust();
    this.scene.add(this.dust);

    // Power-ups floating above the floor, drawn from small pools.
    this.pickups = {
      speed: Array.from({ length: PICKUP_POOL }, () => this.addHidden(makeSpeedPickup())),
      shield: Array.from({ length: PICKUP_POOL }, () => this.addHidden(makeShieldPickup())),
      magnet: Array.from({ length: PICKUP_POOL }, () => this.addHidden(makeMagnetPickup())),
    };
  }

  private addHidden(group: THREE.Group): THREE.Group {
    group.visible = false;
    this.scene.add(group);
    return group;
  }

  /** Sets how sharp (and how costly) the drawing is. */
  setQuality(level: Quality): void {
    if (level === this.quality) return;
    this.quality = level;
    this.renderer.setPixelRatio(pixelRatioFor(level));
    const size = level >= 2 ? 2048 : 1024;
    this.sun.castShadow = level >= 1;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      (this.sun.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
    }
  }

  getQuality(): Quality {
    return this.quality;
  }

  // ---------- Building ----------

  private makeSky(): THREE.Mesh {
    const geometry = new THREE.SphereGeometry(600, 32, 16);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(this.look.skyTop) },
        horizon: { value: new THREE.Color(this.look.skyHorizon) },
        below: { value: new THREE.Color(this.look.skyBelow) },
      },
      vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 below; varying vec3 vPos;
        void main() {
          float h = normalize(vPos).y;
          vec3 c = h > 0.0 ? mix(horizon, top, pow(smoothstep(0.0, 0.55, h), 0.8)) : mix(horizon, below, smoothstep(0.0, -0.25, h));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    return new THREE.Mesh(geometry, material);
  }

  private makeStars(): THREE.Points {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.92 + 0.08);
      positions.set([Math.sin(phi) * Math.cos(theta) * 500, Math.cos(phi) * 500, Math.sin(phi) * Math.sin(theta) * 500], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return new THREE.Points(geometry, new THREE.PointsMaterial({ color: "#ffffff", size: 1.5, sizeAttenuation: false, fog: false }));
  }

  /** Builds the arena tiles and the cars for a new round. */
  setWorld(world: World): void {
    this.clearWorld();

    // One hexagon column per tile: a flat top, a bevelled edge that catches the light, and deep sides
    // (which show as the walls of the holes).
    const geometry = hexTileGeometry(HEX_RADIUS * TILE_SCALE);
    const walls = new THREE.MeshStandardMaterial({ color: this.look.walls, roughness: 0.85, flatShading: true });
    // A fine grain on the tile tops, so they read as real plastic rather than flat colour.
    const grain = tileGrain();
    const tops = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7, metalness: 0, map: grain, roughnessMap: grain, bumpMap: grain, bumpScale: 0.6 });
    if (this.look.glow > 0) {
      const glow = this.look.glow.toFixed(2);
      tops.onBeforeCompile = (shader) => {
        // Each tile glows a little in its own colour.
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * ${glow};`,
        );
      };
    }
    // The geometry's groups are the top (with its bevel) and the sides.
    this.tiles = new THREE.InstancedMesh(geometry, [tops, walls], world.tiles.length);
    this.tiles.receiveShadow = true;
    this.tiles.castShadow = false;
    this.tileBase = world.tiles.map((tile, i) => {
      const palette = this.look.tiles;
      const pick = palette.length > 3 ? palette[(tile.shade * 2 + (i % 2)) % palette.length] : palette[i % palette.length];
      const colour = new THREE.Color(pick);
      colour.offsetHSL(0, 0, (Math.random() - 0.5) * this.look.tileVariation * 2);
      return colour;
    });
    this.tileSpin = world.tiles.map(() => (Math.random() - 0.5) * 5);
    this.tileState = world.tiles.map(() => "");
    world.tiles.forEach((tile, i) => {
      this.placeTile(i, tile.x, 0, tile.z, 0, 0, 1);
      this.tiles!.setColorAt(i, this.tileBase[i]);
    });
    this.tiles.instanceMatrix.needsUpdate = true;
    this.scene.add(this.tiles);

    const blobMaterial = new THREE.MeshBasicMaterial({ alphaMap: this.blobTexture, transparent: true, depthWrite: false, opacity: 0.55, color: "#000000" });
    const blobGeometry = new THREE.PlaneGeometry(1, 1);
    blobGeometry.rotateX(-Math.PI / 2);
    for (const car of world.cars) {
      const group = buildCar(car.def.style, car.paint, car.def.trim);
      this.cars.set(car.id, group);
      this.scene.add(group);
      // A soft dark patch under each car, so it sits on the floor and its height shows when it jumps.
      const blob = new THREE.Mesh(blobGeometry, blobMaterial);
      blob.scale.set(4.6, 1, 2.9);
      blob.renderOrder = 2;
      this.blobs.set(car.id, blob);
      this.scene.add(blob);
      this.carPaint.set(car.id, new THREE.Color(car.paint));
      this.lastHeading.set(car.id, car.heading);
      this.lean.set(car.id, 0);
    }
    this.ramps = world.ramps.map(() => {
      const mesh = makeRamp(this.look);
      this.scene.add(mesh);
      return mesh;
    });
    this.rampSpin = world.ramps.map(() => (Math.random() - 0.5) * 3);
    this.springs.clear();
    for (const car of world.cars) this.springs.set(car.id, { offset: 0, speed: 0, pitch: 0 });

    const player = world.cars.find((car) => car.isPlayer) ?? null;
    if (player) this.cameraYaw = player.heading;
    this.update(world, 0, player, true);
  }

  private clearWorld(): void {
    if (this.tiles) {
      this.scene.remove(this.tiles);
      this.tiles.geometry.dispose();
      for (const material of this.tiles.material as THREE.Material[]) material.dispose();
      this.tiles = null;
    }
    for (const group of this.cars.values()) {
      this.scene.remove(group);
      disposeObject(group);
    }
    for (const blob of this.blobs.values()) this.scene.remove(blob);
    for (const ramp of this.ramps) {
      this.scene.remove(ramp);
      disposeObject(ramp);
    }
    this.ramps = [];
    this.cars.clear();
    this.blobs.clear();
    this.crown.visible = false;
    for (const piece of this.pieces) piece.life = 0;
  }

  private placeTile(i: number, x: number, y: number, z: number, tiltX: number, tiltZ: number, scale: number): void {
    const d = this.dummy;
    d.position.set(x, y, z);
    d.rotation.set(tiltX, 0, tiltZ);
    d.scale.setScalar(scale);
    d.updateMatrix();
    this.tiles!.setMatrixAt(i, d.matrix);
  }

  // ---------- Each frame ----------

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    // Wider view on tall windows so the car never feels cramped.
    this.baseFov = this.camera.aspect < 1.3 ? 66 : 58;
    this.camera.fov = this.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Brings the picture up to date with the world and draws it. `follow` is
   * the car the camera chases (null for an overview). `events` is everything
   * that happened since the last picture (several game steps can pass
   * between two pictures).
   */
  update(world: World, dt: number, follow: Car | null, snapCamera = false, events: WorldEvent[] = world.events): void {
    this.clock += dt;
    this.updateTiles(world);
    this.updateRamps(world);
    this.updateCars(world, dt, events);
    this.updateDust(dt);
    this.updateCoins(world);
    this.updatePickups(world);
    this.updateEffects(world, dt, events);
    this.updateCamera(follow, dt, snapCamera);
    this.renderer.render(this.scene, this.camera);
  }

  private updateRamps(world: World): void {
    world.ramps.forEach((ramp: Ramp, i) => {
      const mesh = this.ramps[i];
      if (!mesh) return;
      mesh.visible = ramp.state !== "gone";
      if (!mesh.visible) return;
      mesh.position.set(ramp.x, 0, ramp.z);
      mesh.rotation.set(0, -ramp.angle, 0);
      if (ramp.state === "dropping") {
        const t = ramp.timer;
        mesh.position.y = -0.5 * 34 * t * t;
        mesh.rotation.x = t * this.rampSpin[i];
        mesh.rotation.z = t * this.rampSpin[i] * 0.5;
      }
    });
  }

  private updatePickups(world: World): void {
    const used: Record<PickupKind, number> = { speed: 0, shield: 0, magnet: 0 };
    for (const pickup of world.pickups) {
      const mesh = this.pickups[pickup.kind][used[pickup.kind]];
      if (!mesh) continue;
      used[pickup.kind] += 1;
      mesh.visible = true;
      mesh.position.set(pickup.x, 1.35 + Math.sin(this.clock * 2.6 + pickup.spin) * 0.22, pickup.z);
      const icon = mesh.getObjectByName("icon");
      if (icon) icon.rotation.y = pickup.spin + this.clock * 2.2;
      const halo = mesh.getObjectByName("halo");
      if (halo) {
        halo.scale.setScalar(1 + Math.sin(this.clock * 5 + pickup.spin) * 0.08);
        halo.rotation.y = pickup.spin + this.clock * 2.2;
      }
    }
    for (const kind of Object.keys(this.pickups) as PickupKind[]) {
      const pool = this.pickups[kind];
      for (let i = used[kind]; i < pool.length; i += 1) pool[i].visible = false;
    }
  }

  private updateTiles(world: World): void {
    const mesh = this.tiles;
    if (!mesh) return;
    let changed = false;
    const tiles = world.tiles;
    for (let i = 0; i < tiles.length; i += 1) {
      const tile = tiles[i];
      const state = tile.state;
      // Solid and gone tiles never move: only touch them when they change.
      if ((state === "solid" || state === "gone") && this.tileState[i] === state) continue;
      this.tileState[i] = state;
      changed = true;
      const base = this.tileBase[i];
      if (state === "solid") {
        this.placeTile(i, tile.x, 0, tile.z, 0, 0, 1);
        mesh.setColorAt(i, base);
      } else if (state === "rising") {
        // Grows back up from below with a little overshoot, glowing as it comes.
        const k = Math.min(1, tile.timer / RISE_TIME);
        const c1 = 1.7;
        const eased = 1 + (c1 + 1) * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
        this.placeTile(i, tile.x, -3.2 * (1 - eased), tile.z, 0, 0, 0.6 + 0.4 * Math.min(1, k * 1.5));
        mesh.setColorAt(i, this.colour.copy(base).lerp(this.riseGlow, (1 - k) * 0.6));
      } else if (state === "gone") {
        this.placeTile(i, tile.x, -400, tile.z, 0, 0, 0.001);
      } else {
        const paint = tile.owner !== null ? this.carPaint.get(tile.owner) : undefined;
        const tint = paint ? this.colour.copy(base).lerp(paint, this.look.trailTint) : this.colour.copy(base).lerp(new THREE.Color("#ff8a8a"), 0.3);
        if (state === "shaking") {
          const k = tile.timer / SHAKE_TIME;
          const wobble = 0.02 + k * 0.06;
          this.placeTile(i, tile.x, -k * 0.12, tile.z, Math.sin(this.clock * 55 + i) * wobble, Math.cos(this.clock * 47 + i * 1.3) * wobble, 1);
          mesh.setColorAt(i, tint);
        } else {
          const t = tile.timer;
          const fall = 0.5 * 34 * t * t;
          this.placeTile(i, tile.x, -0.12 - fall, tile.z, t * this.tileSpin[i], t * this.tileSpin[i] * 0.6, Math.max(0.001, 1 - (t / DROP_TIME) * 0.5));
          mesh.setColorAt(i, tint.multiplyScalar(0.92));
        }
      }
    }
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private updateCars(world: World, dt: number, events: WorldEvent[]): void {
    // Landings push the suspension down; the harder the landing, the deeper.
    for (const event of events) {
      if (event.kind === "land") {
        const spring = this.springs.get(event.car);
        if (spring) spring.speed -= Math.min(2.6, event.impact * 0.09);
        // A cloud of dust where a car lands hard.
        const landed = world.cars.find((car) => car.id === event.car);
        if (landed && event.impact > 8) {
          for (let i = 0; i < 10; i += 1) {
            const a = (i / 10) * Math.PI * 2;
            this.puff(landed.x + Math.cos(a) * 1.2, 0.2, landed.z + Math.sin(a) * 1.2, Math.cos(a) * 4, 1.5, Math.sin(a) * 4, 1.2);
          }
        }
      }
      if (event.kind === "ram") {
        // A crash jolts both cars' suspension.
        for (const id of [event.a, event.b]) {
          const spring = this.springs.get(id);
          if (spring) spring.speed -= Math.min(2.2, 0.6 + event.strength * 0.05);
        }
      }
    }
    for (const car of world.cars) {
      const group = this.cars.get(car.id);
      const blob = this.blobs.get(car.id);
      if (!group || !blob) continue;
      group.visible = car.alive;
      if (!car.alive) {
        blob.visible = false;
        continue;
      }
      group.position.set(car.x, car.y, car.z);
      // three.js turns anticlockwise looking down; the engine measures heading from +x towards +z.
      group.rotation.set(0, -car.heading, 0);

      // Lean into turns, nose up on take-off, tumble when falling out.
      const previous = this.lastHeading.get(car.id) ?? car.heading;
      const turnRate = dt > 0 ? (car.heading - previous) / dt : 0;
      this.lastHeading.set(car.id, car.heading);
      const lean = THREE.MathUtils.lerp(this.lean.get(car.id) ?? 0, THREE.MathUtils.clamp(turnRate * 0.06, -0.14, 0.14), 1 - Math.exp(-dt * 10));
      this.lean.set(car.id, lean);
      // Tyre smoke and dust kicked up from the back wheels in hard turns.
      if (car.grounded && car.y < 0.1 && car.speed > 9 && Math.abs(turnRate) > 1.4 && Math.random() < dt * 40) {
        const back = -1.3;
        for (const side of [-0.75, 0.75]) {
          const cx = car.x + Math.cos(car.heading) * back - Math.sin(car.heading) * side;
          const cz = car.z + Math.sin(car.heading) * back + Math.cos(car.heading) * side;
          this.puff(cx, 0.25, cz, -Math.cos(car.heading) * 2, 1.2, -Math.sin(car.heading) * 2, 0.9);
        }
      }
      const body = group.getObjectByName("body");
      const spring = this.springs.get(car.id);
      if (body && spring) {
        // The nose follows the direction of travel: up a ramp, up on take-off, down on the way down.
        const targetPitch = car.grounded && car.y < 0.05 ? 0 : THREE.MathUtils.clamp(Math.atan2(car.vy, Math.max(5, car.speed)) * 0.9, -0.55, 0.5);
        spring.pitch += (targetPitch - spring.pitch) * (1 - Math.exp(-dt * 9));
        // A springy suspension that settles after each landing.
        const acceleration = -170 * spring.offset - 13 * spring.speed;
        spring.speed += acceleration * dt;
        spring.offset = THREE.MathUtils.clamp(spring.offset + spring.speed * dt, -0.42, 0.25);
        body.position.y = spring.offset;
        body.rotation.x = car.grounded ? lean : lean * 0.4;
        body.rotation.z = spring.pitch;
        // Power-ups show on the car: a bubble for the shield, a spinning ring for the magnet.
        const bubble = group.getObjectByName("shieldBubble") ?? addShieldBubble(group);
        bubble.visible = car.shield > 0 && (car.shield > 1 || Math.floor(this.clock * 8) % 2 === 0);
        if (bubble.visible) bubble.rotation.y += dt * 1.5;
        const ring = group.getObjectByName("magnetRing") ?? addMagnetRing(group);
        ring.visible = car.magnet > 0;
        if (ring.visible) ring.rotation.y -= dt * 4;
      }
      if (car.falling) {
        group.rotation.x = Math.sin(this.clock * 2.5 + car.id) * 0.6;
        group.rotation.z = -0.5;
      }

      const height = Math.max(0, car.y);
      blob.visible = !car.falling && car.y > -0.3;
      blob.position.set(car.x, 0.02, car.z);
      blob.rotation.y = -car.heading;
      const spread = 1 / (1 + height * 0.18);
      blob.scale.set(4.6 * spread, 1, 2.9 * spread);

      const spin = car.speed * dt * 2.3;
      const boosted = car.boost > 0;
      for (const child of group.children) {
        if (child.name === "wheel") child.rotation.z -= spin;
        else if (child.name === "hover") child.position.y = 0.28 + Math.sin(this.clock * 8 + car.id) * 0.05;
      }
      if (body) {
        for (const child of body.children) {
          if (child.name === "flame") {
            child.visible = car.grounded || car.glide > 0 || boosted;
            // Long flickering jets while boosted.
            const length = boosted ? 2.2 + Math.random() * 1.1 : 0.7 + Math.random() * 0.6;
            child.scale.set(length, boosted ? 1.6 : 1, boosted ? 1.6 : 1);
          } else if (child.name === "wings") {
            // Wings swing out while gliding and fold away as the glide ends.
            const was = (child.userData.open as number | undefined) ?? 0;
            const open = car.glide > 0 ? Math.min(1, was + dt * 6) : Math.max(0, was - dt * 4);
            child.userData.open = open;
            child.visible = open > 0.01;
            for (const pivot of child.children) {
              const side = pivot.userData.side as number;
              pivot.rotation.x = side * (1 - open) * 1.4;
              pivot.scale.setScalar(0.3 + open * 0.7);
            }
          }
        }
      }
    }
  }

  private updateCoins(world: World): void {
    const count = Math.min(COINS, world.coins.length);
    for (let i = 0; i < count; i += 1) {
      const coin = world.coins[i];
      const d = this.dummy;
      d.position.set(coin.x, 0.95 + Math.sin(this.clock * 3 + coin.spin) * 0.15, coin.z);
      d.rotation.set(0, coin.spin + this.clock * 2.6, 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      this.coins.setMatrixAt(i, d.matrix);
    }
    this.coins.count = count;
    this.coins.instanceMatrix.needsUpdate = true;
  }

  private updateEffects(world: World, dt: number, events: WorldEvent[]): void {
    for (const event of events) {
      if (event.kind === "tileDrop") {
        const paint = event.owner !== null ? this.carPaint.get(event.owner) : undefined;
        const colour = paint ? new THREE.Color("#ffffff").lerp(paint, this.look.trailTint + 0.2) : new THREE.Color(this.look.tiles[0]);
        this.burst(event.x, 0.1, event.z, 3, [colour], 3, 0.8);
      } else if (event.kind === "ram") {
        this.burst(event.x, 1.1, event.z, 14, [new THREE.Color("#ffffff"), new THREE.Color("#ffe14d"), new THREE.Color("#ff9a3d")], 9, 0.45);
      } else if (event.kind === "pickup") {
        const colour = event.what === "speed" ? "#ffd21f" : event.what === "shield" ? "#35d6ff" : "#ff4d5e";
        this.burst(event.x, 1.3, event.z, 14, [new THREE.Color(colour), new THREE.Color("#ffffff")], 7, 0.4);
      } else if (event.kind === "land") {
        const car = world.cars[event.car];
        if (car && event.impact > 8) this.burst(car.x, 0.2, car.z, 6, [new THREE.Color("#ffffff"), new THREE.Color("#dfe6ee")], 4, 0.35);
      } else if (event.kind === "coin") {
        this.burst(event.x, 1, event.z, 8, [new THREE.Color("#ffd84d"), new THREE.Color("#fff3b0")], 5, 0.35);
      }
    }
    // Move the pieces that are alive; hide the ones that have just finished.
    const d = this.dummy;
    let moved = false;
    for (let i = 0; i < DEBRIS; i += 1) {
      const p = this.pieces[i];
      if (p.life <= 0) {
        if (p.y !== -999) {
          p.y = -999;
          d.position.set(0, -999, 0);
          d.rotation.set(0, 0, 0);
          d.scale.setScalar(0.001);
          d.updateMatrix();
          this.debris.setMatrixAt(i, d.matrix);
          moved = true;
        }
        continue;
      }
      moved = true;
      p.life -= dt;
      p.vy -= 26 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      d.position.set(p.x, p.y, p.z);
      d.rotation.set(p.spin * p.life * 4, p.spin * p.life * 3, 0);
      d.scale.setScalar(Math.max(0.001, p.size * Math.min(1, p.life * 2.5)));
      d.updateMatrix();
      this.debris.setMatrixAt(i, d.matrix);
    }
    if (moved) {
      this.debris.instanceMatrix.needsUpdate = true;
      if (this.debris.instanceColor) this.debris.instanceColor.needsUpdate = true;
    }

    if (world.winner !== null) {
      const winner = world.cars[world.winner];
      this.crown.visible = true;
      this.crown.position.set(winner.x, winner.y + designHeight(winner.def.style) + 1.3 + Math.sin(this.clock * 3) * 0.2, winner.z);
      this.crown.rotation.y += dt * 1.5;
    }
  }

  private burst(x: number, y: number, z: number, count: number, colours: THREE.Color[], speed: number, size: number): void {
    for (let n = 0; n < count; n += 1) {
      const i = this.nextPiece;
      this.nextPiece = (this.nextPiece + 1) % DEBRIS;
      const angle = Math.random() * Math.PI * 2;
      const push = speed * (0.4 + Math.random() * 0.6);
      Object.assign(this.pieces[i], {
        life: 0.6 + Math.random() * 0.5,
        x: x + (Math.random() - 0.5) * 1.2,
        y,
        z: z + (Math.random() - 0.5) * 1.2,
        vx: Math.cos(angle) * push,
        vy: 3 + Math.random() * speed * 0.8,
        vz: Math.sin(angle) * push,
        spin: (Math.random() - 0.5) * 6,
        size: size * (0.6 + Math.random() * 0.6),
      });
      this.debris.setColorAt(i, colours[n % colours.length]);
    }
  }

  private makeDust(): THREE.Points {
    const count = 160;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(-999), 3));
    geometry.setAttribute("size", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
    geometry.setAttribute("alpha", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
    for (let i = 0; i < count; i += 1) this.dustData.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 1 });
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { colour: { value: new THREE.Color(this.look.stars ? "#b9b2ff" : "#e9e3d6") }, scale: { value: 300 } },
      vertexShader: /* glsl */ `
        attribute float size;
        attribute float alpha;
        varying float vAlpha;
        uniform float scale;
        void main() {
          vAlpha = alpha;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / -view.z;
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 colour;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float soft = smoothstep(1.0, 0.0, d);
          gl_FragColor = vec4(colour, soft * vAlpha);
        }
      `,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    return points;
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) {
    const d = this.dustData[this.dustNext];
    this.dustNext = (this.dustNext + 1) % this.dustData.length;
    Object.assign(d, { x, y, z, vx: vx + (Math.random() - 0.5), vy, vz: vz + (Math.random() - 0.5), life: 1, size: size * (0.8 + Math.random() * 0.4) });
  }

  private updateDust(dt: number) {
    const position = this.dust.geometry.getAttribute("position") as THREE.BufferAttribute;
    const size = this.dust.geometry.getAttribute("size") as THREE.BufferAttribute;
    const alpha = this.dust.geometry.getAttribute("alpha") as THREE.BufferAttribute;
    this.dustData.forEach((d, i) => {
      if (d.life <= 0) {
        alpha.setX(i, 0);
        return;
      }
      d.life -= dt * 1.1;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.vx *= 1 - dt * 2;
      d.vz *= 1 - dt * 2;
      position.setXYZ(i, d.x, d.y, d.z);
      size.setX(i, d.size * (2.6 - d.life * 1.4));
      alpha.setX(i, Math.max(0, d.life) * 0.5);
    });
    position.needsUpdate = true;
    size.needsUpdate = true;
    alpha.needsUpdate = true;
  }

  private updateCamera(follow: Car | null, dt: number, snap: boolean): void {
    const wantPosition = new THREE.Vector3();
    const wantTarget = new THREE.Vector3();
    if (follow && follow.alive && !follow.falling) {
      // Swing round behind the car smoothly rather than snapping to every turn.
      let diff = follow.heading - this.cameraYaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.cameraYaw += snap ? diff : diff * (1 - Math.exp(-dt * 4.5));
      const back = 12.2;
      const up = 7.1;
      const lift = Math.max(0, follow.y) * 0.6;
      wantPosition.set(follow.x - Math.cos(this.cameraYaw) * back, up + lift, follow.z - Math.sin(this.cameraYaw) * back);
      wantTarget.set(follow.x + Math.cos(this.cameraYaw) * 8, lift * 0.8, follow.z + Math.sin(this.cameraYaw) * 8);
    } else if (follow && follow.falling) {
      // Watch your car drop away.
      wantPosition.copy(this.cameraPosition);
      wantTarget.set(follow.x, follow.y, follow.z);
    } else {
      // Slowly circle the whole arena.
      const angle = this.clock * 0.1;
      const distance = arenaRadius() * 1.2;
      wantPosition.set(Math.cos(angle) * distance, arenaRadius() * 0.75, Math.sin(angle) * distance);
      wantTarget.set(0, -6, 0);
    }
    if (snap) {
      this.cameraPosition.copy(wantPosition);
      this.cameraTarget.copy(wantTarget);
    } else {
      this.cameraPosition.lerp(wantPosition, 1 - Math.exp(-dt * 8));
      this.cameraTarget.lerp(wantTarget, 1 - Math.exp(-dt * 10));
    }
    this.camera.position.copy(this.cameraPosition);
    this.camera.lookAt(this.cameraTarget);
    // Widen the view a little at speed and a lot on a boost, for a sense of rush.
    const chase = follow && follow.alive && !follow.falling ? follow : null;
    const rush = chase ? Math.max(0, chase.speed / Math.max(1, topSpeed(chase)) - 0.5) * 4 + (chase.boost > 0 ? 9 : 0) : 0;
    this.fov += (this.baseFov + rush - this.fov) * (1 - Math.exp(-dt * 4));
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }

    // The sun and its small shadow area follow what the camera looks at.
    const chasing = !!follow && follow.alive;
    const fx = chasing ? follow!.x : 0;
    const fz = chasing ? follow!.z : 0;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + 18, 40, fz + 12);
    const reach = chasing ? 24 : arenaRadius() + 6;
    const shadowCamera = this.sun.shadow.camera;
    if (shadowCamera.right !== reach) {
      Object.assign(shadowCamera, { left: -reach, right: reach, top: reach, bottom: -reach });
      shadowCamera.updateProjectionMatrix();
    }
  }

  /** Screen positions for the rivals' name tags, and arrows for the ones out of view. */
  labels(world: World, player: Car | null): Label[] {
    const result: Label[] = [];
    const v = new THREE.Vector3();
    const toCar = new THREE.Vector3();
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    for (const car of world.cars) {
      if (car.isPlayer || !car.alive || car.falling) continue;
      v.set(car.x, car.y + designHeight(car.def.style) + 0.9, car.z);
      toCar.copy(v).sub(this.camera.position);
      const inFront = toCar.dot(forward) > 0;
      v.project(this.camera);
      const x = (v.x + 1) / 2;
      const y = (1 - v.y) / 2;
      const onScreen = inFront && x > 0.03 && x < 0.97 && y > 0.06 && y < 0.94;
      // Behind the camera the projection flips, so point the other way.
      const angle = inFront ? Math.atan2(y - 0.5, x - 0.5) : Math.atan2(0.5 - y, 0.5 - x);
      const distance = player ? Math.hypot(car.x - player.x, car.z - player.z) : 0;
      result.push({ id: car.id, name: car.name, paint: car.paint, x, y, onScreen, angle, distance });
    }
    return result;
  }

  dispose(): void {
    this.clearWorld();
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose?.();
    });
    this.blobTexture.dispose();
    this.environment?.dispose();
    this.renderer.dispose();
  }
}


/**
 * One tile: a hexagon with a flat top, a sloped bevel round the top edge and
 * deep straight sides. Pointy-topped, like the arena grid.
 */
function hexTileGeometry(radius: number): THREE.BufferGeometry {
  const corners = (r: number) =>
    Array.from({ length: 6 }, (_, k) => {
      const a = ((90 - 60 * k) * Math.PI) / 180;
      return [Math.cos(a) * r, Math.sin(a) * r] as const;
    });
  const outer = corners(radius);
  const inner = corners(radius - BEVEL_IN);
  const top: number[] = [];
  const sides: number[] = [];
  // The corners run clockwise seen from above, so each triangle is listed back to front to face outwards.
  const push = (list: number[], ...points: Array<readonly [number, number, number]>) =>
    [points[0], points[2], points[1]].forEach((p) => list.push(p[0], p[1], p[2]));
  for (let k = 0; k < 6; k += 1) {
    const n = (k + 1) % 6;
    // Flat top (a fan from the middle).
    push(top, [0, 0, 0], [inner[n][0], 0, inner[n][1]], [inner[k][0], 0, inner[k][1]]);
    // The bevel.
    push(top, [inner[k][0], 0, inner[k][1]], [inner[n][0], 0, inner[n][1]], [outer[n][0], -BEVEL_DOWN, outer[n][1]]);
    push(top, [inner[k][0], 0, inner[k][1]], [outer[n][0], -BEVEL_DOWN, outer[n][1]], [outer[k][0], -BEVEL_DOWN, outer[k][1]]);
    // The side.
    push(sides, [outer[k][0], -BEVEL_DOWN, outer[k][1]], [outer[n][0], -BEVEL_DOWN, outer[n][1]], [outer[n][0], -TILE_DEPTH, outer[n][1]]);
    push(sides, [outer[k][0], -BEVEL_DOWN, outer[k][1]], [outer[n][0], -TILE_DEPTH, outer[n][1]], [outer[k][0], -TILE_DEPTH, outer[k][1]]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([...top, ...sides], 3));
  // Texture coordinates laid flat across the top, for the grain.
  const all = [...top, ...sides];
  const uv: number[] = [];
  for (let i = 0; i < all.length; i += 3) uv.push(all[i] * 0.35, all[i + 2] * 0.35 + all[i + 1] * 0.35);
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.addGroup(0, top.length / 3, 0);
  geometry.addGroup(top.length / 3, sides.length / 3, 1);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A bright sun high in the sky and soft puffy clouds round the horizon,
 * built from plain shapes (no pictures), which draw the same on every Mac.
 */
function makeSunAndClouds(): THREE.Group {
  const group = new THREE.Group();
  // The sun: a white disc inside two fainter halos.
  const sun = new THREE.Group();
  [
    [30, "#ffffff", 1],
    [48, "#fff6d8", 0.35],
    [75, "#fff6d8", 0.15],
  ].forEach(([size, colour, opacity]) => {
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(size as number, 48),
      new THREE.MeshBasicMaterial({ color: colour as string, transparent: true, opacity: opacity as number, fog: false, depthWrite: false }),
    );
    sun.add(disc);
  });
  sun.position.set(240, 300, 150);
  sun.lookAt(0, 0, 0);
  group.add(sun);
  // Clouds: clusters of soft white balls.
  const cloudMaterial = new THREE.MeshLambertMaterial({ color: "#ffffff", emissive: "#dcefff", emissiveIntensity: 0.55, fog: false });
  const ball = new THREE.IcosahedronGeometry(1, 2);
  for (let i = 0; i < 18; i += 1) {
    const angle = (i / 18) * Math.PI * 2 + Math.random() * 0.25;
    const distance = 400 + Math.random() * 110;
    const cloud = new THREE.Group();
    const puffs = 4 + Math.floor(Math.random() * 4);
    for (let p = 0; p < puffs; p += 1) {
      const puff = new THREE.Mesh(ball, cloudMaterial);
      const size = 14 + Math.random() * 16;
      puff.scale.set(size * 1.3, size * 0.8, size);
      puff.position.set((p - puffs / 2) * 16 + Math.random() * 6, Math.random() * 8, (Math.random() - 0.5) * 14);
      cloud.add(puff);
    }
    cloud.position.set(Math.cos(angle) * distance, 20 + Math.random() * 45, Math.sin(angle) * distance);
    cloud.lookAt(0, cloud.position.y, 0);
    group.add(cloud);
  }
  return group;
}

function pixelRatioFor(level: Quality): number {
  const screen = window.devicePixelRatio || 1;
  return [Math.min(screen, 0.75), Math.min(screen, 1), Math.min(screen, 1.5), Math.min(screen, 2)][level];
}

function addShieldBubble(group: THREE.Group): THREE.Object3D {
  const bubble = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.5, 2),
    new THREE.MeshStandardMaterial({
      color: "#5fe3ff",
      emissive: "#2fb8ff",
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.28,
      roughness: 0.1,
      depthWrite: false,
      flatShading: true,
    }),
  );
  bubble.position.y = 1;
  bubble.scale.set(1.2, 0.85, 0.95);
  bubble.name = "shieldBubble";
  bubble.visible = false;
  group.add(bubble);
  return bubble;
}

function addMagnetRing(group: THREE.Group): THREE.Object3D {
  const holder = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.08, 8, 48), new THREE.MeshBasicMaterial({ color: "#ff4d5e", transparent: true, opacity: 0.8 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.15;
  holder.add(ring);
  // Little dots round the ring so its spin shows.
  for (let i = 0; i < 6; i += 1) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    const a = (i / 6) * Math.PI * 2;
    dot.position.set(Math.cos(a) * 2.3, 0.15, Math.sin(a) * 2.3);
    holder.add(dot);
  }
  holder.name = "magnetRing";
  holder.visible = false;
  group.add(holder);
  return holder;
}

/** The chevron pattern painted on the ramps. */
let chevronTexture: THREE.Texture | null = null;
function chevrons(): THREE.Texture {
  if (chevronTexture) return chevronTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#8d96a1";
  ctx.fillRect(0, 0, 256, 512);
  // A lighter panel with a dark border, and white chevrons pointing up the slope.
  ctx.fillStyle = "#a9b2bc";
  ctx.fillRect(14, 14, 228, 484);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 30;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 0; i < 3; i += 1) {
    const y = 360 - i * 130;
    ctx.beginPath();
    ctx.moveTo(48, y + 60);
    ctx.lineTo(128, y - 10);
    ctx.lineTo(208, y + 60);
    ctx.stroke();
  }
  chevronTexture = new THREE.CanvasTexture(canvas);
  chevronTexture.colorSpace = THREE.SRGBColorSpace;
  chevronTexture.anisotropy = 4;
  return chevronTexture;
}

/** A jump ramp: a grey wedge with white chevrons pointing up the slope. Local +x points uphill. */
function makeRamp(look: Look): THREE.Group {
  const L = RAMP_LENGTH;
  const W = RAMP_WIDTH / 2;
  const H = RAMP_HEIGHT;
  const group = new THREE.Group();
  // The solid wedge: two side triangles and the tall back.
  const points = [
    [-L / 2, 0, -W], [L / 2, 0, -W], [L / 2, H, -W],
    [-L / 2, 0, W], [L / 2, H, W], [L / 2, 0, W],
    [L / 2, 0, -W], [L / 2, 0, W], [L / 2, H, W],
    [L / 2, 0, -W], [L / 2, H, W], [L / 2, H, -W],
  ].flat();
  const wedge = new THREE.BufferGeometry();
  wedge.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  wedge.computeVertexNormals();
  const sides = new THREE.Mesh(wedge, new THREE.MeshStandardMaterial({ color: look.stars ? "#5a5f88" : "#7f8893", roughness: 0.7, side: THREE.DoubleSide }));
  sides.castShadow = true;
  sides.receiveShadow = true;
  group.add(sides);
  // The slope, with the chevrons.
  const slope = new THREE.Mesh(new THREE.PlaneGeometry(RAMP_WIDTH, Math.hypot(L, H)), new THREE.MeshStandardMaterial({ map: chevrons(), roughness: 0.55 }));
  slope.rotation.order = "YXZ";
  slope.rotation.y = -Math.PI / 2;
  slope.rotation.x = -Math.PI / 2 + Math.atan2(H, L);
  slope.position.set(0, H / 2 + 0.01, 0);
  slope.receiveShadow = true;
  group.add(slope);
  // A yellow lip along the top edge.
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.2, RAMP_WIDTH + 0.1), new THREE.MeshStandardMaterial({ color: "#ffcc1a", roughness: 0.4 }));
  lip.position.set(L / 2 - 0.1, H, 0);
  group.add(lip);
  return group;
}

function glowMaterial(colour: string, opacity = 0.35): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

/** A floating power-up: an icon inside a glowing ring, with a soft pool of light underneath. */
function pickupFrame(colour: string, icon: THREE.Object3D): THREE.Group {
  const group = new THREE.Group();
  icon.name = "icon";
  group.add(icon);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.09, 10, 40), new THREE.MeshBasicMaterial({ color: colour }));
  halo.name = "halo";
  group.add(halo);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.2, 32), glowMaterial(colour, 0.22));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = -1.25;
  group.add(disc);
  return group;
}

function makeSpeedPickup(): THREE.Group {
  const bolt = new THREE.Shape();
  bolt.moveTo(0.15, 0.75);
  bolt.lineTo(-0.35, -0.05);
  bolt.lineTo(-0.02, -0.05);
  bolt.lineTo(-0.2, -0.75);
  bolt.lineTo(0.38, 0.12);
  bolt.lineTo(0.05, 0.12);
  bolt.closePath();
  const geometry = new THREE.ExtrudeGeometry(bolt, { depth: 0.18, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  geometry.center();
  const icon = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#ffd21f", emissive: "#ffb000", emissiveIntensity: 0.7, roughness: 0.3 }));
  return pickupFrame("#ffd21f", icon);
}

function makeShieldPickup(): THREE.Group {
  const icon = new THREE.Group();
  const orb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.62, 2),
    new THREE.MeshStandardMaterial({ color: "#35d6ff", emissive: "#1aa8ff", emissiveIntensity: 0.6, roughness: 0.15, transparent: true, opacity: 0.85, flatShading: true }),
  );
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#bff4ff", emissiveIntensity: 0.8 }));
  icon.add(orb, core);
  return pickupFrame("#35d6ff", icon);
}

function makeMagnetPickup(): THREE.Group {
  const icon = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: "#ff3b4e", emissive: "#c0102a", emissiveIntensity: 0.45, roughness: 0.35 });
  const silver = new THREE.MeshStandardMaterial({ color: "#f1f4f8", roughness: 0.2, metalness: 0.6 });
  // A horseshoe magnet: a half ring with two straight legs and silver tips.
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.16, 12, 24, Math.PI), red);
  arc.rotation.z = Math.PI;
  arc.position.y = -0.1;
  icon.add(arc);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 14), red);
    leg.position.set(side * 0.42, 0.15, 0);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.2, 14), silver);
    tip.position.set(side * 0.42, 0.5, 0);
    icon.add(leg, tip);
  }
  return pickupFrame("#ff4d5e", icon);
}


/**
 * A blurred studio-room reflection map for glossy surfaces, or null where
 * the graphics chip can't draw into the half-precision pictures it needs.
 */
function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  const extensions = renderer.extensions;
  if (!extensions.has("EXT_color_buffer_float") && !extensions.has("EXT_color_buffer_half_float")) return null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const texture = pmrem.fromScene(room, 0.04).texture;
  room.traverse((object) => (object as THREE.Mesh).geometry?.dispose?.());
  pmrem.dispose();
  return texture;
}

/** A soft round patch, opaque in the middle and fading to nothing (used as the shadow's transparency). */
function makeBlobTexture(): THREE.Texture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgb(230,230,230)");
  gradient.addColorStop(0.55, "rgb(120,120,120)");
  gradient.addColorStop(1, "rgb(0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

function makeCrown(): THREE.Group {
  const gold = new THREE.MeshStandardMaterial({ color: "#ffcc33", metalness: 0.9, roughness: 0.25, emissive: "#7a5200", emissiveIntensity: 0.4 });
  const gem = new THREE.MeshStandardMaterial({ color: "#ff2d55", emissive: "#ff2d55", emissiveIntensity: 0.6 });
  const crown = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.55, 20, 1, true), gold);
  band.material.side = THREE.DoubleSide;
  crown.add(band);
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.75, 6), gold);
    spike.position.set(Math.cos(angle) * 0.95, 0.6, Math.sin(angle) * 0.95);
    const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), gem);
    jewel.position.set(Math.cos(angle) * 1.02, 0.02, Math.sin(angle) * 1.02);
    crown.add(spike, jewel);
  }
  return crown;
}

/**
 * A small turntable scene for the garage: one car slowly turning on a
 * hexagon plinth under soft studio light.
 */
export class GarageScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  private car: THREE.Group | null = null;
  private turn = 0.6;
  private environment: THREE.Texture | null;

  constructor(canvas: HTMLCanvasElement, lookId: LookId = "sunny") {
    const look = LOOKS[lookId];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.environment = studioEnvironment(this.renderer);
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.6;
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#8fa4b4", 1.2));
    const key = new THREE.DirectionalLight("#ffffff", 2.4);
    key.position.set(6, 10, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    this.scene.add(key);
    const rim = new THREE.DirectionalLight("#cfe8ff", 1.2);
    rim.position.set(-8, 4, -6);
    this.scene.add(rim);
    const plinthTop = new THREE.MeshStandardMaterial({ color: lookId === "night" ? look.tiles[0] : "#f7f9fb", roughness: 0.7 });
    const plinthSide = new THREE.MeshStandardMaterial({ color: look.walls, roughness: 0.85, flatShading: true });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.9, 6), [plinthSide, plinthTop, plinthSide]);
    plinth.position.y = -0.45;
    plinth.receiveShadow = true;
    this.scene.add(plinth);
    this.camera.position.set(9.6, 4.6, 9.6);
    this.camera.lookAt(0, 0.8, 0);
  }

  show(style: Parameters<typeof buildCar>[0], paint: string, trim: string): void {
    if (this.car) {
      this.scene.remove(this.car);
      disposeObject(this.car);
    }
    this.car = buildCar(style, paint, trim);
    this.car.traverse((child) => {
      if (child.name === "flame") child.visible = false;
    });
    this.car.rotation.y = this.turn;
    this.scene.add(this.car);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  render(dt: number): void {
    this.turn += dt * 0.5;
    if (this.car) this.car.rotation.y = this.turn;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.car) disposeObject(this.car);
    this.environment?.dispose();
    this.renderer.dispose();
  }
}

/** A fine, slightly uneven grain for the tile tops (white, so each tile keeps its own colour). */
let grainTexture: THREE.CanvasTexture | null = null;
function tileGrain(): THREE.CanvasTexture {
  if (grainTexture) return grainTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(128, 128);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 225 + Math.random() * 30;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  grainTexture = new THREE.CanvasTexture(canvas);
  grainTexture.wrapS = grainTexture.wrapT = THREE.RepeatWrapping;
  grainTexture.colorSpace = THREE.SRGBColorSpace;
  return grainTexture;
}
