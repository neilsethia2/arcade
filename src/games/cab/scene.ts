import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BLOCK, CITY, GRID, ROAD, TIER_COLOURS, WALK, blockRect, forwardSpeed, innerRect, speedOf, type CabEvent, type CabState, type Passenger, type Traffic } from "./engine";
import { buildPerson, buildVehicle, type Person, type Vehicle } from "./models";

/**
 * Draws Rush Hour Cab's city in 3D. Everything that never moves (streets,
 * pavements, buildings, trees, lamps) is merged into a handful of meshes
 * when the city is built, so the whole city costs only a few draw calls.
 * The taxi, traffic and passengers are separate models that follow the
 * rules in engine.ts each frame.
 */

export type LookId = "day" | "dusk";

interface Look {
  skyTop: string;
  skyBottom: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sun: string;
  sunIntensity: number;
  sunFrom: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  windows: number;
  lamps: number;
  exposure: number;
}

const LOOKS: Record<LookId, Look> = {
  day: { skyTop: "#4f8fe0", skyBottom: "#cfe4f4", fog: "#c8dcec", fogNear: 90, fogFar: 330, sun: "#fff4e0", sunIntensity: 2.6, sunFrom: [60, 90, 35], hemiSky: "#cfe6ff", hemiGround: "#8a8070", hemi: 0.9, windows: 0, lamps: 0.2, exposure: 1 },
  dusk: { skyTop: "#241a4a", skyBottom: "#ff8a4a", fog: "#8a5a6a", fogNear: 70, fogFar: 300, sun: "#ffb070", sunIntensity: 1.6, sunFrom: [-80, 30, 40], hemiSky: "#a080c0", hemiGround: "#3a2a30", hemi: 0.75, windows: 1.1, lamps: 2.2, exposure: 1.05 },
};

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, spread: number, count: number) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i += 1) {
    const v = Math.random() * spread - spread / 2;
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

/** A 4x4 sheet of windows. Walls are light grey (the building's colour tints them); glass is dark. */
function windowTextures() {
  const lit: boolean[] = Array.from({ length: 16 }, () => Math.random() < 0.45);
  const map = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#e6e4e0";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) {
        const x = i * 64;
        const y = j * 64;
        ctx.fillStyle = "#c8c6c2";
        ctx.fillRect(x, y + 56, 64, 8);
        const glass = ctx.createLinearGradient(x, y + 10, x + 30, y + 52);
        glass.addColorStop(0, "#5a7890");
        glass.addColorStop(1, "#24384a");
        ctx.fillStyle = glass;
        ctx.fillRect(x + 10, y + 10, 44, 40);
        ctx.fillStyle = "#9a9894";
        ctx.fillRect(x + 31, y + 10, 2, 40);
      }
    }
  });
  const glow = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 256, 256);
    lit.forEach((on, k) => {
      if (!on) return;
      const x = (k % 4) * 64;
      const y = Math.floor(k / 4) * 64;
      ctx.fillStyle = Math.random() < 0.3 ? "#bfe0ff" : "#ffd890";
      ctx.fillRect(x + 10, y + 10, 44, 40);
    });
  });
  return { map, glow };
}

/** Collects boxes into one geometry with colours and world-scaled texture coordinates. */
class BoxBatch {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colours: number[] = [];
  indices: number[] = [];

  /** Adds the four sides and the top of a box. uMode "facade" maps windows (3.2 wide, 3.4 tall per pane); "plain" uses one flat spot; "ground" maps the top by world position. */
  add(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, colour: THREE.Color, mode: "facade" | "plain" | "ground", scale = 1) {
    const face = (corners: number[][], normal: number[], uv: number[][], tint = 1) => {
      const start = this.positions.length / 3;
      corners.forEach((c, k) => {
        this.positions.push(...c);
        this.normals.push(...normal);
        this.uvs.push(...uv[k]);
        this.colours.push(colour.r * tint, colour.g * tint, colour.b * tint);
      });
      this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    };
    const flat = [
      [0.004, 0.004],
      [0.004, 0.004],
      [0.004, 0.004],
      [0.004, 0.004],
    ];
    const wall = (length: number) => {
      if (mode === "plain") return flat;
      if (mode === "ground") return [[0, y0 / scale], [length / scale, y0 / scale], [length / scale, y1 / scale], [0, y1 / scale]];
      const u = length / (3.2 * 4);
      const v0 = (y0 - 0.5) / (3.4 * 4);
      const v1 = (y1 - 0.5) / (3.4 * 4);
      return [[0, v0], [u, v0], [u, v1], [0, v1]];
    };
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], wall(x1 - x0));
    face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], wall(x1 - x0));
    face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], wall(z1 - z0));
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], wall(z1 - z0));
    const top =
      mode === "ground"
        ? [[x0 / scale, z1 / scale], [x1 / scale, z1 / scale], [x1 / scale, z0 / scale], [x0 / scale, z0 / scale]]
        : flat;
    face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], top, mode === "facade" ? 0.72 : 1);
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colours, 3));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

