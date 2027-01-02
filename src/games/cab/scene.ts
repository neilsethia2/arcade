import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BLOCK, CITY, GRID, ROAD, TIER_COLOURS, WALK, blockRect, forwardSpeed, innerRect, lightAt, speedOf, type CabChoice, type CabEvent, type CabState, type Passenger, type Traffic } from "./engine";
import { buildLightVehicle, buildPerson, buildVehicle, setHeadlights, type Person, type Vehicle } from "./models";

/**
 * Draws Rush Hour Cab's city in 3D with three.js. This is a browser game,
 * not a native engine, so the realism comes from careful basics: real-car
 * proportions, districts with their own buildings (glass towers downtown,
 * offices and shops with awnings, houses with pitched roofs and gardens,
 * car parks), traffic lights that the traffic obeys, people on the
 * pavements, a sky that moves from day to sunset to night, rain with a wet
 * road, drifting clouds, headlights, street lamps that pool light at night,
 * and shadows from the sun.
 *
 * Everything that never moves is merged into a handful of meshes when the
 * city is built; people are instanced; traffic uses merged car models and
 * far-away cars are not drawn. Four quality levels trade sharpness, shadows
 * and draw distance for speed, and "Auto" steps down by itself if frames
 * are slow.
 */

export type Quality = 0 | 1 | 2 | 3;
export const QUALITY_NAMES = ["Low", "Medium", "High", "Ultra"];

interface QualitySpec {
  ratio: number;
  shadows: number;
  far: number;
  aa: boolean;
  env: boolean;
  rain: number;
  draw: number;
}

const QUALITY: QualitySpec[] = [
  { ratio: 0.8, shadows: 0, far: 220, aa: false, env: false, rain: 700, draw: 120 },
  { ratio: 1, shadows: 1024, far: 280, aa: true, env: true, rain: 1400, draw: 170 },
  { ratio: 1.5, shadows: 2048, far: 340, aa: true, env: true, rain: 2200, draw: 240 },
  { ratio: 2, shadows: 4096, far: 440, aa: true, env: true, rain: 3200, draw: 330 },
];

/** Sky and light at points through the day (0 midnight, 0.5 noon). */
interface Key {
  d: number;
  top: string;
  bottom: string;
  fog: string;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  windows: number;
  lamps: number;
  stars: number;
}

const KEYS: Key[] = [
  { d: 0.0, top: "#04071a", bottom: "#182040", fog: "#0c1226", sun: "#8aa0ff", sunI: 0.35, hemiSky: "#4a5a9a", hemiGround: "#15151e", hemi: 0.3, windows: 0.95, lamps: 1, stars: 1 },
  { d: 0.22, top: "#0e1430", bottom: "#3a3050", fog: "#2a2840", sun: "#ffa070", sunI: 0.5, hemiSky: "#6a6a9a", hemiGround: "#2a2228", hemi: 0.5, windows: 0.9, lamps: 0.85, stars: 0.6 },
  { d: 0.3, top: "#5a8ad8", bottom: "#ffc8a0", fog: "#d8c8c0", sun: "#ffd0a0", sunI: 1.8, hemiSky: "#c8d8ff", hemiGround: "#8a7a6a", hemi: 0.8, windows: 0.1, lamps: 0.1, stars: 0 },
  { d: 0.5, top: "#4f8fe0", bottom: "#cfe4f4", fog: "#c8dcec", sun: "#fff4e0", sunI: 2.6, hemiSky: "#cfe6ff", hemiGround: "#8a8070", hemi: 0.9, windows: 0, lamps: 0, stars: 0 },
  { d: 0.68, top: "#4a7ad0", bottom: "#f0d8b0", fog: "#d8ccb8", sun: "#ffe0b0", sunI: 2.2, hemiSky: "#c8d4f0", hemiGround: "#8a7a60", hemi: 0.85, windows: 0.05, lamps: 0.05, stars: 0 },
  { d: 0.75, top: "#2a1e5a", bottom: "#ff8a4a", fog: "#a06a6a", sun: "#ff9a5a", sunI: 1.5, hemiSky: "#a080c0", hemiGround: "#3a2a30", hemi: 0.7, windows: 0.8, lamps: 0.6, stars: 0.1 },
  { d: 0.82, top: "#101436", bottom: "#5a3a6a", fog: "#3a2e4a", sun: "#c080a0", sunI: 0.6, hemiSky: "#6a6aa0", hemiGround: "#1a1a24", hemi: 0.5, windows: 1.1, lamps: 0.95, stars: 0.6 },
  { d: 1.0, top: "#04071a", bottom: "#182040", fog: "#0c1226", sun: "#8aa0ff", sunI: 0.35, hemiSky: "#4a5a9a", hemiGround: "#15151e", hemi: 0.3, windows: 0.95, lamps: 1, stars: 1 },
];

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
function mixColour(a: string, b: string, t: number, out = new THREE.Color()) {
  return out.copy(tmpA.set(a)).lerp(tmpB.set(b), t);
}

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

