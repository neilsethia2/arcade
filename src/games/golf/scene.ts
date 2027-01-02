import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BALL_R, CUP_R, bridgeOffset, movingBars, type GolfState } from "./engine";
import type { Hole, P } from "./holes";

/**
 * Mini Golf in 3D: green carpet inside wooden rails, raised brick blocks,
 * sand, rippling water, bumpers, turning windmills, a flag in the cup, and
 * a white ball with an aiming line. Round the course: flower beds, bushes,
 * trees and rocks (and lamp posts at night) under a gradient sky. The
 * Adventure holes add green pipes, grassy humps and dark dips, glowing
 * boost arrows and a wooden drawbridge. Course units map onto 3D units.
 */

const wx = (p: P) => new THREE.Vector3(p.x, 0, -p.y);

export type GolfLook = "summer" | "night";

function carpetTexture(colour: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, 256, 256);
  const image = ctx.getImageData(0, 0, 256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = (Math.random() - 0.5) * 26;
    image.data[i] += v;
    image.data[i + 1] += v;
    image.data[i + 2] += v;
  }
  ctx.putImageData(image, 0, 0);
  // Faint mowing stripes.
  for (let x = 0; x < 256; x += 64) {
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.fillRect(x, 0, 32, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(0.25, 0.25);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A small random number generator, so each hole's scenery is the same every time it's shown. */
function seeded(text: string) {
  let value = 7;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) % 2147483647;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

function woodTexture(base: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 40; i += 1) {
    ctx.strokeStyle = `rgba(${i % 2 ? "60,30,10" : "255,230,190"},${0.08 + Math.random() * 0.12})`;
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    const y = Math.random() * 64;
    ctx.moveTo(0, y);
    for (let x = 0; x <= 256; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * 2);
    ctx.stroke();
  }
  // Plank joints.
  ctx.fillStyle = "rgba(40,20,5,0.35)";
  for (let x = 0; x < 256; x += 85) ctx.fillRect(x, 0, 2, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function brickTexture(night: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = night ? "#5a5048" : "#e8dccb";
  ctx.fillRect(0, 0, 128, 128);
  for (let row = 0; row < 8; row += 1) {
    for (let col = -1; col < 5; col += 1) {
      const x = col * 32 + (row % 2) * 16;
      const shade = 0.85 + Math.random() * 0.25;
      const r = Math.round((night ? 130 : 196) * shade);
      const g = Math.round((night ? 80 : 96) * shade);
      const b = Math.round((night ? 66 : 74) * shade);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x + 1, row * 16 + 1, 30, 14);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function waterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 128, 128);
  gradient.addColorStop(0, "#2a9aff");
  gradient.addColorStop(1, "#1a6ad8");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i += 1) {
    const x = Math.random() * 128;
    const y = Math.random() * 128;
    ctx.beginPath();
    ctx.arc(x, y, 6 + Math.random() * 10, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function skyTexture(night: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, night ? "#050a20" : "#5fb2ff");
  gradient.addColorStop(0.6, night ? "#14204a" : "#a8dcff");
  gradient.addColorStop(1, night ? "#2a2850" : "#e8f6ff");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function arrowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  for (const y of [20, 84]) {
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(60, y + 22);
    ctx.lineTo(20, y + 44);
    ctx.lineTo(34, y + 22);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(84, y - 20 + 20);
    ctx.lineTo(124, y + 22);
    ctx.lineTo(84, y + 44);
    ctx.lineTo(98, y + 22);
    ctx.closePath();
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function shape(outline: P[], holes: P[][] = []): THREE.Shape {
  const s = new THREE.Shape(outline.map((p) => new THREE.Vector2(p.x, p.y)));
  for (const hole of holes) s.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p.x, p.y))));
  return s;
}

/** A flat shape lying on the course at height y. */
function flat(outline: P[], material: THREE.Material, y: number, holes: P[][] = [], depth = 0): THREE.Mesh {
  const geometry = depth > 0 ? new THREE.ExtrudeGeometry(shape(outline, holes), { depth, bevelEnabled: false }) : new THREE.ShapeGeometry(shape(outline, holes));
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

/** How tall the grassy humps are drawn (the ball rides up over them). */
const HUMP_HEIGHT = 0.42;

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** The box round a hole: its outline, or its carpet squares for a built hole. */
export function holeBounds(hole: Hole): Bounds {
  const points = hole.outline.length ? hole.outline : (hole.cells ?? []).flatMap((cell) => [cell, { x: cell.x + 1, y: cell.y + 1 }]);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

export class GolfScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 300);
  private course = new THREE.Group();
  private ball: THREE.Mesh;
  private shadow: THREE.Mesh;
  private aim: THREE.Mesh;
  private flag: THREE.Group;
  private bars: THREE.Mesh[] = [];
  private waters: THREE.MeshStandardMaterial[] = [];
  private bridges: THREE.Group[] = [];
  private boosts: THREE.Texture[] = [];
  private hole: Hole | null = null;
  private look: GolfLook;
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private clock = 0;
  private sun: THREE.DirectionalLight;

  constructor(canvas: HTMLCanvasElement, look: GolfLook) {
    this.look = look;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const night = look === "night";
    this.scene.background = skyTexture(night);
    this.scene.add(new THREE.HemisphereLight(night ? "#6a78ff" : "#ffffff", night ? "#101828" : "#4a7a3a", night ? 0.9 : 1.3));
    this.sun = new THREE.DirectionalLight(night ? "#c8d0ff" : "#fff2d6", night ? 1.0 : 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);
    if (night) {
      // Floodlights over the course.
      for (const x of [-2, 20]) {
        const lamp = new THREE.PointLight("#ffe6b0", 60, 40, 1.6);
        lamp.position.set(x, 8, 2);
        this.scene.add(lamp);
      }
    }
    this.scene.add(this.course);

    // A golf ball with little dimples (a speckled bump map).
    const dimples = document.createElement("canvas");
    dimples.width = dimples.height = 64;
    const dctx = dimples.getContext("2d")!;
    dctx.fillStyle = "#ffffff";
    dctx.fillRect(0, 0, 64, 64);
    dctx.fillStyle = "#9a9a9a";
    for (let y = 0; y < 64; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < 64; x += 6) dctx.fillRect(x, y, 3, 3);
    const bump = new THREE.CanvasTexture(dimples);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    bump.repeat.set(3, 2);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.3, bumpMap: bump, bumpScale: 0.6 }));
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    const blob = document.createElement("canvas");
    blob.width = 64;
    blob.height = 64;
    const bctx = blob.getContext("2d")!;
    const gradient = bctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(0,0,0,0.5)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    bctx.fillStyle = gradient;
    bctx.fillRect(0, 0, 64, 64);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blob), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.scene.add(this.shadow);

    const aimGeometry = new THREE.PlaneGeometry(1, 0.12);
    aimGeometry.translate(0.5, 0, 0);
    aimGeometry.rotateX(-Math.PI / 2);
    this.aim = new THREE.Mesh(aimGeometry, new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, depthWrite: false }));
    this.aim.visible = false;
    this.scene.add(this.aim);

    this.flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), new THREE.MeshStandardMaterial({ color: "#f4f4f4", metalness: 0.4, roughness: 0.3 }));
    pole.position.y = 1.1;
    pole.castShadow = true;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5, 8, 1), new THREE.MeshStandardMaterial({ color: "#ff3048", side: THREE.DoubleSide, roughness: 0.6 }));
    cloth.geometry.translate(0.4, 0, 0);
    cloth.position.y = 1.95;
    cloth.name = "cloth";
    cloth.castShadow = true;
    this.flag.add(pole, cloth);
    this.scene.add(this.flag);
  }

  setHole(hole: Hole) {
    this.hole = hole;
    for (const child of [...this.course.children]) {
      this.course.remove(child);
      child.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose?.();
      });
    }
    this.bars = [];
    this.waters = [];
    this.bridges = [];
    this.boosts = [];
    const night = this.look === "night";
    const bounds = holeBounds(hole);
    // Lawn all round.
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ map: carpetTexture(night ? "#1d4a2a" : "#5fae4a"), roughness: 1 }));
    (lawn.material as THREE.MeshStandardMaterial).map!.repeat.set(20, 20);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = -0.2;
    lawn.receiveShadow = true;
    this.course.add(lawn);
    // The playing carpet, with the islands cut out (or, for a built hole, one square per carpet square).
    const carpet = new THREE.MeshStandardMaterial({ map: carpetTexture(night ? "#1f8a4a" : "#2fbf5a"), roughness: 0.92 });
    if (hole.cells?.length) {
      const squares = hole.cells.map((cell) => {
        const geometry = new THREE.BoxGeometry(1, 0.2, 1);
        geometry.translate(cell.x + 0.5, -0.1, -(cell.y + 0.5));
        return geometry;
      });
      const merged = new THREE.Mesh(mergeGeometries(squares), carpet);
      merged.receiveShadow = true;
      squares.forEach((geometry) => geometry.dispose());
      // Box UVs are per face; use world-space carpet so the texture runs across squares.
      const uv = merged.geometry.attributes.uv;
      const position = merged.geometry.attributes.position;
      for (let i = 0; i < uv.count; i += 1) uv.setXY(i, position.getX(i), -position.getZ(i));
      this.course.add(merged);
    } else this.course.add(flat(hole.outline, carpet, -0.2, hole.islands, 0.2));
    this.decorate(hole, bounds, night);
    for (const slope of hole.slopes) {
      const texture = arrowTexture();
      texture.center.set(0.5, 0.5);
      texture.rotation = Math.atan2(slope.push.y, slope.push.x);
      texture.repeat.set(0.5, 0.5);
      const overlay = flat(slope.outline, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }), 0.005);
      this.course.add(overlay);
      const tint = flat(slope.outline, new THREE.MeshStandardMaterial({ color: "#0a6a2a", transparent: true, opacity: 0.25, depthWrite: false }), 0.004);
      this.course.add(tint);
    }
    const sandMaterial = new THREE.MeshStandardMaterial({ map: carpetTexture("#ecd6a2"), roughness: 1 });
    for (const patch of hole.sand) this.course.add(flat(patch, sandMaterial, 0.006));
    const ripples = waterTexture();
    ripples.repeat.set(0.35, 0.35);
    const waterMaterial = new THREE.MeshStandardMaterial({ map: ripples, roughness: 0.05, metalness: 0.25, emissive: "#0a3a7a", emissiveIntensity: 0.3, transparent: true, opacity: 0.94 });
    this.waters.push(waterMaterial);
    for (const pond of hole.water) this.course.add(flat(pond, waterMaterial, 0.007));
    // Boost pads: bright arrows that slide along.
    for (const boost of hole.boosts ?? []) {
      const texture = arrowTexture();
      texture.center.set(0.5, 0.5);
      texture.rotation = Math.atan2(boost.push.y, boost.push.x);
      texture.repeat.set(0.6, 0.6);
      this.boosts.push(texture);
      this.course.add(flat(boost.outline, new THREE.MeshBasicMaterial({ color: "#ffe23f", map: texture, transparent: true, depthWrite: false }), 0.008));
      this.course.add(flat(boost.outline, new THREE.MeshStandardMaterial({ color: "#ff8a1f", emissive: "#ff5a00", emissiveIntensity: 0.4, transparent: true, opacity: 0.35, depthWrite: false }), 0.0075));
    }
    // Dips (dark hollows) and humps (grassy mounds).
    for (const bowl of hole.bowls ?? []) {
      if (bowl.strength > 0) {
        const hollow = document.createElement("canvas");
        hollow.width = hollow.height = 128;
        const hctx = hollow.getContext("2d")!;
        const gradient = hctx.createRadialGradient(64, 64, 4, 64, 64, 64);
        gradient.addColorStop(0, "rgba(0,40,10,0.55)");
        gradient.addColorStop(0.7, "rgba(0,40,10,0.2)");
        gradient.addColorStop(1, "rgba(0,40,10,0)");
        hctx.fillStyle = gradient;
        hctx.fillRect(0, 0, 128, 128);
        const dip = new THREE.Mesh(new THREE.CircleGeometry(bowl.r, 48), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hollow), transparent: true, depthWrite: false }));
        dip.rotation.x = -Math.PI / 2;
        dip.position.set(bowl.x, 0.009, -bowl.y);
        this.course.add(dip);
      } else {
        const mound = new THREE.Mesh(new THREE.SphereGeometry(bowl.r, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: carpetTexture(night ? "#38b062" : "#7ee05a"), roughness: 0.75 }));
        mound.scale.y = HUMP_HEIGHT / bowl.r;
        mound.position.set(bowl.x, 0, -bowl.y);
        mound.receiveShadow = true;
        mound.castShadow = true;
        this.course.add(mound);
      }
    }
    // Pipes: a green pipe mouth where the ball goes in and another where it comes out.
    for (const tunnel of hole.tunnels ?? []) {
      for (const [end, into] of [[tunnel.from, true], [tunnel.to, false]] as const) {
        const pit = new THREE.Mesh(new THREE.CircleGeometry(tunnel.r, 32), this.dark());
        pit.rotation.x = -Math.PI / 2;
        pit.position.set(end.x, 0.01, -end.y);
        const lip = new THREE.Mesh(new THREE.TorusGeometry(tunnel.r, 0.09, 12, 32), new THREE.MeshStandardMaterial({ color: into ? "#2fbf4a" : "#2f9fff", roughness: 0.35, metalness: 0.1 }));
        lip.rotation.x = Math.PI / 2;
        lip.position.set(end.x, 0.06, -end.y);
        lip.castShadow = true;
        this.course.add(pit, lip);
      }
    }
    // Wooden rails round the edge, and raised brick blocks for the islands.
    const grain = woodTexture(night ? "#6a4428" : "#b07a44");
    grain.repeat.set(0.25, 1);
    const wood = new THREE.MeshStandardMaterial({ map: grain, roughness: 0.65 });
    const cap = new THREE.MeshStandardMaterial({ color: "#f4ece0", roughness: 0.45 });
    const edges = (outline: P[], outward: boolean) => {
      // Work out which way round the outline goes so the rail sits outside the play area.
      let area = 0;
      for (let i = 0; i < outline.length; i += 1) {
        const a = outline[i];
        const b = outline[(i + 1) % outline.length];
        area += a.x * b.y - b.x * a.y;
      }
      const sign = area > 0 ? 1 : -1;
      for (let i = 0; i < outline.length; i += 1) {
        const a = outline[i];
        const b = outline[(i + 1) % outline.length];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const nx = ((b.y - a.y) / length) * sign * (outward ? 1 : -1);
        const ny = (-(b.x - a.x) / length) * sign * (outward ? 1 : -1);
        const mid = { x: (a.x + b.x) / 2 + nx * 0.12, y: (a.y + b.y) / 2 + ny * 0.12 };
        for (const [material, height, thick, lift] of [[wood, 0.34, 0.24, 0], [cap, 0.05, 0.3, 0.34]] as const) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(length + 0.3, height, thick), material);
          rail.position.set(mid.x, lift + height / 2, -mid.y);
          rail.rotation.y = Math.atan2(b.y - a.y, b.x - a.x);
          rail.castShadow = true;
          rail.receiveShadow = true;
          this.course.add(rail);
        }
      }
    };
    if (hole.outline.length) edges(hole.outline, true);
    // A built hole's walls: a rail along each, set on whichever side isn't carpet.
    if (hole.extraWalls?.length) {
      const open = new Set((hole.cells ?? []).map((cell) => `${cell.x},${cell.y}`));
      const isOpen = (x: number, y: number) => open.has(`${Math.floor(x)},${Math.floor(y)}`);
      for (const [a, b] of hole.extraWalls) {
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const nx = (b.y - a.y) / length;
        const ny = -(b.x - a.x) / length;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        // Sample just off the middle of the wall to see which side is carpet.
        const side = isOpen(mid.x + nx * 0.3 + (b.x - a.x) * 0.001, mid.y + ny * 0.3) ? -1 : 1;
        const at = { x: mid.x + nx * 0.12 * side, y: mid.y + ny * 0.12 * side };
        for (const [material, height, thick, lift] of [[wood, 0.34, 0.24, 0], [cap, 0.05, 0.3, 0.34]] as const) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(length + 0.24, height, thick), material);
          rail.position.set(at.x, lift + height / 2, -at.y);
          rail.rotation.y = Math.atan2(b.y - a.y, b.x - a.x);
          rail.castShadow = true;
          rail.receiveShadow = true;
          this.course.add(rail);
        }
      }
    }
    const bricks = brickTexture(night);
    bricks.repeat.set(0.5, 0.5);
    const brickMaterial = new THREE.MeshStandardMaterial({ map: bricks, roughness: 0.85 });
    const topMaterial = new THREE.MeshStandardMaterial({ color: night ? "#8a8070" : "#f0e8da", roughness: 0.6 });
    for (const island of [...hole.islands, ...(hole.blocks ?? [])]) {
      const block = flat(island, brickMaterial, 0, [], 0.38);
      block.castShadow = true;
      this.course.add(block);
      const top = flat(island, topMaterial, 0.381);
      this.course.add(top);
    }
    // The drawbridge: wooden planks with little rails, sliding over the water.
    for (const bridge of hole.bridges ?? []) {
      const group = new THREE.Group();
      const planks = woodTexture("#9a6a3a");
      planks.repeat.set(0.3, 0.3);
      group.add(flat(bridge.outline, new THREE.MeshStandardMaterial({ map: planks, roughness: 0.7 }), 0.02, [], 0.04));
      const xs = bridge.outline.map((point) => point.x);
      const ys = bridge.outline.map((point) => point.y);
      for (const y of [Math.min(...ys), Math.max(...ys)]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(Math.max(...xs) - Math.min(...xs), 0.12, 0.06), new THREE.MeshStandardMaterial({ color: "#6a4422" }));
        rail.position.set((Math.min(...xs) + Math.max(...xs)) / 2, 0.14, -y);
        group.add(rail);
      }
      group.traverse((object) => (object.castShadow = true));
      this.course.add(group);
      this.bridges.push(group);
    }
    for (const bumper of hole.bumpers) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(bumper.r, bumper.r, 0.4, 32), new THREE.MeshStandardMaterial({ color: "#ff4d5e", roughness: 0.3, emissive: "#801020", emissiveIntensity: 0.3 }));
      post.position.set(bumper.x, 0.2, -bumper.y);
      post.castShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(bumper.r, 0.06, 8, 32), new THREE.MeshStandardMaterial({ color: "#ffffff" }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(bumper.x, 0.4, -bumper.y);
      this.course.add(post, ring);
    }
    // The windmill: a little tower at the hub, with sails that are the turning bars.
    for (const spinner of hole.spinners) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 1.4, 12), new THREE.MeshStandardMaterial({ color: "#f4efe6", roughness: 0.6 }));
      tower.position.set(spinner.x, 0.7, -spinner.y);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.5, 12), new THREE.MeshStandardMaterial({ color: "#c8344a" }));
      roof.position.set(spinner.x, 1.65, -spinner.y);
      tower.castShadow = roof.castShadow = true;
      this.course.add(tower, roof);
    }
    const barMaterial = new THREE.MeshStandardMaterial({ color: "#8a5a32", roughness: 0.6 });
    for (const bar of movingBars(hole, 0)) {
      const length = Math.hypot(bar.b.x - bar.a.x, bar.b.y - bar.a.y);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.3, 0.16), barMaterial);
      mesh.scale.x = length;
      mesh.castShadow = true;
      this.course.add(mesh);
      this.bars.push(mesh);
    }
    // The cup and the tee mat.
    const cup = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 32), new THREE.MeshBasicMaterial({ color: "#050505" }));
    cup.rotation.x = -Math.PI / 2;
    cup.position.set(hole.cup.x, 0.008, -hole.cup.y);
    const rim = new THREE.Mesh(new THREE.RingGeometry(CUP_R, CUP_R + 0.05, 32), new THREE.MeshStandardMaterial({ color: "#ffffff" }));
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(hole.cup.x, 0.009, -hole.cup.y);
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ color: "#1f6a3a" }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(hole.tee.x, 0.006, -hole.tee.y);
    this.course.add(cup, rim, mat);
    this.flag.position.copy(wx(hole.cup));

    // Frame the camera on the whole hole.
    const centre = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
    this.camera.userData = { centre, size: Math.max(bounds.maxX - bounds.minX, (bounds.maxY - bounds.minY) * 1.7) };
    this.placeCamera();
    this.sun.position.set(centre.x - 6, 18, -centre.y + 10);
    this.sun.target.position.set(centre.x, 0, -centre.y);
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  private darkMaterial: THREE.Material | null = null;
  private dark(): THREE.Material {
    return (this.darkMaterial ??= new THREE.MeshBasicMaterial({ color: "#050505" }));
  }

  /** Flower beds, bushes, trees and rocks round the course, and lamp posts at night. */
  private decorate(hole: Hole, bounds: Bounds, night: boolean) {
    const random = seeded(hole.name + hole.tee.x + hole.cup.y);
    const margin = 1.2;
    const spots: P[] = [];
    const width = bounds.maxX - bounds.minX;
    const height = bounds.maxY - bounds.minY;
    for (let i = 0; i < 46; i += 1) {
      // Anywhere in a band round the course, not on it.
      const edge = random();
      const out = margin + random() * 5;
      let x: number;
      let y: number;
      if (edge < 0.35) {
        x = bounds.minX - 3 + random() * (width + 6);
        y = bounds.maxY + out;
      } else if (edge < 0.55) {
        x = bounds.minX - 3 + random() * (width + 6);
        y = bounds.minY - out;
      } else if (edge < 0.78) {
        x = bounds.minX - out;
        y = bounds.minY - 2 + random() * (height + 4);
      } else {
        x = bounds.maxX + out;
        y = bounds.minY - 2 + random() * (height + 4);
      }
      if (spots.some((spot) => Math.hypot(spot.x - x, spot.y - y) < 1)) continue;
      spots.push({ x, y });
      const kind = random();
      const group = new THREE.Group();
      group.position.set(x, -0.2, -y);
      if (kind < 0.3) {
        // A round bush.
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + random() * 0.35, 1), new THREE.MeshStandardMaterial({ color: night ? "#1f5a2a" : ["#3f9a3a", "#4fae44", "#2f8a34"][Math.floor(random() * 3)], roughness: 0.9, flatShading: true }));
        bush.position.y = 0.35;
        group.add(bush);
      } else if (kind < 0.55) {
        // A tree: trunk and two cones.
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.8, 8), new THREE.MeshStandardMaterial({ color: "#6a4428" }));
        trunk.position.y = 0.4;
        group.add(trunk);
        const leaves = new THREE.MeshStandardMaterial({ color: night ? "#174a24" : "#2f8a3a", roughness: 0.8, flatShading: true });
        for (const [y, r] of [[1.0, 0.75], [1.55, 0.55]]) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(r, 0.9, 8), leaves);
          cone.position.y = y;
          group.add(cone);
        }
        group.scale.setScalar(0.9 + random() * 0.6);
      } else if (kind < 0.85) {
        // A little flower bed: soil with coloured blooms.
        const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.12, 14), new THREE.MeshStandardMaterial({ color: "#5a3a22", roughness: 1 }));
        soil.position.y = 0.06;
        group.add(soil);
        const colours = ["#ff4f7a", "#ffd23f", "#ffffff", "#b05aff", "#ff8a1f"];
        for (let f = 0; f < 7; f += 1) {
          const a = random() * Math.PI * 2;
          const d = random() * 0.42;
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 4), new THREE.MeshStandardMaterial({ color: "#2f8a3a" }));
          stem.position.set(Math.cos(a) * d, 0.22, Math.sin(a) * d);
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: colours[Math.floor(random() * colours.length)], roughness: 0.6 }));
          bloom.position.set(Math.cos(a) * d, 0.34, Math.sin(a) * d);
          group.add(stem, bloom);
        }
      } else {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + random() * 0.3, 0), new THREE.MeshStandardMaterial({ color: night ? "#5a5a66" : "#9a9aa6", roughness: 0.9, flatShading: true }));
        rock.position.y = 0.15;
        rock.rotation.set(random(), random(), random());
        group.add(rock);
      }
      group.traverse((object) => (object.castShadow = true));
      this.course.add(group);
    }
    if (night) {
      // Lamp posts at the corners, with glowing globes.
      for (const [x, y] of [[bounds.minX - 1, bounds.minY - 1], [bounds.maxX + 1, bounds.minY - 1], [bounds.minX - 1, bounds.maxY + 1], [bounds.maxX + 1, bounds.maxY + 1]]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 8), new THREE.MeshStandardMaterial({ color: "#2a2a30", metalness: 0.6, roughness: 0.4 }));
        post.position.set(x, 1.0, -y);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 10), new THREE.MeshStandardMaterial({ color: "#fff1c0", emissive: "#ffd880", emissiveIntensity: 2.5 }));
        globe.position.set(x, 2.3, -y);
        const glow = new THREE.PointLight("#ffe0a0", 8, 9, 1.8);
        glow.position.set(x, 2.2, -y);
        this.course.add(post, globe, glow);
      }
    }
  }

  private placeCamera() {
    const { centre, size } = this.camera.userData as { centre: P; size: number };
    if (!centre) return;
    const aspect = this.camera.aspect || 1.6;
    const distance = (size / Math.min(aspect, 2)) * 1.45 + 4;
    this.camera.position.set(centre.x, distance * 0.82, -centre.y + distance * 0.62);
    this.camera.lookAt(centre.x, 0, -centre.y + 0.4);
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.placeCamera();
  }

  /** Where a point on the screen (in -1..1 coordinates) lands on the course. */
  pick(nx: number, ny: number): P | null {
    this.raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const point = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.ground, point)) return null;
    return { x: point.x, y: -point.z };
  }

  render(state: GolfState, dt: number, aim: { angle: number; power: number } | null) {
    this.clock += dt;
    const hole = this.hole;
    if (!hole) return;
    const sinking = state.sunk;
    // The ball rides up over a hump.
    let lift = 0;
    for (const bowl of hole.bowls ?? []) {
      if (bowl.strength >= 0) continue;
      const d = Math.hypot(state.ball.x - bowl.x, state.ball.y - bowl.y) / bowl.r;
      if (d < 1) lift = Math.max(lift, HUMP_HEIGHT * Math.sqrt(1 - d * d));
    }
    this.ball.position.set(state.ball.x, sinking ? -0.15 : BALL_R + lift, -state.ball.y);
    this.ball.rotation.x -= (state.ball.vy * dt) / BALL_R;
    this.ball.rotation.z -= (state.ball.vx * dt) / BALL_R;
    this.shadow.position.set(state.ball.x + 0.08, 0.01, -state.ball.y + 0.05);
    this.shadow.visible = !sinking;
    movingBars(hole, state.time).forEach((bar, i) => {
      const mesh = this.bars[i];
      if (!mesh) return;
      mesh.position.set((bar.a.x + bar.b.x) / 2, 0.15, -(bar.a.y + bar.b.y) / 2);
      mesh.rotation.y = Math.atan2(bar.b.y - bar.a.y, bar.b.x - bar.a.x);
    });
    for (const water of this.waters) {
      water.emissiveIntensity = 0.25 + Math.sin(this.clock * 2) * 0.08;
      if (water.map) water.map.offset.set(this.clock * 0.03, this.clock * 0.02);
    }
    for (const texture of this.boosts) texture.offset.x = -this.clock * 0.8;
    (hole.bridges ?? []).forEach((bridge, i) => {
      const offset = bridgeOffset(bridge, state.time);
      this.bridges[i]?.position.set(offset.x, 0, -offset.y);
    });
    const cloth = this.flag.getObjectByName("cloth") as THREE.Mesh;
    cloth.rotation.y = Math.sin(this.clock * 2.2) * 0.25;
    // Lift the flag out when the ball is close, as a caddie would.
    const near = Math.hypot(state.ball.x - hole.cup.x, state.ball.y - hole.cup.y) < 1.2 && state.moving;
    this.flag.position.y += ((near ? 1.2 : 0) - this.flag.position.y) * Math.min(1, dt * 6);
    if (aim && !state.moving && !state.sunk) {
      this.aim.visible = true;
      this.aim.position.set(state.ball.x, 0.02, -state.ball.y);
      this.aim.rotation.y = aim.angle;
      this.aim.scale.set(0.6 + aim.power * 5, 1, 1);
      (this.aim.material as THREE.MeshBasicMaterial).color.setHSL((1 - aim.power) * 0.33, 0.9, 0.55);
    } else this.aim.visible = false;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose?.();
    });
    this.renderer.dispose();
  }
}