interface Smoke {
  sprite: THREE.Sprite;
  life: number;
  vx: number;
  vz: number;
}

export class CabScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 700);
  private look: Look;
  private sun: THREE.DirectionalLight;
  private taxi: Vehicle;
  private cars = new Map<number, Vehicle>();
  private people: Array<{ person: Person; ring: THREE.Mesh; id: number }> = [];
  private arrow: THREE.Group;
  private beam: THREE.Group;
  private smoke: Smoke[] = [];
  private smokeIndex = 0;
  private cameraPos = new THREE.Vector3();
  private cameraLook = new THREE.Vector3();
  private shake = 0;
  private camHeading = 0;
  private camHeight = 4;
  private frameTimes: number[] = [];
  private quality = 2;
  private clock = 0;
  private wheelSpin = 0;
  private lastSpeed = 0;
  private pitch = 0;
  private roll = 0;
  private disposables: Array<{ dispose: () => void }> = [];
  private environment: THREE.Texture | null = null;

  constructor(canvas: HTMLCanvasElement, lookId: LookId, state: CabState) {
    this.look = LOOKS[lookId];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.look.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      this.scene.environment = this.environment;
      this.scene.environmentIntensity = lookId === "day" ? 0.5 : 0.3;
    } catch {
      this.environment = null;
    }
    this.scene.fog = new THREE.Fog(this.look.fog, this.look.fogNear, this.look.fogFar);
    this.scene.add(this.makeSky());
    this.scene.add(new THREE.HemisphereLight(this.look.hemiSky, this.look.hemiGround, this.look.hemi));
    this.sun = new THREE.DirectionalLight(this.look.sun, this.look.sunIntensity);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 260 });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);

    this.buildCity(state);

    this.taxi = buildVehicle("taxi", "#f5c400");
    this.taxi.root.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = true;
    });
    this.scene.add(this.taxi.root);

    // The guide arrow: floats over the taxi and points the way.
    const shape = new THREE.Shape();
    shape.moveTo(0, 1.3);
    shape.lineTo(0.95, 0.1);
    shape.lineTo(0.38, 0.1);
    shape.lineTo(0.38, -1.0);
    shape.lineTo(-0.38, -1.0);
    shape.lineTo(-0.38, 0.1);
    shape.lineTo(-0.95, 0.1);
    shape.closePath();
    const arrowGeometry = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2 });
    arrowGeometry.rotateX(Math.PI / 2);
    const arrowMesh = new THREE.Mesh(arrowGeometry, new THREE.MeshStandardMaterial({ color: "#3dff6a", emissive: "#1fd850", emissiveIntensity: 0.9, roughness: 0.3 }));
    // Tilted so its face is towards the chase camera, and a little bigger than the taxi's width.
    arrowMesh.rotation.x = -0.45;
    arrowMesh.scale.setScalar(1.25);
    this.arrow = new THREE.Group();
    this.arrow.add(arrowMesh);
    this.arrow.visible = false;
    this.scene.add(this.arrow);

    // The destination: a tall column of light over the drop-off spot.
    this.beam = new THREE.Group();
    const beamTexture = canvasTexture(8, 128, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(1, "rgba(255,255,255,1)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 8, 128);
    });
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(7, 7, 80, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: "#3dff6a", map: beamTexture, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    column.position.y = 40;
    const pad = new THREE.Mesh(new THREE.RingGeometry(6.2, 7.6, 48), new THREE.MeshBasicMaterial({ color: "#3dff6a", transparent: true, opacity: 0.8, depthWrite: false }));
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.3;
    this.beam.add(column, pad);
    this.beam.visible = false;
    this.scene.add(this.beam);

    const puff = canvasTexture(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      g.addColorStop(0, "rgba(230,230,230,0.9)");
      g.addColorStop(1, "rgba(230,230,230,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    });
    for (let i = 0; i < 40; i += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0 }));
      sprite.visible = false;
      this.scene.add(sprite);
      this.smoke.push({ sprite, life: 0, vx: 0, vz: 0 });
    }
    this.cameraPos.set(state.taxi.x - Math.sin(state.taxi.heading) * 10, 5, state.taxi.z - Math.cos(state.taxi.heading) * 10);
    this.cameraLook.set(state.taxi.x, 1, state.taxi.z);
    this.camHeading = state.taxi.heading;
  }

  private makeSky() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color(this.look.skyTop) }, bottom: { value: new THREE.Color(this.look.skyBottom) } },
      vertexShader: "varying vec3 vPos; void main(){ vPos = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vPos; void main(){ float h = clamp(vPos.y * 1.6 + 0.05, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.7)), 1.0); }",
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 12), material);
    sky.position.set(CITY / 2, 0, CITY / 2);
    sky.renderOrder = -1;
    return sky;
  }

  private buildCity(state: CabState) {
    const look = this.look;
    const add = <T extends THREE.Object3D>(object: T) => {
      this.scene.add(object);
      return object;
    };

    // Harbour water all round, then the asphalt the city sits on.
    const water = add(new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: look.windows ? "#2a3a5a" : "#2a6a9a", roughness: 0.15, metalness: 0.5 })));
    water.rotation.x = -Math.PI / 2;
    water.position.set(CITY / 2, -1.2, CITY / 2);
    const asphaltMap = canvasTexture(256, 256, (ctx) => noise(ctx, 256, 256, "#4a4c50", 0.16, 9000));
    asphaltMap.repeat.set(70, 70);
    const size = CITY + ROAD + 2;
    const ground = add(new THREE.Mesh(new THREE.BoxGeometry(size, 2, size), new THREE.MeshStandardMaterial({ map: asphaltMap, roughness: 0.92 })));
    ground.position.set(CITY / 2, -1, CITY / 2);
    ground.receiveShadow = true;
    // A harbour wall round the edge.
    const wall = new THREE.MeshStandardMaterial({ color: "#a8a49c", roughness: 0.8 });
    for (const [x, z, w, d] of [
      [CITY / 2, -ROAD / 2 - 1, size + 2, 1],
      [CITY / 2, CITY + ROAD / 2 + 1, size + 2, 1],
      [-ROAD / 2 - 1, CITY / 2, 1, size + 2],
      [CITY + ROAD / 2 + 1, CITY / 2, 1, size + 2],
    ]) {
      const piece = add(new THREE.Mesh(new THREE.BoxGeometry(w, 1.6, d), wall));
      piece.position.set(x, 0.3, z);
      piece.receiveShadow = true;
    }

    // Pavements, parks and plazas.
    const pavements = new BoxBatch();
    const grass = new BoxBatch();
    const stone = new THREE.Color("#b8b2a8");
    const green = new THREE.Color("#6aa84a");
    for (const block of state.blocks) {
      const r = blockRect(block.i, block.j);
      pavements.add(r.x0, r.z0, r.x1, r.z1, 0, 0.18, stone, "ground", 2);
      if (block.kind === "park") {
        const inner = innerRect(block.i, block.j);
        grass.add(inner.x0, inner.z0, inner.x1, inner.z1, 0.18, 0.26, green, "ground", 4);
      }
    }
    const paveMap = canvasTexture(128, 128, (ctx) => {
      noise(ctx, 128, 128, "#d0ccc4", 0.1, 1500);
      ctx.strokeStyle = "rgba(0,0,0,0.18)";
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 126, 126);
      ctx.beginPath();
      ctx.moveTo(64, 0);
      ctx.lineTo(64, 128);
      ctx.moveTo(0, 64);
      ctx.lineTo(128, 64);
      ctx.stroke();
    });
    const paveMesh = add(new THREE.Mesh(pavements.build(), new THREE.MeshStandardMaterial({ map: paveMap, vertexColors: true, roughness: 0.85 })));
    paveMesh.receiveShadow = true;
    const grassMap = canvasTexture(128, 128, (ctx) => noise(ctx, 128, 128, "#8ac060", 0.25, 5000));
    const grassMesh = add(new THREE.Mesh(grass.build(), new THREE.MeshStandardMaterial({ map: grassMap, vertexColors: true, roughness: 1 })));
    grassMesh.receiveShadow = true;

    // Road markings: dashed centre lines and zebra crossings.
    const marks: THREE.BufferGeometry[] = [];
    const quad = (x: number, z: number, w: number, d: number) => {
      const plane = new THREE.PlaneGeometry(w, d);
      plane.rotateX(-Math.PI / 2);
      plane.translate(x, 0.02, z);
      marks.push(plane);
    };
    for (let a = 0; a <= GRID; a += 1) {
      for (let b = 0; b < GRID; b += 1) {
        for (let t = ROAD / 2 + 3; t < BLOCK - ROAD / 2 - 3; t += 6) {
          quad(a * BLOCK, b * BLOCK + t + 1.5, 0.22, 3);
          quad(b * BLOCK + t + 1.5, a * BLOCK, 3, 0.22);
        }
      }
    }
    for (let i = 0; i <= GRID; i += 1) {
      for (let j = 0; j <= GRID; j += 1) {
        const cx = i * BLOCK;
        const cz = j * BLOCK;
        for (let k = -3; k <= 3; k += 1) {
          if (j > 0) quad(cx + k * 1.9, cz - ROAD / 2 - 1.6, 0.9, 3);
          if (j < GRID) quad(cx + k * 1.9, cz + ROAD / 2 + 1.6, 0.9, 3);
          if (i > 0) quad(cx - ROAD / 2 - 1.6, cz + k * 1.9, 3, 0.9);
          if (i < GRID) quad(cx + ROAD / 2 + 1.6, cz + k * 1.9, 3, 0.9);
        }
      }
    }
    const markMesh = add(new THREE.Mesh(mergeGeometries(marks), new THREE.MeshStandardMaterial({ color: "#eeeeea", roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 })));
    markMesh.receiveShadow = true;
    marks.forEach((m) => m.dispose());

    // Buildings: one batch for every facade, one for cornices and roof kit.
    const { map: windowMap, glow } = windowTextures();
    const facades = new BoxBatch();
    const kit = new BoxBatch();
    const roofParts: THREE.BufferGeometry[] = [];
    for (const block of state.blocks) {
      for (const building of block.buildings) {
        const colour = new THREE.Color(building.colour);
        facades.add(building.x0, building.z0, building.x1, building.z1, 0.18, building.height, colour, "facade");
        const trim = colour.clone().multiplyScalar(0.7);
        kit.add(building.x0 - 0.25, building.z0 - 0.25, building.x1 + 0.25, building.z1 + 0.25, building.height, building.height + 0.55, trim, "plain");
        // A darker shop-front band at street level.
        kit.add(building.x0 - 0.05, building.z0 - 0.05, building.x1 + 0.05, building.z1 + 0.05, 3.6, 4.1, trim, "plain");
        const cx = (building.x0 + building.x1) / 2;
        const cz = (building.z0 + building.z1) / 2;
        const top = building.height + 0.55;
        const w = building.x1 - building.x0;
        const d = building.z1 - building.z0;
        if (building.roof === "tank") {
          const tank = new THREE.CylinderGeometry(1.3, 1.3, 2.4, 12);
          tank.translate(cx + w * 0.2, top + 2.2, cz - d * 0.2);
          roofParts.push(tank);
          kit.add(cx + w * 0.2 - 1.2, cz - d * 0.2 - 1.2, cx + w * 0.2 + 1.2, cz - d * 0.2 + 1.2, top, top + 1, new THREE.Color("#5a5650"), "plain");
        } else if (building.roof === "spire") {
          kit.add(cx - w * 0.2, cz - d * 0.2, cx + w * 0.2, cz + d * 0.2, top, top + 6, colour.clone().multiplyScalar(0.85), "plain");
          const spire = new THREE.ConeGeometry(Math.min(w, d) * 0.12, 12, 8);
          spire.translate(cx, top + 12, cz);
          roofParts.push(spire);
        } else if (building.roof === "garden") {
          kit.add(building.x0 + 0.6, building.z0 + 0.6, building.x1 - 0.6, building.z1 - 0.6, top - 0.1, top + 0.35, new THREE.Color("#5a9a40"), "plain");
        } else if (building.roof === "dome") {
          const dome = new THREE.SphereGeometry(Math.min(w, d) * 0.3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
          dome.translate(cx, top, cz);
          roofParts.push(dome);
        } else {
          // Air-conditioning boxes.
          kit.add(cx - 2, cz - 1.5, cx + 0.5, cz + 1, top, top + 1.3, new THREE.Color("#8a8a88"), "plain");
          kit.add(cx + 1.2, cz + 0.5, cx + 3, cz + 2.3, top, top + 1, new THREE.Color("#9a9a96"), "plain");
        }
      }
    }
    const buildingMaterial = new THREE.MeshStandardMaterial({
      map: windowMap,
      vertexColors: true,
      roughness: 0.65,
      metalness: 0.05,
      emissive: new THREE.Color("#ffffff"),
      emissiveMap: glow,
      emissiveIntensity: look.windows,
    });
    const facadeMesh = add(new THREE.Mesh(facades.build(), buildingMaterial));
    facadeMesh.castShadow = true;
    facadeMesh.receiveShadow = true;
    const kitMesh = add(new THREE.Mesh(kit.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, map: windowMap })));
    kitMesh.castShadow = true;
    kitMesh.receiveShadow = true;
    if (roofParts.length) {
      const partsMesh = add(new THREE.Mesh(mergeGeometries(roofParts.map((g) => g.toNonIndexed())), new THREE.MeshStandardMaterial({ color: "#8a9098", metalness: 0.6, roughness: 0.35 })));
      partsMesh.castShadow = true;
    }

    // Landmark signs, lit when it's dusk.
    state.landmarks.forEach((landmark) => {
      const texture = canvasTexture(512, 128, (ctx) => {
        ctx.fillStyle = landmark.colour;
        ctx.fillRect(0, 0, 512, 128);
        ctx.fillStyle = "rgba(255,255,255,0.18)";
        ctx.fillRect(0, 0, 512, 10);
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 62px Fredoka, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(landmark.name.toUpperCase(), 256, 68, 480);
      });
      texture.wrapS = THREE.ClampToEdgeWrapping;
      const material = new THREE.MeshStandardMaterial({ map: texture, emissive: "#ffffff", emissiveMap: texture, emissiveIntensity: 0.35 + look.windows * 0.5, roughness: 0.5 });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(14, 3.5, 0.4), material);
      const fx = Math.sin(landmark.facing);
      const fz = Math.cos(landmark.facing);
      // On the building front, set back from the pavement.
      sign.position.set(landmark.spot.x - fx * (WALK / 2 - 0.3), 7, landmark.spot.z - fz * (WALK / 2 - 0.3));
      sign.rotation.y = landmark.facing;
      sign.castShadow = true;
      add(sign);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(10, 0.3, 3), new THREE.MeshStandardMaterial({ color: landmark.colour, roughness: 0.6 }));
      awning.position.set(landmark.spot.x - fx * 1.2, 4.2, landmark.spot.z - fz * 1.2);
      awning.rotation.y = landmark.facing;
      add(awning);
    });

    // Trees in the parks.
    const trees = state.blocks.flatMap((block) => block.trees);
    if (trees.length) {
      const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.4, 3.2, 8), new THREE.MeshStandardMaterial({ color: "#6a4a30", roughness: 0.9 }), trees.length);
      const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.3, 1), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), trees.length);
      const m = new THREE.Matrix4();
      const colour = new THREE.Color();
      trees.forEach((tree, k) => {
        m.compose(new THREE.Vector3(tree.x, 1.8 * tree.size, tree.z), new THREE.Quaternion(), new THREE.Vector3(tree.size, tree.size, tree.size));
        trunks.setMatrixAt(k, m);
        m.compose(new THREE.Vector3(tree.x, 4.6 * tree.size, tree.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, k, 0)), new THREE.Vector3(tree.size, tree.size * 1.15, tree.size));
        leaves.setMatrixAt(k, m);
        leaves.setColorAt(k, colour.setHSL(0.26 + Math.random() * 0.08, 0.5, 0.3 + Math.random() * 0.12));
      });
      trunks.castShadow = true;
      leaves.castShadow = true;
      add(trunks);
      add(leaves);
    }

    // Fountains in the plazas.
    for (const block of state.blocks) {
      if (!block.fountain) continue;
      const inner = innerRect(block.i, block.j);
      const plaza = add(new THREE.Mesh(new THREE.BoxGeometry(inner.x1 - inner.x0, 0.1, inner.z1 - inner.z0), new THREE.MeshStandardMaterial({ color: "#d8c8a8", roughness: 0.8 })));
      plaza.position.set((inner.x0 + inner.x1) / 2, 0.22, (inner.z0 + inner.z1) / 2);
      plaza.receiveShadow = true;
      const f = block.fountain;
      const basin = add(new THREE.Mesh(new THREE.CylinderGeometry(f.r, f.r + 0.3, 0.9, 32), new THREE.MeshStandardMaterial({ color: "#e0dcd4", roughness: 0.6 })));
      basin.position.set(f.x, 0.6, f.z);
      basin.castShadow = true;
      const pool = add(new THREE.Mesh(new THREE.CircleGeometry(f.r - 0.35, 32), new THREE.MeshStandardMaterial({ color: "#4ab0e0", roughness: 0.05, metalness: 0.3 })));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(f.x, 0.98, f.z);
      const column = add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 3, 12), new THREE.MeshStandardMaterial({ color: "#e0dcd4", roughness: 0.6 })));
      column.position.set(f.x, 2, f.z);
    }

    // Street lamps.
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.13, 6.4, 6), new THREE.MeshStandardMaterial({ color: "#3a3e44", metalness: 0.6, roughness: 0.4 }), state.lamps.length);
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.22, 1.5), new THREE.MeshStandardMaterial({ color: "#fff2c8", emissive: "#ffd890", emissiveIntensity: look.lamps }), state.lamps.length);
    const m = new THREE.Matrix4();
    state.lamps.forEach((lamp, k) => {
      m.makeTranslation(lamp.x, 3.2, lamp.z);
      poles.setMatrixAt(k, m);
      const dx = lamp.x - Math.round(lamp.x / BLOCK) * BLOCK;
      const dz = lamp.z - Math.round(lamp.z / BLOCK) * BLOCK;
      const yaw = Math.abs(dx) < Math.abs(dz) ? (dx > 0 ? -Math.PI / 2 : Math.PI / 2) : dz > 0 ? Math.PI : 0;
      m.compose(new THREE.Vector3(lamp.x + Math.sin(yaw) * 0.7, 6.35, lamp.z + Math.cos(yaw) * 0.7), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
      heads.setMatrixAt(k, m);
    });
    poles.castShadow = true;
    add(poles);
    add(heads);

    // Ramps: striped kickers.
    const stripes = canvasTexture(64, 64, (ctx) => {
      for (let i = 0; i < 8; i += 1) {
        ctx.fillStyle = i % 2 ? "#1a1a1a" : "#ffcc1a";
        ctx.beginPath();
        ctx.moveTo(i * 16 - 32, 0);
        ctx.lineTo(i * 16 - 16, 0);
        ctx.lineTo(i * 16 + 16, 64);
        ctx.lineTo(i * 16, 64);
        ctx.fill();
      }
    });
    const rampMaterial = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6 });
    for (const ramp of state.ramps) {
      const profile = new THREE.Shape();
      profile.moveTo(0, 0);
      profile.lineTo(ramp.length, 0);
      profile.lineTo(ramp.length, ramp.height);
      profile.closePath();
      const geometry = new THREE.ExtrudeGeometry(profile, { depth: ramp.width, bevelEnabled: false });
      geometry.rotateY(-Math.PI / 2);
      geometry.translate(ramp.width / 2, 0, 0);
      const mesh = add(new THREE.Mesh(geometry, rampMaterial));
      mesh.position.set(ramp.x, 0, ramp.z);
      mesh.rotation.y = ramp.dir;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    this.disposables.push(asphaltMap, paveMap, grassMap, windowMap, glow, stripes);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  private syncTraffic(state: CabState, dt: number) {
    const seen = new Set<number>();
    for (const car of state.traffic) {
      seen.add(car.id);
      let model = this.cars.get(car.id);
      if (!model) {
        model = buildVehicle(car.kind, car.colour);
        this.cars.set(car.id, model);
        this.scene.add(model.root);
      }
      this.placeTraffic(model, car, dt);
    }
    for (const [id, model] of this.cars) {
      if (!seen.has(id)) {
        this.scene.remove(model.root);
        this.cars.delete(id);
      }
    }
  }

  private placeTraffic(model: Vehicle, car: Traffic, dt: number) {
    model.root.position.set(car.x, 0, car.z);
    model.root.rotation.y = car.heading;
    const spin = (car.speed * dt) / model.wheelRadius;
    for (const wheel of model.wheels) wheel.rotation.x += spin;
    model.brake.emissiveIntensity = car.speed < car.cruise - 1 ? 1.6 : 0.35;
    model.body.rotation.z = car.stun > 0 ? Math.sin(car.stun * 30) * 0.03 : 0;
  }

  private syncPeople(state: CabState) {
    const waiting = state.passengers;
    while (this.people.length < waiting.length) {
      const person = buildPerson();
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.7, 40), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      this.scene.add(person.root, ring);
      this.people.push({ person, ring, id: -1 });
    }
    this.people.forEach((slot, k) => {
      const passenger: Passenger | undefined = waiting[k];
      slot.person.root.visible = !!passenger;
      slot.ring.visible = !!passenger;
      if (!passenger) return;
      if (slot.id !== passenger.id) {
        slot.id = passenger.id;
        slot.person.shirt.color.set(passenger.shirt);
        slot.person.skin.color.set(passenger.skin);
        slot.person.hair.color.set(passenger.hair);
        (slot.ring.material as THREE.MeshBasicMaterial).color.set(TIER_COLOURS[passenger.tier]);
      }
      slot.person.root.position.set(passenger.x, 0.18, passenger.z);
      const taxi = state.taxi;
      const near = Math.hypot(taxi.x - passenger.x, taxi.z - passenger.z) < 40;
      slot.person.root.rotation.y = near ? Math.atan2(taxi.x - passenger.x, taxi.z - passenger.z) : passenger.facing;
      // Waving for a taxi when it's close.
      slot.person.arm.rotation.z = near ? 2.5 + Math.sin(this.clock * 9 + k) * 0.4 : 0.1;
      slot.ring.position.set(passenger.x, 0.24, passenger.z);
      const pulse = 1 + Math.sin(this.clock * 4 + k) * 0.06;
      slot.ring.scale.set(pulse, pulse, pulse);
    });
  }

  private puff(x: number, z: number, vx: number, vz: number) {
    const smoke = this.smoke[this.smokeIndex];
    this.smokeIndex = (this.smokeIndex + 1) % this.smoke.length;
    smoke.life = 1;
    smoke.vx = vx;
    smoke.vz = vz;
    smoke.sprite.visible = true;
    smoke.sprite.position.set(x, 0.5, z);
  }

  update(state: CabState, dt: number, events: CabEvent[]): void {
    this.clock += dt;
    const taxi = state.taxi;
    const model = this.taxi;
    const speed = speedOf(taxi);
    const forward = forwardSpeed(taxi);
    model.root.position.set(taxi.x, taxi.y, taxi.z);
    model.root.rotation.y = taxi.heading;
    // Body lean: pitch with acceleration, roll with turning.
    const accel = (forward - this.lastSpeed) / Math.max(dt, 1e-3);
    this.lastSpeed = forward;
    const turnRate = taxi.air ? 0 : (forward / 2.7) * Math.tan(taxi.steer);
    this.pitch += (Math.max(-0.06, Math.min(0.06, -accel * 0.004)) - this.pitch) * Math.min(1, dt * 6);
    this.roll += (Math.max(-0.07, Math.min(0.07, turnRate * forward * 0.0045)) - this.roll) * Math.min(1, dt * 6);
    model.body.rotation.set(this.pitch, 0, this.roll);
    if (taxi.air) model.root.rotation.x = -Math.max(-0.25, Math.min(0.25, taxi.vy * 0.025));
    else model.root.rotation.x = 0;
    this.wheelSpin += (forward * dt) / model.wheelRadius;
    for (const wheel of model.wheels) wheel.rotation.x = this.wheelSpin;
    for (const pivot of model.steering) pivot.rotation.y = -taxi.steer;
    model.brake.emissiveIntensity = accel < -8 ? 1.8 : 0.35;

    // Tyre smoke when sliding or braking hard.
    if (!taxi.air && (taxi.slide > 0.3 || (accel < -25 && speed > 8)) && speed > 6 && Math.random() < 0.7) {
      const fx = Math.sin(taxi.heading);
      const fz = Math.cos(taxi.heading);
      for (const side of [-1, 1]) this.puff(taxi.x - fx * 1.4 + fz * side * 0.8, taxi.z - fz * 1.4 - fx * side * 0.8, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
    }
    for (const smoke of this.smoke) {
      if (smoke.life <= 0) continue;
      smoke.life -= dt * 0.9;
      smoke.sprite.position.x += smoke.vx * dt;
      smoke.sprite.position.z += smoke.vz * dt;
      smoke.sprite.position.y += dt * 1.2;
      const s = 1.2 + (1 - smoke.life) * 3.5;
      smoke.sprite.scale.set(s, s, s);
      (smoke.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, smoke.life) * 0.55;
      if (smoke.life <= 0) smoke.sprite.visible = false;
    }

    this.syncTraffic(state, dt);
    this.syncPeople(state);

    // Destination column and guide arrow.
    const ride = state.ride;
    this.beam.visible = !!ride;
    if (ride) {
      const spot = state.landmarks[ride.passenger.dest].spot;
      this.beam.position.set(spot.x, 0, spot.z);
    }
    this.arrow.visible = !!(ride && state.guide);
    if (ride && state.guide) {
      const target = Math.atan2(state.guide.x - taxi.x, state.guide.z - taxi.z);
      let current = this.arrow.rotation.y;
      let delta = target - current;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      current += delta * Math.min(1, dt * 8);
      this.arrow.rotation.y = current;
      this.arrow.position.set(taxi.x + Math.sin(taxi.heading) * 2.2, taxi.y + 2.9 + Math.sin(this.clock * 4) * 0.12, taxi.z + Math.cos(taxi.heading) * 2.2);
    }

    for (const event of events) if (event.kind === "crash") this.shake = Math.min(1, event.force / 20);
    this.shake *= Math.exp(-dt * 6);

    // Chase camera: behind and above, pulling back and widening with speed.
    const back = 8.6 + speed * 0.06;
    const height = 4.5 + speed * 0.02;
    const moving = speed > 4 ? Math.atan2(taxi.vx, taxi.vz) : taxi.heading;
    let blendAngle = moving - taxi.heading;
    while (blendAngle > Math.PI) blendAngle -= Math.PI * 2;
    while (blendAngle < -Math.PI) blendAngle += Math.PI * 2;
    // Reversing: keep looking forwards.
    if (Math.abs(blendAngle) > 1.2) blendAngle = 0;
    // The camera swings round smoothly but stays locked to the taxi's position, so it never falls behind at speed.
    let turn = taxi.heading + blendAngle * 0.5 - this.camHeading;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    this.camHeading += turn * (1 - Math.exp(-dt * 5));
    this.camHeight += (taxi.y * 0.6 + height - this.camHeight) * (1 - Math.exp(-dt * 6));
    this.cameraPos.set(taxi.x - Math.sin(this.camHeading) * back, this.camHeight, taxi.z - Math.cos(this.camHeading) * back);
    const look = new THREE.Vector3(taxi.x + Math.sin(this.camHeading) * 5, taxi.y * 0.7 + 1.3, taxi.z + Math.cos(this.camHeading) * 5);
    this.cameraLook.copy(look);
    this.camera.position.copy(this.cameraPos);
    if (this.shake > 0.01) this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, 0));
    this.camera.lookAt(this.cameraLook);
    const fov = 60 + Math.min(16, speed * 0.42);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 4);
      this.camera.updateProjectionMatrix();
    }

    // The sun's shadow area follows the taxi.
    const [sx, sy, sz] = this.look.sunFrom;
    this.sun.position.set(taxi.x + sx, sy, taxi.z + sz);
    this.sun.target.position.set(taxi.x, 0, taxi.z);
  }

  /** Draws a frame. If frames keep taking too long, it drops to a cheaper quality level so driving stays smooth. */
  render(frameSeconds = 1 / 60): void {
    this.renderer.render(this.scene, this.camera);
    this.frameTimes.push(frameSeconds);
    if (this.frameTimes.length >= 90) {
      const average = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
      this.frameTimes = [];
      if (average > 1 / 42 && this.quality > 0) {
        this.quality -= 1;
        const size = this.renderer.getSize(new THREE.Vector2());
        if (this.quality === 1) {
          this.renderer.setPixelRatio(1);
          this.sun.shadow.mapSize.set(1024, 1024);
          this.sun.shadow.map?.dispose();
          this.sun.shadow.map = null;
        } else {
          this.renderer.setPixelRatio(0.85);
          this.renderer.shadowMap.enabled = false;
          this.sun.castShadow = false;
        }
        this.renderer.setSize(size.x, size.y, false);
      }
    }
  }

  dispose(): void {
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh || object instanceof THREE.Sprite) {
        object.geometry?.dispose();
        const material = object.material as THREE.Material | THREE.Material[];
        (Array.isArray(material) ? material : [material]).forEach((m) => m.dispose());
      }
    });
    this.disposables.forEach((d) => d.dispose());
    this.environment?.dispose();
    this.renderer.dispose();
  }
}