/** A 4x4 sheet of facade panels with a matching sheet of lit windows for the night. */
function facadeTextures(kind: "office" | "glass" | "brick" | "shop") {
  const lit: boolean[] = Array.from({ length: 16 }, () => Math.random() < 0.45);
  const map = canvasTexture(256, 256, (ctx) => {
    if (kind === "glass") {
      // Curtain wall: big reflective panes with thin mullions.
      const g = ctx.createLinearGradient(0, 0, 256, 256);
      g.addColorStop(0, "#c8dcec");
      g.addColorStop(0.5, "#6a8aa8");
      g.addColorStop(1, "#9ab8d0");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = "#3a4a58";
      for (let i = 0; i <= 4; i += 1) {
        ctx.fillRect(i * 64 - 2, 0, 4, 256);
        ctx.fillRect(0, i * 64 - 3, 256, 6);
      }
      for (let i = 0; i < 16; i += 1) {
        ctx.fillStyle = `rgba(255,255,255,${0.05 + Math.random() * 0.12})`;
        ctx.fillRect((i % 4) * 64 + 4, Math.floor(i / 4) * 64 + 5, 56, 54);
      }
      return;
    }
    ctx.fillStyle = kind === "brick" ? "#e6e0d8" : "#e6e4e0";
    ctx.fillRect(0, 0, 256, 256);
    if (kind === "brick") {
      ctx.strokeStyle = "rgba(120,80,60,0.25)";
      ctx.lineWidth = 1;
      for (let y = 0; y < 256; y += 8) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
        for (let x = (y / 8) % 2 ? 0 : 8; x < 256; x += 16) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 8);
          ctx.stroke();
        }
      }
    }
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) {
        const x = i * 64;
        const y = j * 64;
        if (kind === "shop" && j === 3) {
          // Street level: a big shop window and a door.
          const g = ctx.createLinearGradient(x, y + 8, x, y + 64);
          g.addColorStop(0, "#5a7890");
          g.addColorStop(1, "#2a3a48");
          ctx.fillStyle = g;
          ctx.fillRect(x + 4, y + 14, 38, 50);
          ctx.fillStyle = "#3a2a20";
          ctx.fillRect(x + 46, y + 20, 14, 44);
          continue;
        }
        ctx.fillStyle = "#c8c6c2";
        ctx.fillRect(x, y + 56, 64, 8);
        const small = kind === "brick";
        const glass = ctx.createLinearGradient(x, y + 10, x + 30, y + 52);
        glass.addColorStop(0, "#5a7890");
        glass.addColorStop(1, "#24384a");
        ctx.fillStyle = glass;
        if (small) ctx.fillRect(x + 18, y + 14, 28, 34);
        else ctx.fillRect(x + 10, y + 10, 44, 40);
        ctx.fillStyle = "#9a9894";
        ctx.fillRect(x + 31, y + (small ? 14 : 10), 2, small ? 34 : 40);
      }
    }
  });
  const glow = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 256, 256);
    lit.forEach((on, k) => {
      const x = (k % 4) * 64;
      const y = Math.floor(k / 4) * 64;
      if (kind === "shop" && y === 192) {
        ctx.fillStyle = "#ffe0a0";
        ctx.fillRect(x + 4, y + 14, 38, 50);
        return;
      }
      if (!on) return;
      ctx.fillStyle = Math.random() < 0.3 ? "#bfe0ff" : "#ffd890";
      if (kind === "glass") ctx.fillRect(x + 4, y + 5, 56, 54);
      else if (kind === "brick") ctx.fillRect(x + 18, y + 14, 28, 34);
      else ctx.fillRect(x + 10, y + 10, 44, 40);
    });
  });
  return { map, glow };
}

/** Collects boxes into one geometry with colours and texture coordinates scaled to the world. */
class BoxBatch {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colours: number[] = [];
  indices: number[] = [];

  private face(corners: number[][], normal: number[], uv: number[][], colour: THREE.Color, tint = 1) {
    const start = this.positions.length / 3;
    corners.forEach((c, k) => {
      this.positions.push(...c);
      this.normals.push(...normal);
      this.uvs.push(...uv[k]);
      this.colours.push(colour.r * tint, colour.g * tint, colour.b * tint);
    });
    this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  /** The four sides and the top of a box. "facade" maps panels (bay and floor sizes given); "plain" one flat colour; "ground" maps the top by world position. */
  add(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, colour: THREE.Color, mode: "facade" | "plain" | "ground", scale = 1, bay = 3.2, floor = 3.4) {
    const flat = [
      [0.004, 0.004],
      [0.004, 0.004],
      [0.004, 0.004],
      [0.004, 0.004],
    ];
    const wall = (length: number) => {
      if (mode === "plain") return flat;
      if (mode === "ground") return [[0, y0 / scale], [length / scale, y0 / scale], [length / scale, y1 / scale], [0, y1 / scale]];
      const u = length / (bay * 4);
      const v0 = (y0 - 0.2) / (floor * 4);
      const v1 = (y1 - 0.2) / (floor * 4);
      return [[0, v0], [u, v0], [u, v1], [0, v1]];
    };
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], wall(x1 - x0), colour);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], wall(x1 - x0), colour);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], wall(z1 - z0), colour);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], wall(z1 - z0), colour);
    const top = mode === "ground" ? [[x0 / scale, z1 / scale], [x1 / scale, z1 / scale], [x1 / scale, z0 / scale], [x0 / scale, z0 / scale]] : flat;
    this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], top, colour, mode === "facade" ? 0.72 : 1);
  }

  /** A pitched roof over a box, with the ridge along its longer side. */
  roof(x0: number, z0: number, x1: number, z1: number, y: number, rise: number, colour: THREE.Color) {
    const flat = [
      [0.004, 0.004],
      [0.004, 0.004],
      [0.004, 0.004],
      [0.004, 0.004],
    ];
    const o = 0.35;
    if (x1 - x0 >= z1 - z0) {
      const zm = (z0 + z1) / 2;
      this.face([[x0 - o, y, z1 + o], [x1 + o, y, z1 + o], [x1 + o, y + rise, zm], [x0 - o, y + rise, zm]], [0, 0.7, 0.7], flat, colour);
      this.face([[x1 + o, y, z0 - o], [x0 - o, y, z0 - o], [x0 - o, y + rise, zm], [x1 + o, y + rise, zm]], [0, 0.7, -0.7], flat, colour, 0.8);
      this.face([[x0 - o, y, z0 - o], [x0 - o, y, z1 + o], [x0 - o, y + rise, zm], [x0 - o, y + rise, zm]], [-1, 0, 0], flat, colour, 0.9);
      this.face([[x1 + o, y, z1 + o], [x1 + o, y, z0 - o], [x1 + o, y + rise, zm], [x1 + o, y + rise, zm]], [1, 0, 0], flat, colour, 0.9);
    } else {
      const xm = (x0 + x1) / 2;
      this.face([[x1 + o, y, z1 + o], [x1 + o, y, z0 - o], [xm, y + rise, z0 - o], [xm, y + rise, z1 + o]], [0.7, 0.7, 0], flat, colour);
      this.face([[x0 - o, y, z0 - o], [x0 - o, y, z1 + o], [xm, y + rise, z1 + o], [xm, y + rise, z0 - o]], [-0.7, 0.7, 0], flat, colour, 0.8);
      this.face([[x0 - o, y, z1 + o], [x1 + o, y, z1 + o], [xm, y + rise, z1 + o], [xm, y + rise, z1 + o]], [0, 0, 1], flat, colour, 0.9);
      this.face([[x1 + o, y, z0 - o], [x0 - o, y, z0 - o], [xm, y + rise, z0 - o], [xm, y + rise, z0 - o]], [0, 0, -1], flat, colour, 0.9);
    }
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

/** Instanced people for the pavements: each body part is one mesh for everyone. */
interface Crowd {
  legs: THREE.InstancedMesh;
  body: THREE.InstancedMesh;
  head: THREE.InstancedMesh;
  hair: THREE.InstancedMesh;
  arms: THREE.InstancedMesh;
}

export class CabScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 700);
  private spec: QualitySpec;
  private quality: Quality;
  private auto: boolean;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private headlight: THREE.SpotLight;
  private sky: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private clouds: THREE.Sprite[] = [];
  private rain: THREE.LineSegments | null = null;
  private taxi!: Vehicle;
  private cars = new Map<number, Vehicle>();
  private people: Array<{ person: Person; ring: THREE.Mesh; id: number }> = [];
  private crowd: Crowd;
  private arrow: THREE.Group;
  private beam: THREE.Group;
  private smoke: Smoke[] = [];
  private smokeIndex = 0;
  private cameraPos = new THREE.Vector3();
  private cameraLook = new THREE.Vector3();
  private shake = 0;
  private clock = 0;
  private wheelSpin = 0;
  private lastSpeed = 0;
  private pitch = 0;
  private roll = 0;
  private camHeading = 0;
  private camHeight = 4;
  private frameTimes: number[] = [];
  private disposables: Array<{ dispose: () => void }> = [];
  private environment: THREE.Texture | null = null;
  private buildingMaterials: THREE.MeshStandardMaterial[] = [];
  private lampHeads!: THREE.MeshStandardMaterial;
  private lampPools!: THREE.MeshBasicMaterial;
  private asphalt!: THREE.MeshStandardMaterial;
  private signals: THREE.InstancedMesh | null = null;
  private signalSpots: Array<{ i: number; j: number; ns: boolean }> = [];
  private sunFrom = new THREE.Vector3(60, 90, 35);
  private skyGroup = new THREE.Group();

  constructor(canvas: HTMLCanvasElement, state: CabState, quality: Quality = 2, auto = true) {
    this.quality = quality;
    this.auto = auto;
    this.spec = QUALITY[quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.spec.aa, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.spec.ratio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = this.spec.shadows > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.spec.env) {
      try {
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
        this.scene.environment = this.environment;
        this.scene.environmentIntensity = 0.45;
      } catch {
        this.environment = null;
      }
    }
    this.camera.far = 800;
    this.camera.updateProjectionMatrix();
    this.scene.fog = new THREE.Fog("#c8dcec", 90, this.spec.far);

    // Sky dome, stars and clouds.
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } },
      vertexShader: "varying vec3 vPos; void main(){ vPos = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vPos; void main(){ float h = clamp(vPos.y * 1.6 + 0.05, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.7)), 1.0); }",
    });
    // The sky and stars travel with the camera, so they always sit inside its view distance.
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), this.sky);
    skyMesh.renderOrder = -1;
    this.skyGroup.add(skyMesh);
    this.scene.add(this.skyGroup);
    const starPositions: number[] = [];
    for (let i = 0; i < 700; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const e = 0.15 + Math.random() * 0.85;
      starPositions.push(Math.cos(a) * 470 * Math.cos(e), 470 * Math.sin(e), Math.sin(a) * 470 * Math.cos(e));
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
    this.stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
    this.skyGroup.add(this.stars);
    const cloudTexture = canvasTexture(256, 128, (ctx) => {
      for (let i = 0; i < 14; i += 1) {
        const cx = 40 + Math.random() * 176;
        const g = ctx.createRadialGradient(cx, 50 + Math.random() * 30, 4, cx, 64, 30 + Math.random() * 40);
        g.addColorStop(0, "rgba(255,255,255,0.55)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 128);
      }
    });
    for (let i = 0; i < 10; i += 1) {
      const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTexture, transparent: true, depthWrite: false, fog: false }));
      cloud.scale.set(160 + Math.random() * 120, 60 + Math.random() * 30, 1);
      cloud.position.set(Math.random() * (CITY + 400) - 200, 140 + Math.random() * 60, Math.random() * (CITY + 400) - 200);
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
    this.disposables.push(cloudTexture);

    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#8a8070", 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff4e0", 2.6);
    this.sun.castShadow = this.spec.shadows > 0;
    const span = this.spec.shadows >= 4096 ? 80 : 55;
    Object.assign(this.sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 300 });
    if (this.spec.shadows) this.sun.shadow.mapSize.set(this.spec.shadows, this.spec.shadows);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.headlight = new THREE.SpotLight("#fff2d8", 0, 70, 0.55, 0.55, 1.2);
    this.scene.add(this.headlight, this.headlight.target);

    this.crowd = this.buildCrowd(state.walkers.length);
    this.buildCity(state);
    if (state.rain) this.buildRain();
    this.setTaxi(state.cab);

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
    this.applyTime(state);
  }

  /** Swaps the player's car (from the menu). */
  setTaxi(cab: CabChoice) {
    if (this.taxi) this.scene.remove(this.taxi.root);
    this.taxi = buildVehicle(cab.kind, cab.colour, true);
    this.taxi.root.traverse((object) => {
      if (object instanceof THREE.Mesh) object.castShadow = true;
    });
    this.scene.add(this.taxi.root);
  }

  private buildCrowd(count: number): Crowd {
    const make = (geometry: THREE.BufferGeometry, n: number) => {
      const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.8 }), Math.max(1, n));
      mesh.castShadow = this.spec.shadows > 0;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.scene.add(mesh);
      return mesh;
    };
    return {
      legs: make(new THREE.BoxGeometry(0.15, 0.86, 0.18).translate(0, -0.43, 0), count * 2),
      body: make(new THREE.CylinderGeometry(0.2, 0.24, 0.72, 10), count),
      head: make(new THREE.SphereGeometry(0.15, 12, 8), count),
      hair: make(new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), count),
      arms: make(new THREE.BoxGeometry(0.1, 0.62, 0.11).translate(0, -0.28, 0), count * 2),
    };
  }

  private buildRain() {
    const count = this.spec.rain;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i += 1) {
      const x = (Math.random() - 0.5) * 80;
      const y = Math.random() * 40;
      const z = (Math.random() - 0.5) * 80;
      positions.set([x, y, z, x - 0.15, y - 1.1, z], i * 6);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.rain = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: "#c8d8f0", transparent: true, opacity: 0.45, fog: false }));
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  private buildCity(state: CabState) {
    const add = <T extends THREE.Object3D>(object: T) => {
      this.scene.add(object);
      return object;
    };
    const shadows = this.spec.shadows > 0;

    // Harbour water all round, then the asphalt the city sits on.
    const water = add(new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ color: "#2a5a8a", roughness: 0.12, metalness: 0.5 })));
    water.rotation.x = -Math.PI / 2;
    water.position.set(CITY / 2, -1.2, CITY / 2);
    const asphaltMap = canvasTexture(256, 256, (ctx) => noise(ctx, 256, 256, "#4a4c50", 0.16, 9000));
    asphaltMap.repeat.set(70, 70);
    const size = CITY + ROAD + 2;
    this.asphalt = new THREE.MeshStandardMaterial({ map: asphaltMap, roughness: 0.92 });
    const ground = add(new THREE.Mesh(new THREE.BoxGeometry(size, 2, size), this.asphalt));
    ground.position.set(CITY / 2, -1, CITY / 2);
    ground.receiveShadow = shadows;
    const wall = new THREE.MeshStandardMaterial({ color: "#a8a49c", roughness: 0.8 });
    for (const [x, z, w, d] of [
      [CITY / 2, -ROAD / 2 - 1, size + 2, 1],
      [CITY / 2, CITY + ROAD / 2 + 1, size + 2, 1],
      [-ROAD / 2 - 1, CITY / 2, 1, size + 2],
      [CITY + ROAD / 2 + 1, CITY / 2, 1, size + 2],
    ]) {
      const piece = add(new THREE.Mesh(new THREE.BoxGeometry(w, 1.6, d), wall));
      piece.position.set(x, 0.3, z);
    }

    // Pavements, gardens, parks, car parks.
    const pavements = new BoxBatch();
    const grass = new BoxBatch();
    const lots = new BoxBatch();
    const stone = new THREE.Color("#b8b2a8");
    const green = new THREE.Color("#6aa84a");
    const lawn = new THREE.Color("#7ab85a");
    const tarmac = new THREE.Color("#5a5c62");
    for (const block of state.blocks) {
      const r = blockRect(block.i, block.j);
      pavements.add(r.x0, r.z0, r.x1, r.z1, 0, 0.18, stone, "ground", 2);
      const inner = innerRect(block.i, block.j);
      if (block.kind === "park") grass.add(inner.x0, inner.z0, inner.x1, inner.z1, 0.18, 0.26, green, "ground", 4);
      else if (block.kind === "houses") grass.add(inner.x0, inner.z0, inner.x1, inner.z1, 0.18, 0.24, lawn, "ground", 4);
      else if (block.kind === "parking") lots.add(inner.x0, inner.z0, inner.x1, inner.z1, 0.18, 0.22, tarmac, "ground", 6);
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
    paveMesh.receiveShadow = shadows;
    const grassMap = canvasTexture(128, 128, (ctx) => noise(ctx, 128, 128, "#8ac060", 0.25, 5000));
    const grassMesh = add(new THREE.Mesh(grass.build(), new THREE.MeshStandardMaterial({ map: grassMap, vertexColors: true, roughness: 1 })));
    grassMesh.receiveShadow = shadows;
    const lotMap = canvasTexture(128, 128, (ctx) => {
      noise(ctx, 128, 128, "#8a8c92", 0.12, 3000);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      for (let x = 0; x < 128; x += 64) ctx.fillRect(x, 0, 3, 40);
      for (let x = 0; x < 128; x += 64) ctx.fillRect(x, 88, 3, 40);
    });
    if (lots.positions.length) {
      const lotMesh = add(new THREE.Mesh(lots.build(), new THREE.MeshStandardMaterial({ map: lotMap, vertexColors: true, roughness: 0.9 })));
      lotMesh.receiveShadow = shadows;
    }

    // Road markings: dashed centre lines, stop lines and zebra crossings.
    const marks: THREE.BufferGeometry[] = [];
    const quad = (x: number, z: number, w: number, d: number) => {
      const plane = new THREE.PlaneGeometry(w, d);
      plane.rotateX(-Math.PI / 2);
      plane.translate(x, 0.02, z);
      marks.push(plane);
    };
    for (let a = 0; a <= GRID; a += 1) {
      for (let b = 0; b < GRID; b += 1) {
        for (let t = ROAD / 2 + 5; t < BLOCK - ROAD / 2 - 4; t += 6) {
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
        // Stop lines across the lane coming in.
        if (j > 0) quad(cx - ROAD / 4, cz - ROAD / 2 - 3.6, ROAD / 2, 0.4);
        if (j < GRID) quad(cx + ROAD / 4, cz + ROAD / 2 + 3.6, ROAD / 2, 0.4);
        if (i > 0) quad(cx - ROAD / 2 - 3.6, cz + ROAD / 4, 0.4, ROAD / 2);
        if (i < GRID) quad(cx + ROAD / 2 + 3.6, cz - ROAD / 4, 0.4, ROAD / 2);
      }
    }
    const markMesh = add(new THREE.Mesh(mergeGeometries(marks), new THREE.MeshStandardMaterial({ color: "#eeeeea", roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 })));
    markMesh.receiveShadow = shadows;
    marks.forEach((m) => m.dispose());

    // Buildings by style: glass towers, offices, shops, houses, landmarks.
    const styles = { glass: new BoxBatch(), office: new BoxBatch(), shop: new BoxBatch(), brick: new BoxBatch() };
    const kit = new BoxBatch();
    const awnings = new BoxBatch();
    const roofParts: THREE.BufferGeometry[] = [];
    const awningColours = ["#c8262e", "#2a6ad8", "#2a9a5a", "#e8a020", "#8a3ac8", "#2a2a2a"];
    for (const block of state.blocks) {
      for (const building of block.buildings) {
        const colour = new THREE.Color(building.colour);
        const trim = colour.clone().multiplyScalar(0.7);
        const { x0, z0, x1, z1, height } = building;
        const cx = (x0 + x1) / 2;
        const cz = (z0 + z1) / 2;
        const w = x1 - x0;
        const d = z1 - z0;
        if (building.style === "house") {
          styles.brick.add(x0, z0, x1, z1, 0.2, height, colour, "facade", 1, 2.6, 2.6);
          kit.roof(x0, z0, x1, z1, height, Math.min(w, d) * 0.4, new THREE.Color(building.colour === "#e8d8c0" ? "#6a3a2a" : "#4a4a52"));
          kit.add(cx + w * 0.2, cz - 0.4, cx + w * 0.2 + 0.8, cz + 0.4, height, height + Math.min(w, d) * 0.45, new THREE.Color("#8a5a4a"), "plain");
          continue;
        }
        const top = height + 0.55;
        if (building.style === "tower") {
          styles.glass.add(x0, z0, x1, z1, 0.18, height, colour, "facade", 1, 4, 3.6);
          kit.add(x0 - 0.15, z0 - 0.15, x1 + 0.15, z1 + 0.15, height, top, trim, "plain");
        } else if (building.style === "shop") {
          styles.shop.add(x0, z0, x1, z1, 0.18, height, colour, "facade", 1, 3.2, 3.4);
          kit.add(x0 - 0.25, z0 - 0.25, x1 + 0.25, z1 + 0.25, height, top, trim, "plain");
          // Striped awnings over the shop fronts that face a street.
          const aw = new THREE.Color(awningColours[Math.floor(Math.abs(cx * 7 + cz * 3)) % awningColours.length]);
          const r = blockRect(block.i, block.j);
          if (Math.abs(z0 - (r.z0 + WALK)) < 0.5) awnings.add(x0 + 0.3, z0 - 1.5, x1 - 0.3, z0, 3.6, 3.85, aw, "plain");
          if (Math.abs(z1 - (r.z1 - WALK)) < 0.5) awnings.add(x0 + 0.3, z1, x1 - 0.3, z1 + 1.5, 3.6, 3.85, aw, "plain");
          if (Math.abs(x0 - (r.x0 + WALK)) < 0.5) awnings.add(x0 - 1.5, z0 + 0.3, x0, z1 - 0.3, 3.6, 3.85, aw, "plain");
          if (Math.abs(x1 - (r.x1 - WALK)) < 0.5) awnings.add(x1, z0 + 0.3, x1 + 1.5, z1 - 0.3, 3.6, 3.85, aw, "plain");
        } else {
          styles.office.add(x0, z0, x1, z1, 0.18, height, colour, "facade");
          kit.add(x0 - 0.25, z0 - 0.25, x1 + 0.25, z1 + 0.25, height, top, trim, "plain");
          kit.add(x0 - 0.05, z0 - 0.05, x1 + 0.05, z1 + 0.05, 3.6, 4.1, trim, "plain");
        }
        if (building.roof === "tank") {
          const tank = new THREE.CylinderGeometry(1.3, 1.3, 2.4, 12);
          tank.translate(cx + w * 0.2, top + 2.2, cz - d * 0.2);
          roofParts.push(tank);
          kit.add(cx + w * 0.2 - 1.2, cz - d * 0.2 - 1.2, cx + w * 0.2 + 1.2, cz - d * 0.2 + 1.2, top, top + 1, new THREE.Color("#5a5650"), "plain");
        } else if (building.roof === "spire") {
          kit.add(cx - w * 0.2, cz - d * 0.2, cx + w * 0.2, cz + d * 0.2, top, top + 6, colour.clone().multiplyScalar(0.85), "plain");
          const spire = new THREE.ConeGeometry(Math.min(w, d) * 0.12, 14, 8);
          spire.translate(cx, top + 13, cz);
          roofParts.push(spire);
        } else if (building.roof === "garden") {
          kit.add(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6, top - 0.1, top + 0.35, new THREE.Color("#5a9a40"), "plain");
        } else if (building.roof === "dome") {
          const dome = new THREE.SphereGeometry(Math.min(w, d) * 0.3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
          dome.translate(cx, top, cz);
          roofParts.push(dome);
        } else {
          kit.add(cx - 2, cz - 1.5, cx + 0.5, cz + 1, top, top + 1.3, new THREE.Color("#8a8a88"), "plain");
          kit.add(cx + 1.2, cz + 0.5, cx + 3, cz + 2.3, top, top + 1, new THREE.Color("#9a9a96"), "plain");
        }
      }
    }
    const styleLook: Record<keyof typeof styles, { kind: "office" | "glass" | "brick" | "shop"; metal: number; rough: number }> = {
      glass: { kind: "glass", metal: 0.55, rough: 0.18 },
      office: { kind: "office", metal: 0.05, rough: 0.65 },
      shop: { kind: "shop", metal: 0.05, rough: 0.7 },
      brick: { kind: "brick", metal: 0, rough: 0.85 },
    };
    for (const key of Object.keys(styles) as Array<keyof typeof styles>) {
      const batch = styles[key];
      if (!batch.positions.length) continue;
      const look = styleLook[key];
      const { map, glow } = facadeTextures(look.kind);
      const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: look.rough, metalness: look.metal, emissive: new THREE.Color("#ffffff"), emissiveMap: glow, emissiveIntensity: 0 });
      this.buildingMaterials.push(material);
      const mesh = add(new THREE.Mesh(batch.build(), material));
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      this.disposables.push(map, glow);
    }
    const kitMesh = add(new THREE.Mesh(kit.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })));
    kitMesh.castShadow = shadows;
    kitMesh.receiveShadow = shadows;
    if (awnings.positions.length) {
      const awningMesh = add(new THREE.Mesh(awnings.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));
      awningMesh.castShadow = shadows;
    }
    if (roofParts.length) {
      const partsMesh = add(new THREE.Mesh(mergeGeometries(roofParts.map((g) => g.toNonIndexed())), new THREE.MeshStandardMaterial({ color: "#8a9098", metalness: 0.6, roughness: 0.35 })));
      partsMesh.castShadow = shadows;
    }

    // Landmark signs.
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
      const material = new THREE.MeshStandardMaterial({ map: texture, emissive: "#ffffff", emissiveMap: texture, emissiveIntensity: 0.4, roughness: 0.5 });
      this.buildingMaterials.push(material);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(14, 3.5, 0.4), material);
      const fx = Math.sin(landmark.facing);
      const fz = Math.cos(landmark.facing);
      sign.position.set(landmark.spot.x - fx * (WALK / 2 - 0.3), 7, landmark.spot.z - fz * (WALK / 2 - 0.3));
      sign.rotation.y = landmark.facing;
      sign.castShadow = shadows;
      add(sign);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(10, 0.3, 3), new THREE.MeshStandardMaterial({ color: landmark.colour, roughness: 0.6 }));
      awning.position.set(landmark.spot.x - fx * 1.2, 4.2, landmark.spot.z - fz * 1.2);
      awning.rotation.y = landmark.facing;
      add(awning);
    });

    // Trees in parks and gardens.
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
      trunks.castShadow = shadows;
      leaves.castShadow = shadows;
      add(trunks);
      add(leaves);
    }

    // Parked cars.
    for (const block of state.blocks) {
      for (const car of block.parked) {
        const model = buildLightVehicle(car.kind, car.colour);
        model.root.position.set(car.x, 0.2, car.z);
        model.root.rotation.y = car.heading;
        add(model.root);
      }
    }

    // Fountains in the plazas.
    for (const block of state.blocks) {
      if (!block.fountain) continue;
      const inner = innerRect(block.i, block.j);
      const plaza = add(new THREE.Mesh(new THREE.BoxGeometry(inner.x1 - inner.x0, 0.1, inner.z1 - inner.z0), new THREE.MeshStandardMaterial({ color: "#d8c8a8", roughness: 0.8 })));
      plaza.position.set((inner.x0 + inner.x1) / 2, 0.22, (inner.z0 + inner.z1) / 2);
      plaza.receiveShadow = shadows;
      const f = block.fountain;
      const basin = add(new THREE.Mesh(new THREE.CylinderGeometry(f.r, f.r + 0.3, 0.9, 32), new THREE.MeshStandardMaterial({ color: "#e0dcd4", roughness: 0.6 })));
      basin.position.set(f.x, 0.6, f.z);
      const pool = add(new THREE.Mesh(new THREE.CircleGeometry(f.r - 0.35, 32), new THREE.MeshStandardMaterial({ color: "#4ab0e0", roughness: 0.05, metalness: 0.3 })));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(f.x, 0.98, f.z);
      const column = add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 3, 12), new THREE.MeshStandardMaterial({ color: "#e0dcd4", roughness: 0.6 })));
      column.position.set(f.x, 2, f.z);
    }

    // Street lamps, with pools of light on the road at night.
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.13, 6.4, 6), new THREE.MeshStandardMaterial({ color: "#3a3e44", metalness: 0.6, roughness: 0.4 }), state.lamps.length);
    this.lampHeads = new THREE.MeshStandardMaterial({ color: "#fff2c8", emissive: "#ffd890", emissiveIntensity: 0 });
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.22, 1.5), this.lampHeads, state.lamps.length);
    const poolTexture = canvasTexture(64, 64, (ctx) => {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, "rgba(255,220,150,0.9)");
      g.addColorStop(1, "rgba(255,220,150,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    });
    this.lampPools = new THREE.MeshBasicMaterial({ map: poolTexture, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), this.lampPools, state.lamps.length);
    const m = new THREE.Matrix4();
    state.lamps.forEach((lamp, k) => {
      m.makeTranslation(lamp.x, 3.2, lamp.z);
      poles.setMatrixAt(k, m);
      const dx = lamp.x - Math.round(lamp.x / BLOCK) * BLOCK;
      const dz = lamp.z - Math.round(lamp.z / BLOCK) * BLOCK;
      const yaw = Math.abs(dx) < Math.abs(dz) ? (dx > 0 ? -Math.PI / 2 : Math.PI / 2) : dz > 0 ? Math.PI : 0;
      m.compose(new THREE.Vector3(lamp.x + Math.sin(yaw) * 0.7, 6.35, lamp.z + Math.cos(yaw) * 0.7), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
      heads.setMatrixAt(k, m);
      m.makeTranslation(lamp.x + Math.sin(yaw) * 2.5, 0.05, lamp.z + Math.cos(yaw) * 2.5);
      pools.setMatrixAt(k, m);
    });
    poles.castShadow = shadows;
    add(poles);
    add(heads);
    add(pools);

    // Traffic lights at every inner crossroads: a pole on one corner with lamps for both roads.
    const signalPoles: THREE.BufferGeometry[] = [];
    for (let i = 1; i < GRID; i += 1) {
      for (let j = 1; j < GRID; j += 1) {
        const px = i * BLOCK + ROAD / 2 + 0.9;
        const pz = j * BLOCK + ROAD / 2 + 0.9;
        signalPoles.push(new THREE.CylinderGeometry(0.1, 0.12, 4.6, 6).translate(px, 2.3, pz), new THREE.BoxGeometry(0.5, 1.2, 0.5).translate(px, 4.3, pz));
        this.signalSpots.push({ i, j, ns: true }, { i, j, ns: false });
      }
    }
    add(new THREE.Mesh(mergeGeometries(signalPoles.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshStandardMaterial({ color: "#2a2c30", metalness: 0.5, roughness: 0.5 })));
    this.signals = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }), this.signalSpots.length);
    this.signalSpots.forEach((spot, k) => {
      const px = spot.i * BLOCK + ROAD / 2 + 0.9;
      const pz = spot.j * BLOCK + ROAD / 2 + 0.9;
      m.makeTranslation(px + (spot.ns ? 0 : -0.28), 4.3, pz + (spot.ns ? -0.28 : 0));
      this.signals!.setMatrixAt(k, m);
      this.signals!.setColorAt(k, new THREE.Color("#ff2a2a"));
    });
    add(this.signals);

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
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
    }
    this.disposables.push(asphaltMap, paveMap, grassMap, lotMap, stripes, poolTexture);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Sky, light and the night's glow for the time of day and the weather. */
  private applyTime(state: CabState) {
    const d = state.dayTime;
    let k = 0;
    while (k < KEYS.length - 2 && KEYS[k + 1].d <= d) k += 1;
    const a = KEYS[k];
    const b = KEYS[k + 1];
    const t = Math.max(0, Math.min(1, (d - a.d) / Math.max(1e-6, b.d - a.d)));
    const lerp = (x: number, y: number) => x + (y - x) * t;
    const wet = state.rain;
    const overcast = (c: THREE.Color, amount: number) => {
      const light = c.getHSL({ h: 0, s: 0, l: 0 }).l;
      c.lerp(tmpA.setHSL(0.6, 0.08, Math.min(0.75, light * 1.1)), amount);
    };
    const top = mixColour(a.top, b.top, t, this.sky.uniforms.top.value as THREE.Color);
    const bottom = mixColour(a.bottom, b.bottom, t, this.sky.uniforms.bottom.value as THREE.Color);
    const fogObject = this.scene.fog as THREE.Fog;
    mixColour(a.fog, b.fog, t, fogObject.color);
    if (wet) {
      overcast(top, 0.65);
      overcast(bottom, 0.65);
      overcast(fogObject.color, 0.6);
    }
    fogObject.near = wet ? 45 : 90;
    fogObject.far = wet ? Math.min(this.spec.far, 230) : this.spec.far;
    mixColour(a.sun, b.sun, t, this.sun.color);
    this.sun.intensity = lerp(a.sunI, b.sunI) * (wet ? 0.35 : 1);
    mixColour(a.hemiSky, b.hemiSky, t, this.hemi.color);
    mixColour(a.hemiGround, b.hemiGround, t, this.hemi.groundColor);
    this.hemi.intensity = lerp(a.hemi, b.hemi) * (wet ? 0.85 : 1);
    const night = Math.min(1, lerp(a.lamps, b.lamps) + (wet ? 0.25 : 0));
    const windows = Math.min(1.1, lerp(a.windows, b.windows) + (wet ? 0.3 : 0));
    for (const material of this.buildingMaterials) material.emissiveIntensity = windows;
    this.lampHeads.emissiveIntensity = night * 2.4;
    this.lampPools.opacity = night * 0.7;
    this.headlight.intensity = night * 60;
    setHeadlights(night);
    (this.stars.material as THREE.PointsMaterial).opacity = wet ? 0 : lerp(a.stars, b.stars);
    for (const cloud of this.clouds) {
      const material = cloud.material as THREE.SpriteMaterial;
      material.opacity = wet ? 0.9 : 0.55 * (1 - lerp(a.stars, b.stars) * 0.7);
      material.color.copy(bottom).lerp(tmpA.set("#ffffff"), wet ? 0.1 : 0.6);
    }
    this.asphalt.roughness = wet ? 0.28 : 0.92;
    this.asphalt.metalness = wet ? 0.25 : 0;
    this.asphalt.color.set(wet ? "#7a7c84" : "#ffffff");
    this.renderer.toneMappingExposure = 1 + night * 0.1;
    // Reflections of the sky fade with the daylight, or night walls glow grey.
    const daylight = Math.min(1, lerp(a.sunI, b.sunI) / 2.6);
    this.scene.environmentIntensity = (0.08 + daylight * 0.4) * (wet ? 0.7 : 1);
    // The sun swings across the sky; at night it stands in for the moon.
    const angle = (d - 0.25) * Math.PI * 2;
    this.sunFrom.set(-Math.cos(angle) * 90, 35 + Math.max(0, Math.sin(angle)) * 70, 45);
  }

  private syncTraffic(state: CabState, dt: number, near: THREE.Vector3) {
    const seen = new Set<number>();
    const reach = this.spec.draw;
    for (const car of state.traffic) {
      seen.add(car.id);
      let model = this.cars.get(car.id);
      if (!model) {
        model = buildLightVehicle(car.kind, car.colour);
        this.cars.set(car.id, model);
        this.scene.add(model.root);
      }
      const far = Math.hypot(car.x - near.x, car.z - near.z) > reach;
      model.root.visible = !far;
      if (!far) this.placeTraffic(model, car, dt);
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
    model.brake.emissiveIntensity = car.speed < car.cruise - 1 ? 1.8 : 0.35 + this.lampPools.opacity;
    model.body.rotation.z = car.stun > 0 ? Math.sin(car.stun * 30) * 0.03 : 0;
  }

  private syncWalkers(state: CabState, near: THREE.Vector3) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const colour = new THREE.Color();
    const offset = new THREE.Vector3();
    let n = 0;
    for (const w of state.walkers) {
      if (Math.hypot(w.x - near.x, w.z - near.z) > this.spec.draw * 0.7) continue;
      const swing = w.dodge > 0 ? 0.9 : Math.sin(this.clock * 7 * w.speed + w.id) * 0.55;
      const lift = 0.18 + (w.dodge > 0 ? Math.max(0, Math.sin((0.9 - w.dodge) * 3.5)) * 0.6 : 0);
      const yaw = w.facing;
      const place = (mesh: THREE.InstancedMesh, index: number, ox: number, oy: number, pitch: number, tint: string) => {
        v.copy(offset.set(ox, oy, 0)).applyEuler(e.set(0, yaw, 0));
        v.x += w.x;
        v.y += lift;
        v.z += w.z;
        q.setFromEuler(e.set(pitch, yaw, 0, "YXZ"));
        m.compose(v, q, one);
        mesh.setMatrixAt(index, m);
        mesh.setColorAt(index, colour.set(tint));
      };
      place(this.crowd.legs, n * 2, -0.11, 0.86, swing, w.pants);
      place(this.crowd.legs, n * 2 + 1, 0.11, 0.86, -swing, w.pants);
      place(this.crowd.body, n, 0, 1.2, 0, w.shirt);
      place(this.crowd.head, n, 0, 1.72, 0, w.skin);
      place(this.crowd.hair, n, 0, 1.74, 0, w.hair);
      place(this.crowd.arms, n * 2, -0.29, 1.5, w.dodge > 0 ? -2.6 : -swing, w.shirt);
      place(this.crowd.arms, n * 2 + 1, 0.29, 1.5, w.dodge > 0 ? -2.6 : swing, w.shirt);
      n += 1;
    }
    for (const mesh of [this.crowd.legs, this.crowd.arms]) {
      mesh.count = n * 2;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    for (const mesh of [this.crowd.body, this.crowd.head, this.crowd.hair]) {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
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
      slot.person.arm.rotation.z = near ? 2.5 + Math.sin(this.clock * 9 + k) * 0.4 : 0.1;
      slot.ring.position.set(passenger.x, 0.24, passenger.z);
      const pulse = 1 + Math.sin(this.clock * 4 + k) * 0.06;
      slot.ring.scale.set(pulse, pulse, pulse);
    });
  }

  private syncSignals(state: CabState) {
    if (!this.signals) return;
    const red = new THREE.Color("#ff2a2a");
    const green = new THREE.Color("#3aff6a");
    const amber = new THREE.Color("#ffb020");
    this.signalSpots.forEach((spot, k) => {
      const light = lightAt(state, spot.i, spot.j);
      const go = spot.ns ? light === "ns" : light === "ew";
      this.signals!.setColorAt(k, light === "red" ? amber : go ? green : red);
    });
    if (this.signals.instanceColor) this.signals.instanceColor.needsUpdate = true;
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

  update(state: CabState, dt: number, events: CabEvent[], showcase = false): void {
    this.clock += dt;
    const taxi = state.taxi;
    const model = this.taxi;
    const speed = speedOf(taxi);
    const forward = forwardSpeed(taxi);
    model.root.position.set(taxi.x, taxi.y, taxi.z);
    model.root.rotation.y = taxi.heading;
    const accel = (forward - this.lastSpeed) / Math.max(dt, 1e-3);
    this.lastSpeed = forward;
    const turnRate = taxi.air ? 0 : (forward / 2.7) * Math.tan(taxi.steer);
    this.pitch += (Math.max(-0.06, Math.min(0.06, -accel * 0.004)) - this.pitch) * Math.min(1, dt * 6);
    this.roll += (Math.max(-0.07, Math.min(0.07, turnRate * forward * 0.0045)) - this.roll) * Math.min(1, dt * 6);
    model.body.rotation.set(this.pitch, 0, this.roll);
    model.root.rotation.x = taxi.air ? -Math.max(-0.25, Math.min(0.25, taxi.vy * 0.025)) : 0;
    this.wheelSpin += (forward * dt) / model.wheelRadius;
    for (const wheel of model.wheels) wheel.rotation.x = this.wheelSpin;
    for (const pivot of model.steering) pivot.rotation.y = -taxi.steer;
    model.brake.emissiveIntensity = accel < -8 ? 1.8 : 0.35 + this.lampPools.opacity;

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

    const near = new THREE.Vector3(taxi.x, 0, taxi.z);
    this.syncTraffic(state, dt, near);
    this.syncPeople(state);
    this.syncWalkers(state, near);
    this.syncSignals(state);
    this.applyTime(state);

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

    if (showcase) {
      // The menu: the camera circles the car slowly.
      const a = this.clock * 0.25;
      this.camera.position.set(taxi.x + Math.sin(a) * 9.5, 3.6, taxi.z + Math.cos(a) * 9.5);
      this.camera.lookAt(taxi.x, 1.6, taxi.z);
      if (this.camera.fov !== 50) {
        this.camera.fov = 50;
        this.camera.updateProjectionMatrix();
      }
    } else {
      // Chase camera: swings round smoothly but stays locked to the taxi so it never falls behind at speed.
      const back = 8.6 + speed * 0.06;
      const height = 4.5 + speed * 0.02;
      const moving = speed > 4 ? Math.atan2(taxi.vx, taxi.vz) : taxi.heading;
      let blendAngle = moving - taxi.heading;
      while (blendAngle > Math.PI) blendAngle -= Math.PI * 2;
      while (blendAngle < -Math.PI) blendAngle += Math.PI * 2;
      if (Math.abs(blendAngle) > 1.2) blendAngle = 0;
      let turn = taxi.heading + blendAngle * 0.5 - this.camHeading;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      this.camHeading += turn * (1 - Math.exp(-dt * 5));
      this.camHeight += (taxi.y * 0.6 + height - this.camHeight) * (1 - Math.exp(-dt * 6));
      this.cameraPos.set(taxi.x - Math.sin(this.camHeading) * back, this.camHeight, taxi.z - Math.cos(this.camHeading) * back);
      this.cameraLook.set(taxi.x + Math.sin(this.camHeading) * 5, taxi.y * 0.7 + 1.3, taxi.z + Math.cos(this.camHeading) * 5);
      this.camera.position.copy(this.cameraPos);
      if (this.shake > 0.01) this.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, 0));
      this.camera.lookAt(this.cameraLook);
      const fov = 60 + Math.min(16, speed * 0.42);
      if (Math.abs(this.camera.fov - fov) > 0.05) {
        this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 4);
        this.camera.updateProjectionMatrix();
      }
    }

    this.skyGroup.position.copy(this.camera.position);
    // Light and weather follow the taxi.
    this.sun.position.set(taxi.x + this.sunFrom.x, this.sunFrom.y, taxi.z + this.sunFrom.z);
    this.sun.target.position.set(taxi.x, 0, taxi.z);
    const fx = Math.sin(taxi.heading);
    const fz = Math.cos(taxi.heading);
    this.headlight.position.set(taxi.x + fx * 2.2, taxi.y + 1, taxi.z + fz * 2.2);
    this.headlight.target.position.set(taxi.x + fx * 22, 0, taxi.z + fz * 22);
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 4;
      if (cloud.position.x > CITY + 260) cloud.position.x = -260;
    }
    if (this.rain) {
      this.rain.position.set(this.camera.position.x, 0, this.camera.position.z);
      const positions = this.rain.geometry.attributes.position as THREE.BufferAttribute;
      const array = positions.array as Float32Array;
      const fall = dt * 38;
      for (let i = 0; i < array.length; i += 6) {
        array[i + 1] -= fall;
        array[i + 4] -= fall;
        if (array[i + 4] < 0) {
          const y = 30 + Math.random() * 10;
          array[i + 1] = y;
          array[i + 4] = y - 1.1;
        }
      }
      positions.needsUpdate = true;
    }
  }

  /** Draws a frame. On "Auto", if frames keep taking too long, it drops to a cheaper quality so driving stays smooth. */
  render(frameSeconds = 1 / 60): void {
    this.renderer.render(this.scene, this.camera);
    if (!this.auto) return;
    this.frameTimes.push(frameSeconds);
    if (this.frameTimes.length >= 90) {
      const average = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
      this.frameTimes = [];
      if (average > 1 / 42 && this.quality > 0) {
        this.quality = (this.quality - 1) as Quality;
        this.spec = { ...QUALITY[this.quality], shadows: Math.min(this.spec.shadows, QUALITY[this.quality].shadows) };
        const size = this.renderer.getSize(new THREE.Vector2());
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.spec.ratio));
        if (!this.spec.shadows) {
          this.renderer.shadowMap.enabled = false;
          this.sun.castShadow = false;
        } else {
          this.sun.shadow.mapSize.set(this.spec.shadows, this.spec.shadows);
          this.sun.shadow.map?.dispose();
          this.sun.shadow.map = null;
        }
        this.renderer.setSize(size.x, size.y, false);
      }
    }
  }

  /** The quality level currently in use (Auto may have stepped down). */
  currentQuality(): Quality {
    return this.quality;
  }

  dispose(): void {
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Sprite || object instanceof THREE.Points || object instanceof THREE.LineSegments) {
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
