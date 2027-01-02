import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GALAXY_PALETTES, paintApron, paintGalaxy, paintPlanet, paintShadow, paintTargetFace, type LookId, type Palette } from "./art";
import { MONSTER_PALETTES, SHARK_PALETTES, paintCap, paintCreature, paintMonster, paintShark } from "./art-tables";
import { holeAt, moverX, plungerTop, postUp, rampPoint, since, type Game, type GameEvent } from "./engine";
import { ARCH, BALL_RADIUS, FIELD_RIGHT, LANE_X, ORBIT_CURVE, PLUNGER_REST, TABLE_LENGTH, TABLE_WIDTH } from "./tables/common";
import { CATCH_ORB } from "./tables/monster";
import type { Point, TableDef, WallStyle } from "./tables/types";

export function paletteFor(table: TableDef, look: LookId): Palette {
  return (table.id === "monster" ? MONSTER_PALETTES : table.id === "shark" ? SHARK_PALETTES : GALAXY_PALETTES)[look];
}

const APRON_RULES: Record<string, string> = {
  galaxy: "3 BALLS PER GAME  ·  SINK THE BLACK HOLE TO LOCK  ·  2 LOCKS START MULTIBALL",
  monster: "SEARCH  ·  BATTLE WITH THE RAMPS  ·  CATCH IN THE ORB  ·  3 CATCHES START MULTIBALL  ·  ZAP SAVER KICKS BACK",
  shark: "HOOK THE SHARK  ·  SHOOT ITS MOUTH FOR MULTIBALL  ·  ORBIT LIGHTS THE WHIRLPOOL  ·  3 MISSIONS START THE HUNT",
};

/**
 * Pinball Galaxy in 3D. The table is built from the same list of walls and
 * parts that the physics uses, then dressed up: a glossy painted playfield,
 * chrome rails and a mirror-chrome ball, glowing lamps set into the
 * playfield, pop bumpers that flash, a swirling black hole and a soft glow
 * (bloom) round everything bright. Quality drops by itself on slower Macs.
 */

export type Quality = 0 | 1 | 2 | 3;

/** Table units to 3D space: the table is centred on the origin, the far end away from the camera. */
const wx = (x: number) => x - TABLE_WIDTH / 2;
const wz = (y: number) => TABLE_LENGTH / 2 - y;
const MAX_BALLS = 4;
const TRAIL = 7;

interface Lamp {
  id: string;
  material: THREE.MeshBasicMaterial;
  halo: THREE.MeshBasicMaterial;
  colour: THREE.Color;
  order: number;
}

interface BumperParts {
  body: THREE.MeshStandardMaterial;
  ring: THREE.MeshBasicMaterial;
  skirt: THREE.Mesh;
  light: THREE.PointLight;
  colour: THREE.Color;
}

interface SharkParts {
  group: THREE.Group;
  jaw: THREE.Group;
}

export class PinballScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(33, 1, 0.5, 200);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private environment: THREE.Texture | null = null;
  private palette: Palette;
  private table: TableDef;
  private quality: Quality = 2;
  private floatTargets: boolean;
  private key: THREE.DirectionalLight;
  private textures: THREE.Texture[] = [];
  private materials: THREE.Material[] = [];

  private balls: THREE.Mesh[] = [];
  private ballMaterial!: THREE.MeshStandardMaterial;
  private shadows: THREE.Mesh[] = [];
  private trails: THREE.Mesh[][] = [];
  private history = new Map<number, Array<{ x: number; y: number; t: number }>>();
  /** Real reflections in the chrome ball: a tiny six-sided camera that sees the table from the ball. */
  private cubeCamera: THREE.CubeCamera | null = null;
  private cubeTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeFrame = 0;
  private flippers: THREE.Group[] = [];
  private bumpers: BumperParts[] = [];
  private slings: Array<{ plate: THREE.MeshStandardMaterial; light: THREE.PointLight }> = [];
  private targets: THREE.Mesh[][] = [];
  private targetDrop: number[][] = [];
  private standups: THREE.Mesh[] = [];
  private spinners: THREE.Group[] = [];
  private holes: Array<{ id: string; material: THREE.ShaderMaterial }> = [];
  private centerPost: THREE.Group | null = null;
  private postRise = 0;
  private discs: THREE.Mesh[] = [];
  private shark: SharkParts | null = null;
  private orb: THREE.Group | null = null;
  private plunger: THREE.Group;
  private spring: THREE.Mesh;
  private lamps: Lamp[] = [];
  private neon: THREE.MeshBasicMaterial;

  private clock = 0;
  private shake = 0;
  private showUntil = 0;
  private width = 1;
  private height = 1;

  constructor(canvas: HTMLCanvasElement, table: TableDef, look: LookId) {
    this.table = table;
    this.palette = paletteFor(table, look);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const extensions = this.renderer.extensions;
    this.floatTargets = extensions.has("EXT_color_buffer_float") || extensions.has("EXT_color_buffer_half_float");

    this.scene.background = new THREE.Color(this.palette.background);
    this.environment = this.floatTargets ? spaceEnvironment(this.renderer, this.palette) : null;
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 0.7;

    // Light: a soft room glow, a main light from above the player's head, warm bulbs along the sides like
    // a real machine's lighting, and coloured fill.
    this.scene.add(new THREE.HemisphereLight("#b0a8ff", "#140a26", this.environment ? 0.35 : 0.9));
    this.key = new THREE.DirectionalLight("#fff6ea", 1.5);
    this.key.position.set(-3, 22, 9);
    this.key.target.position.set(0, 0, -1);
    Object.assign(this.key.shadow.camera, { left: -8, right: 8, top: 13, bottom: -13, near: 5, far: 45 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.scene.add(this.key, this.key.target);
    const fillA = new THREE.PointLight(this.palette.clouds[0], 10, 16, 2);
    fillA.position.set(-2.5, 7, -5);
    const fillB = new THREE.PointLight(this.palette.clouds[1], 10, 16, 2);
    fillB.position.set(2.5, 7, 3);
    this.scene.add(fillA, fillB);
    for (const [x, y] of [[0.5, 4], [9, 4], [0.5, 13], [8.8, 13]]) {
      const bulb = new THREE.PointLight("#ffcf8a", 2, 4, 2);
      bulb.position.set(wx(x), 0.7, wz(y));
      this.scene.add(bulb);
    }

    this.neon = this.basic(new THREE.Color(this.palette.neon).multiplyScalar(1.5));
    this.buildCabinet(look);
    this.buildWalls();
    this.buildPosts();
    this.buildSlings();
    this.buildBumpers();
    this.buildTargets();
    this.buildSpinners();
    this.buildHoles();
    this.buildSpecials();
    this.buildRamps();
    this.buildDiscs();
    this.buildToys();
    this.buildRollovers();
    this.buildLamps();
    this.buildFlippers();
    const plunger = this.buildPlunger();
    this.plunger = plunger.group;
    this.spring = plunger.spring;
    this.buildBalls();

    this.setupComposer();
    this.setQuality(2, true);
  }

  // ---------- Setup helpers ----------

  private basic(colour: THREE.ColorRepresentation, options: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
    const material = new THREE.MeshBasicMaterial({ color: colour, toneMapped: false, ...options });
    this.materials.push(material);
    return material;
  }

  private standard(options: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial(options);
    this.materials.push(material);
    return material;
  }

  private texture(canvas: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
    const texture = new THREE.CanvasTexture(canvas);
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures.push(texture);
    return texture;
  }

  private chromeMaterial: THREE.MeshStandardMaterial | null = null;
  private chrome(): THREE.MeshStandardMaterial {
    if (!this.chromeMaterial) this.chromeMaterial = this.standard({ color: "#e8ecf5", metalness: 1, roughness: this.environment ? 0.16 : 0.35 });
    return this.chromeMaterial;
  }

  private add<T extends THREE.Object3D>(object: T, shadows = true): T {
    if (shadows) object.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) child.castShadow = true;
    });
    this.scene.add(object);
    return object;
  }

  private setupComposer() {
    if (!this.floatTargets) return;
    // Smooth edges inside the glow effect's pictures too (the plain screen gets them from the browser).
    const target = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.45, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  // ---------- Building the table ----------

  private buildCabinet(look: LookId) {
    // The playfield: painted art under a glossy clear coat that reflects the lights.
    const canvas = this.table.id === "monster" ? paintMonster(look) : this.table.id === "shark" ? paintShark(look) : paintGalaxy(look);
    const art = this.texture(canvas);
    const playfield = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE_WIDTH, TABLE_LENGTH),
      new THREE.MeshPhysicalMaterial({ map: art, roughness: 0.62, metalness: 0, clearcoat: this.environment ? 0.5 : 0, clearcoatRoughness: 0.18, envMapIntensity: 0.35 }),
    );
    this.materials.push(playfield.material as THREE.Material);
    playfield.rotation.x = -Math.PI / 2;
    playfield.receiveShadow = true;
    this.scene.add(playfield);

    // Real machines have wooden walls inside the cabinet, topped with metal.
    const woodTexture = this.texture(paintWood());
    woodTexture.wrapS = woodTexture.wrapT = THREE.RepeatWrapping;
    const wood = this.standard({ map: woodTexture, color: "#6a3e22", roughness: 0.6, metalness: 0 });
    const arch: Point[] = [];
    for (let i = 0; i <= 48; i += 1) {
      const a = (i / 48) * Math.PI;
      arch.push({ x: ARCH.x + Math.cos(a) * ARCH.r, y: ARCH.y + Math.sin(a) * ARCH.r });
    }
    const top = [{ x: -0.35, y: ARCH.y }, ...arch.slice().reverse(), { x: TABLE_WIDTH + 0.35, y: ARCH.y }, { x: TABLE_WIDTH + 0.35, y: TABLE_LENGTH + 0.6 }, { x: -0.35, y: TABLE_LENGTH + 0.6 }];
    this.addBlock(top, 1.15, this.standard({ color: "#15102a", roughness: 0.5, metalness: 0.15 }));
    const curve: Point[] = [{ x: -0.35, y: 10.2 }, { x: 0, y: 9.8 }];
    for (let i = 1; i <= 12; i += 1) {
      const a = ((180 + (92 * i) / 12) * Math.PI) / 180;
      curve.push({ x: ORBIT_CURVE.x + Math.cos(a) * ORBIT_CURVE.r, y: ORBIT_CURVE.y + Math.sin(a) * ORBIT_CURVE.r });
    }
    curve.push({ x: 0.95, y: 6.9 }, { x: 0, y: 6.5 }, { x: -0.35, y: 6.3 });
    this.addBlock(curve, 0.9, this.standard({ color: "#15102a", roughness: 0.5, metalness: 0.15 }));
    // The cabinet's side walls: wood, with a steel side rail along the top.
    for (const x of [-0.75, TABLE_WIDTH]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.4, TABLE_LENGTH + 2.6), wood);
      side.position.set(wx(x + 0.375), 0.7, wz(TABLE_LENGTH / 2) + 0.7);
      side.receiveShadow = true;
      this.add(side);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, TABLE_LENGTH + 2.6), this.standard({ color: "#9aa0ad", metalness: 0.9, roughness: 0.4 }));
      rail.position.set(side.position.x + (x < 0 ? 0.2 : -0.2), 1.45, side.position.z);
      this.scene.add(rail);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, TABLE_LENGTH + 0.4), this.neon);
      strip.position.set(wx(x < 0 ? -0.02 : TABLE_WIDTH + 0.02), 1.17, wz(TABLE_LENGTH / 2) - 0.2);
      this.scene.add(strip);
    }
    // The lockdown bar across the front, and the front wall.
    const bar = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 1.6, 0.3, 0.7), this.chrome());
    bar.position.set(0, 1.5, wz(-1.65));
    this.scene.add(bar);
    const front = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 1.5, 1.4, 0.6), wood);
    front.position.set(0, 0.7, wz(-1.25));
    this.scene.add(front);

    // The apron, with its printed rules card.
    const apronArt = this.texture(paintApron(this.table.name, APRON_RULES[this.table.id], this.palette));
    const apronTop = this.standard({ map: apronArt, roughness: 0.5, metalness: 0.1 });
    const apronSide = this.standard({ color: "#2a2550", roughness: 0.4, metalness: 0.5 });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(FIELD_RIGHT, 0.32, 1.9), [apronSide, apronSide, apronTop, apronSide, apronSide, apronSide]);
    apron.position.set(wx(FIELD_RIGHT / 2), 0.16, wz(0.22));
    apron.receiveShadow = true;
    this.scene.add(apron);

    // A dim room behind the machine.
    const stars = new THREE.BufferGeometry();
    const positions: number[] = [];
    for (let i = 0; i < 700; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 40;
      positions.push(Math.cos(a) * r, -10 + Math.random() * 60, -30 - Math.random() * 40);
    }
    stars.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const starMaterial = new THREE.PointsMaterial({ color: "#ffffff", size: 0.25, sizeAttenuation: true, transparent: true, opacity: 0.55 });
    this.materials.push(starMaterial);
    this.scene.add(new THREE.Points(stars, starMaterial));
  }

  /** A solid block with the given outline (table units), standing up from the playfield. */
  private addBlock(outline: Point[], height: number, material: THREE.Material) {
    const shape = new THREE.Shape(outline.map((point) => new THREE.Vector2(wx(point.x), -wz(point.y))));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private buildWalls() {
    const styles: Record<WallStyle, { height: number; thickness: number; material: THREE.Material; outward: boolean }> = {
      outer: { height: 1.15, thickness: 0.3, material: this.standard({ color: "#15102a", roughness: 0.5, metalness: 0.15 }), outward: true },
      rail: { height: 0.62, thickness: 0.09, material: this.chrome(), outward: false },
      gate: { height: 0.5, thickness: 0.035, material: this.chrome(), outward: false },
      guide: { height: 0.52, thickness: 0.08, material: this.chrome(), outward: false },
      laneGuide: { height: 0.46, thickness: 0.1, material: this.chrome(), outward: false },
    };
    const pieces: Record<WallStyle, THREE.BufferGeometry[]> = { outer: [], rail: [], gate: [], guide: [], laneGuide: [] };
    const caps: THREE.BufferGeometry[] = [];
    const plastics: THREE.BufferGeometry[] = [];
    for (const wall of this.table.walls) {
      const style = styles[wall.style];
      for (let i = 0; i + 1 < wall.points.length; i += 1) {
        const a = wall.points[i];
        const b = wall.points[i + 1];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const dx = (b.x - a.x) / length;
        const dy = (b.y - a.y) / length;
        const shift = style.outward ? style.thickness / 2 : 0;
        const cx = (a.x + b.x) / 2 + dy * shift;
        const cy = (a.y + b.y) / 2 - dx * shift;
        const box = new THREE.BoxGeometry(length + style.thickness * 0.9, style.height, style.thickness);
        box.rotateY(Math.atan2(dy, dx));
        box.translate(wx(cx), style.height / 2, wz(cy));
        pieces[wall.style].push(box);
        if (wall.style === "outer") {
          const cap = new THREE.BoxGeometry(length + 0.04, 0.05, 0.07);
          cap.rotateY(Math.atan2(dy, dx));
          cap.translate(wx((a.x + b.x) / 2 + dy * 0.035), style.height + 0.02, wz((a.y + b.y) / 2 - dx * 0.035));
          caps.push(cap);
        }
        if (wall.style === "guide") {
          // A see-through coloured plastic along the top of each guide, like a real machine's "plastics".
          const strip = new THREE.BoxGeometry(length + 0.05, 0.04, 0.22);
          strip.rotateY(Math.atan2(dy, dx));
          strip.translate(wx(cx), style.height + 0.02, wz(cy));
          plastics.push(strip);
        }
      }
    }
    for (const style of Object.keys(pieces) as WallStyle[]) {
      if (pieces[style].length === 0) continue;
      const mesh = new THREE.Mesh(mergeGeometries(pieces[style]), styles[style].material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      pieces[style].forEach((geometry) => geometry.dispose());
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(caps), this.neon));
    caps.forEach((geometry) => geometry.dispose());
    if (plastics.length > 0) {
      const plastic = this.standard({ color: this.palette.accent, emissive: this.palette.accent, emissiveIntensity: 0.35, transparent: true, opacity: 0.75, roughness: 0.15 });
      this.add(new THREE.Mesh(mergeGeometries(plastics), plastic));
      plastics.forEach((geometry) => geometry.dispose());
    }
  }

  /** The pop-up post between the flippers, if the table has one, and the kickback's kicker. */
  private buildSpecials() {
    const post = this.table.centerPost;
    if (post) {
      const group = new THREE.Group();
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(post.r * 0.55, post.r * 0.55, 0.6, 20), this.chrome());
      pin.position.y = 0.3;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(post.r - 0.05, 0.06, 10, 24), this.standard({ color: "#ff3048", roughness: 0.5, emissive: "#ff3048", emissiveIntensity: 0.4 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.22;
      group.add(pin, ring);
      group.position.set(wx(post.x), -0.62, wz(post.y));
      this.centerPost = this.add(group);
      // The slot it rises from.
      const slot = new THREE.Mesh(new THREE.CircleGeometry(post.r + 0.04, 24), this.basic("#050507"));
      slot.rotation.x = -Math.PI / 2;
      slot.position.set(wx(post.x), 0.006, wz(post.y));
      this.scene.add(slot);
    }
    for (const kick of this.table.kickbacks ?? []) {
      const at = this.table.rollovers.find((rollover) => rollover.id === kick.rollover);
      if (!at) continue;
      // A chrome kicker plate at the bottom of the outlane.
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.22), this.chrome());
      plate.position.set(wx(at.x), 0.05, wz(at.y - 0.75));
      this.add(plate);
    }
  }

  private buildPosts() {
    const rubber = this.standard({ color: "#15151c", roughness: 0.6 });
    const cap = this.standard({ color: this.palette.accent, roughness: 0.2, transparent: true, opacity: 0.9, emissive: this.palette.accent, emissiveIntensity: 0.25 });
    for (const post of this.table.posts) {
      if (post.rubber) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 16), this.chrome());
        pin.position.set(wx(post.x), 0.3, wz(post.y));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(post.r - 0.055, 0.055, 10, 24), rubber);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(wx(post.x), 0.22, wz(post.y));
        // A coloured plastic star post cap, as on real machines.
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 6), cap);
        top.position.set(wx(post.x), 0.62, wz(post.y));
        for (const mesh of [pin, ring, top]) this.add(mesh);
      } else {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(post.r, post.r, 0.46, 16), this.chrome());
        pin.position.set(wx(post.x), 0.23, wz(post.y));
        this.add(pin);
      }
    }
  }

  private buildSlings() {
    const rubber = this.standard({ color: "#f2f2f5", roughness: 0.55 });
    const body = this.standard({ color: "#d9d9e6", roughness: 0.35, metalness: 0.1 });
    for (const sling of this.table.slings) {
      const outline = [sling.top, sling.back, sling.foot];
      const shape = new THREE.Shape(inset(outline, 0.16).map((point) => new THREE.Vector2(wx(point.x), -wz(point.y))));
      const bodyGeometry = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
      bodyGeometry.rotateX(-Math.PI / 2);
      this.add(new THREE.Mesh(bodyGeometry, body));
      const band = inset(outline, 0.065);
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 0; i < band.length; i += 1) {
        const a = band[i];
        const b = band[(i + 1) % band.length];
        path.add(new THREE.LineCurve3(new THREE.Vector3(wx(a.x), 0.22, wz(a.y)), new THREE.Vector3(wx(b.x), 0.22, wz(b.y))));
      }
      this.add(new THREE.Mesh(new THREE.TubeGeometry(path, 60, 0.065, 8, true), rubber));
      const plateMaterial = this.standard({ color: this.palette.accent, emissive: this.palette.accent, emissiveIntensity: 0.25, transparent: true, opacity: 0.72, roughness: 0.2 });
      const plateShape = new THREE.Shape(inset(outline, -0.05).map((point) => new THREE.Vector2(wx(point.x), -wz(point.y))));
      const plateGeometry = new THREE.ExtrudeGeometry(plateShape, { depth: 0.04, bevelEnabled: false });
      plateGeometry.rotateX(-Math.PI / 2);
      const plate = new THREE.Mesh(plateGeometry, plateMaterial);
      plate.position.y = 0.46;
      this.scene.add(plate);
      const light = new THREE.PointLight(this.palette.accent, 0, 3.5, 2);
      const middle = centre(outline);
      light.position.set(wx(middle.x), 0.7, wz(middle.y));
      this.scene.add(light);
      this.slings.push({ plate: plateMaterial, light });
    }
  }

  private buildBumpers() {
    for (const bumper of this.table.bumpers) {
      const colour = new THREE.Color(bumper.colour);
      const group = new THREE.Group();
      group.position.set(wx(bumper.x), 0, wz(bumper.y));
      const base = new THREE.Mesh(new THREE.CylinderGeometry(bumper.r + 0.08, bumper.r + 0.1, 0.06, 32), this.standard({ color: "#101018", roughness: 0.5 }));
      base.position.y = 0.03;
      const ringMaterial = this.basic(colour.clone().multiplyScalar(1.5));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(bumper.r + 0.04, 0.035, 8, 40), ringMaterial);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.07;
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(bumper.r, bumper.r, 0.1, 32, 1, true), this.standard({ color: "#f4f4ff", roughness: 0.3, side: THREE.DoubleSide }));
      skirt.position.y = 0.13;
      const bodyMaterial = this.standard({ color: colour, emissive: colour, emissiveIntensity: 0.5, roughness: 0.25, transparent: true, opacity: 0.92 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(bumper.r * 0.82, bumper.r * 0.9, 0.34, 32), bodyMaterial);
      body.position.y = 0.34;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(bumper.r + 0.02, bumper.r + 0.02, 0.05, 32), this.chrome());
      rim.position.y = 0.53;
      const planets = ["mars", "neptune", "saturn"];
      const capTexture = this.texture(planets.includes(bumper.cap) ? paintPlanet(bumper.cap) : paintCap(bumper.cap, bumper.colour));
      const capTop = this.standard({ map: capTexture, emissive: "#ffffff", emissiveMap: capTexture, emissiveIntensity: 0.55, roughness: 0.2 });
      const capSide = this.standard({ color: "#ffffff", roughness: 0.2, transparent: true, opacity: 0.85 });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(bumper.r * 0.98, bumper.r * 0.98, 0.1, 40), [capSide, capTop, capSide]);
      cap.position.y = 0.6;
      group.add(base, ring, skirt, body, rim, cap);
      this.add(group);
      const light = new THREE.PointLight(colour, 0, 4.5, 2);
      light.position.set(wx(bumper.x), 1, wz(bumper.y));
      this.scene.add(light);
      this.bumpers.push({ body: bodyMaterial, ring: ringMaterial, skirt, light, colour });
    }
  }

  private buildTargets() {
    this.table.banks.forEach((bank) => {
      const face = this.standard({ map: this.texture(paintTargetFace(bank.colour, bank.symbol)), roughness: 0.35 });
      const side = this.standard({ color: bank.colour, roughness: 0.4 });
      const meshes = bank.targets.map((target) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, target.half * 2 - 0.04), [face, side, side, side, side, side]);
        const n = (target.normal * Math.PI) / 180;
        // Stand the target just behind its face, turned to look along its normal.
        mesh.position.set(wx(target.x - Math.cos(n) * 0.09), 0.26, wz(target.y - Math.sin(n) * 0.09));
        mesh.rotation.y = n;
        this.add(mesh);
        return mesh;
      });
      this.targets.push(meshes);
      this.targetDrop.push(meshes.map(() => 0));
    });
    for (const target of this.table.standups) {
      const face = this.standard({ map: this.texture(paintTargetFace(target.colour, target.symbol)), roughness: 0.35 });
      const side = this.standard({ color: "#f0f0ff", roughness: 0.4 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, target.half * 2 - 0.04), [face, side, side, side, side, side]);
      const n = (target.normal * Math.PI) / 180;
      mesh.position.set(wx(target.x - Math.cos(n) * 0.06), 0.25, wz(target.y - Math.sin(n) * 0.06));
      mesh.rotation.y = n;
      this.add(mesh);
      this.standups.push(mesh);
    }
  }

  private buildSpinners() {
    for (const spinner of this.table.spinners) {
      const width = spinner.right - spinner.left;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, width, 8), this.chrome());
      wire.rotation.z = Math.PI / 2;
      wire.position.set(wx(spinner.left + width / 2), 0.62, wz(spinner.y));
      this.scene.add(wire);
      const group = new THREE.Group();
      group.position.copy(wire.position);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(width - 0.25, 0.36, 0.025), this.standard({ color: "#ffe9a8", metalness: 0.9, roughness: 0.25 }));
      plate.position.y = -0.2;
      group.add(plate);
      this.spinners.push(this.add(group));
    }
  }

  private buildHoles() {
    for (const hole of this.table.holes) {
      if (hole.rides) continue;
      if (hole.kind === "vortex") {
        this.holes.push({ id: hole.id, material: this.buildVortex(hole.x, hole.y, hole.look ?? "blackHole") });
        continue;
      }
      // A scoop: a dark hole with a metal rim.
      const pit = new THREE.Mesh(new THREE.CircleGeometry(hole.capture + 0.06, 32), this.basic("#020204"));
      pit.rotation.x = -Math.PI / 2;
      pit.position.set(wx(hole.x), 0.008, wz(hole.y));
      this.scene.add(pit);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(hole.capture + 0.08, 0.035, 8, 32), this.chrome());
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx(hole.x), 0.02, wz(hole.y));
      this.scene.add(rim);
    }
  }

  /** A swirling disc: a black hole with a glowing ring, or a whirlpool of blue water with a dark eye. */
  private buildVortex(x: number, y: number, look: "blackHole" | "whirlpool"): THREE.ShaderMaterial {
    const water = look === "whirlpool";
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        time: { value: 0 },
        boost: { value: 0 },
        dim: { value: 1 },
        inner: { value: new THREE.Color(water ? "#dffcff" : "#ffe2a8") },
        middle: { value: new THREE.Color(water ? "#2fa8ff" : this.palette.clouds[0]) },
        outer: { value: new THREE.Color(water ? "#0b3f86" : this.palette.clouds[2]) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform float boost;
        uniform float dim;
        uniform vec3 inner;
        uniform vec3 middle;
        uniform vec3 outer;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x);
          float swirl = a + 3.2 * log(r + 0.04) - time * 1.8;
          float bands = 0.5 + 0.5 * sin(swirl * 3.0);
          float fine = 0.5 + 0.5 * sin(swirl * 9.0 + 1.7);
          float disk = smoothstep(1.0, 0.45, r) * smoothstep(0.24, 0.36, r);
          vec3 colour = mix(outer, middle, smoothstep(0.95, 0.5, r));
          colour = mix(colour, inner, smoothstep(0.55, 0.3, r));
          colour *= (0.25 + 1.1 * bands * (0.6 + 0.4 * fine)) * disk * (1.2 + boost * 2.0);
          float ring = exp(-pow((r - 0.3) / 0.03, 2.0)) * (1.8 + boost * 3.0);
          colour += inner * ring;
          float horizon = smoothstep(0.29, 0.23, r);
          colour = mix(colour, vec3(0.0), horizon);
          float alpha = clamp(disk * 0.95 + ring + horizon, 0.0, 1.0) * smoothstep(1.0, 0.8, r);
          gl_FragColor = vec4(colour * 1.5 * mix(0.35, 1.0, dim), alpha * mix(0.45, 1.0, dim));
        }
      `,
    });
    this.materials.push(material);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.05, 96), material);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(wx(x), 0.012, wz(y));
    disc.renderOrder = 1;
    this.scene.add(disc);
    return material;
  }

  /** Wire ramps: two chrome rails for the ball to ride, a pair under it, posts holding it up and a plastic entrance. */
  private buildRamps() {
    this.table.ramps.forEach((ramp, index) => {
      const total = rampPoint(this.table, index, 0).total;
      const samples: Array<{ x: number; y: number; z: number; nx: number; ny: number }> = [];
      for (let s = 0; s <= total + 0.001; s += 0.12) {
        const point = rampPoint(this.table, index, s);
        samples.push({ x: point.x, y: point.y, z: point.z, nx: -point.dy, ny: point.dx });
      }
      const rail = (side: number, lift: number) =>
        new THREE.CatmullRomCurve3(samples.map((point) => new THREE.Vector3(wx(point.x + point.nx * side), point.z + lift, wz(point.y + point.ny * side))));
      const tubes = [
        new THREE.TubeGeometry(rail(0.33, BALL_RADIUS + 0.08), samples.length * 2, 0.028, 6),
        new THREE.TubeGeometry(rail(-0.33, BALL_RADIUS + 0.08), samples.length * 2, 0.028, 6),
        new THREE.TubeGeometry(rail(0.16, 0.02), samples.length * 2, 0.024, 6),
        new THREE.TubeGeometry(rail(-0.16, 0.02), samples.length * 2, 0.024, 6),
      ];
      this.add(new THREE.Mesh(mergeGeometries(tubes), this.chrome()));
      tubes.forEach((tube) => tube.dispose());
      // Supports every so often where the ramp is off the floor.
      const posts: THREE.BufferGeometry[] = [];
      samples.forEach((point, i) => {
        if (i % 14 !== 7 || point.z < 0.35) return;
        const post = new THREE.CylinderGeometry(0.035, 0.035, point.z, 8);
        post.translate(wx(point.x), point.z / 2, wz(point.y));
        posts.push(post);
      });
      if (posts.length) this.add(new THREE.Mesh(mergeGeometries(posts), this.chrome()));
      // A coloured plastic entrance ramp leading up from the playfield.
      const colour = new THREE.Color(ramp.colour);
      const entry = samples.slice(0, 9);
      const shape: number[] = [];
      for (let i = 0; i + 1 < entry.length; i += 1) {
        const a = entry[i];
        const b = entry[i + 1];
        for (const [p, q] of [[a, b]]) {
          const quad = [
            [p.x + p.nx * 0.42, p.z, p.y + p.ny * 0.42],
            [p.x - p.nx * 0.42, p.z, p.y - p.ny * 0.42],
            [q.x - q.nx * 0.42, q.z, q.y - q.ny * 0.42],
            [q.x + q.nx * 0.42, q.z, q.y + q.ny * 0.42],
          ].map(([x, z, y]) => [wx(x), z + 0.01, wz(y)]);
          shape.push(...quad[0], ...quad[1], ...quad[2], ...quad[0], ...quad[2], ...quad[3]);
        }
      }
      const entryGeometry = new THREE.BufferGeometry();
      entryGeometry.setAttribute("position", new THREE.Float32BufferAttribute(shape, 3));
      entryGeometry.computeVertexNormals();
      const entryMaterial = this.standard({ color: colour, emissive: colour, emissiveIntensity: 0.3, transparent: true, opacity: 0.8, roughness: 0.15, side: THREE.DoubleSide });
      this.scene.add(new THREE.Mesh(entryGeometry, entryMaterial));
    });
  }

  private buildDiscs() {
    for (const disc of this.table.discs) {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext("2d")!;
      const colours = ["#ffd23f", "#38b6ff", "#ff6a2a", "#5fd068", "#d27bff", "#ff4fd8"];
      for (let i = 0; i < 12; i += 1) {
        ctx.fillStyle = colours[i % colours.length];
        ctx.beginPath();
        ctx.moveTo(128, 128);
        ctx.arc(128, 128, 126, (i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(128, 128, 34, 0, Math.PI * 2);
      ctx.fill();
      paintCreature(ctx, 0, 128, 128, 24);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(disc.r, disc.r, 0.02, 48), this.standard({ map: this.texture(canvas), roughness: 0.3, metalness: 0.1 }));
      mesh.position.set(wx(disc.x), 0.01, wz(disc.y));
      this.scene.add(mesh);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(disc.r + 0.03, 0.03, 8, 48), this.chrome());
      ring.rotation.x = Math.PI / 2;
      ring.position.set(wx(disc.x), 0.02, wz(disc.y));
      this.scene.add(ring);
      this.discs.push(mesh);
    }
  }

  /** The moving shark and the Catch Orb, built from simple shapes. */
  private buildToys() {
    const mover = this.table.movers.find((entry) => entry.id === "shark");
    if (mover) {
      const group = new THREE.Group();
      const skin = this.standard({ color: "#5d7388", roughness: 0.45, metalness: 0.1 });
      const belly = this.standard({ color: "#eef2f5", roughness: 0.5 });
      const dark = this.basic("#150608");
      const body = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skin);
      body.scale.set(0.62, 0.45, 1.05);
      body.position.set(0, 0.45, -0.15);
      const under = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), belly);
      under.scale.set(0.55, 0.3, 0.95);
      under.position.set(0, 0.32, -0.05);
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.75, 4), skin);
      fin.scale.set(0.35, 1, 1);
      fin.rotation.x = -0.35;
      fin.position.set(0, 1.0, -0.35);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.8, 4), skin);
      tail.scale.set(0.3, 1, 1);
      tail.rotation.x = Math.PI / 2;
      tail.position.set(0, 0.55, -1.35);
      const jaw = new THREE.Group();
      jaw.position.set(0, 0.35, 0.7);
      const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), dark);
      mouth.rotation.x = Math.PI / 2;
      mouth.scale.set(1, 1, 0.5);
      jaw.add(mouth);
      const teeth = this.standard({ color: "#ffffff", roughness: 0.3 });
      for (let i = 0; i < 9; i += 1) {
        const a = Math.PI * (0.1 + (0.8 * i) / 8);
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 4), teeth);
        tooth.position.set(Math.cos(a) * 0.3, -0.02, Math.sin(a) * 0.12);
        tooth.rotation.x = Math.PI;
        jaw.add(tooth);
      }
      for (const side of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), dark);
        eye.position.set(side * 0.38, 0.62, 0.45);
        group.add(eye);
      }
      group.add(body, under, fin, tail, jaw);
      this.shark = { group: this.add(group), jaw };
    }
    if (this.table.id === "monster") {
      const group = new THREE.Group();
      const shell = this.standard({ color: "#18c6d6", roughness: 0.15, metalness: 0.2, emissive: "#0a6a7a", emissiveIntensity: 0.3 });
      const band = this.standard({ color: "#ffc23a", roughness: 0.2, metalness: 0.6 });
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.45, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), shell);
      const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.45, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shell);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.1, 32), band);
      const star = new THREE.Mesh(new THREE.CircleGeometry(0.14, 5), this.basic("#ffffff"));
      star.position.set(0, 0, 0.465);
      group.add(top, bottom, ring, star);
      group.position.set(wx(CATCH_ORB.x), 0.85, wz(CATCH_ORB.y + 0.75));
      this.orb = this.add(group);
    }
  }

  /** Little star-shaped buttons where the rollover switches are. */
  private buildRollovers() {
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 ? 0.07 : 0.17;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const geometry = new THREE.ShapeGeometry(star);
    for (const rollover of this.table.rollovers) {
      if (!rollover.id.startsWith("lane")) continue;
      const mesh = new THREE.Mesh(geometry, this.chrome());
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(wx(rollover.x), 0.015, wz(rollover.y));
      this.scene.add(mesh);
    }
  }

  private lens: THREE.Texture | null = null;
  private lensTexture(): THREE.Texture {
    if (this.lens) return this.lens;
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    const gradient = ctx.createRadialGradient(26, 24, 2, 32, 32, 32);
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.55, "#d8d8d8");
    gradient.addColorStop(1, "#7a7a7a");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    this.lens = this.texture(canvas);
    return this.lens;
  }

  private haloCanvas: THREE.Texture | null = null;
  private haloTexture(): THREE.Texture {
    if (this.haloCanvas) return this.haloCanvas;
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,255,255,0.9)");
    gradient.addColorStop(0.35, "rgba(255,255,255,0.35)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    this.haloCanvas = this.texture(canvas);
    return this.haloCanvas;
  }

  private buildLamps() {
    const rim = this.basic("#5a5a78", { transparent: true, opacity: 0.8, depthWrite: false });
    for (const def of this.table.lamps) {
      let geometry: THREE.BufferGeometry;
      if (def.shape === "circle") geometry = new THREE.CircleGeometry(def.size, 32);
      else if (def.shape === "rect") {
        geometry = new THREE.PlaneGeometry(def.size, def.size * 2.6);
      } else {
        const size = def.size;
        const s = new THREE.Shape();
        s.moveTo(0, size * 0.55);
        s.lineTo(size * 0.42, -size * 0.1);
        s.lineTo(size * 0.16, -size * 0.1);
        s.lineTo(size * 0.16, -size * 0.5);
        s.lineTo(-size * 0.16, -size * 0.5);
        s.lineTo(-size * 0.16, -size * 0.1);
        s.lineTo(-size * 0.42, -size * 0.1);
        s.closePath();
        geometry = new THREE.ShapeGeometry(s);
      }
      const colour = new THREE.Color(def.colour);
      const material = this.basic(colour.clone().multiplyScalar(0.2), { transparent: true, opacity: 0.95, depthWrite: false, map: def.shape === "circle" ? this.lensTexture() : null });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = ((def.angle ?? 0) * Math.PI) / 180;
      mesh.position.set(wx(def.x), 0.006, wz(def.y));
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      if (def.shape === "circle") {
        const ring = new THREE.Mesh(new THREE.RingGeometry(def.size, def.size + 0.035, 32), rim);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(wx(def.x), 0.005, wz(def.y));
        this.scene.add(ring);
      }
      const size = def.shape === "circle" ? def.size * 3.4 : 1.4;
      const halo = this.basic(colour, { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: this.haloTexture() });
      const haloMesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), halo);
      haloMesh.rotation.x = -Math.PI / 2;
      haloMesh.position.set(wx(def.x), 0.01, wz(def.y));
      haloMesh.renderOrder = 3;
      this.scene.add(haloMesh);
      this.lamps.push({ id: def.id, material, halo, colour, order: def.y * 0.7 + def.x * 0.2 });
    }
  }

  private buildFlippers() {
    const plastic = this.standard({ color: "#f7f7ff", roughness: 0.28, metalness: 0.05 });
    const rubber = this.standard({ color: "#e8243a", roughness: 0.55 });
    for (const def of this.table.flippers) {
      const group = new THREE.Group();
      group.position.set(wx(def.pivot.x), 0, wz(def.pivot.y));
      const outline = (grow: number) => flipperShape(def.length, def.baseRadius + grow, def.tipRadius + grow);
      const body = new THREE.ExtrudeGeometry(outline(-0.04), { depth: 0.3, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 20 });
      body.rotateX(-Math.PI / 2);
      body.translate(0, 0.04, 0);
      const band = new THREE.ExtrudeGeometry(outline(0), { depth: 0.12, bevelEnabled: false, curveSegments: 20 });
      band.rotateX(-Math.PI / 2);
      band.translate(0, 0.12, 0);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), this.chrome());
      cap.position.y = 0.38;
      group.add(new THREE.Mesh(body, plastic), new THREE.Mesh(band, rubber), cap);
      this.flippers.push(this.add(group));
    }
  }

  private buildPlunger(): { group: THREE.Group; spring: THREE.Mesh } {
    const group = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 12), this.chrome());
    rod.rotation.x = Math.PI / 2;
    rod.position.z = 1.2;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 20), this.standard({ color: "#1a1a22", roughness: 0.5 }));
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.1;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 16), this.standard({ color: "#e8243a", roughness: 0.25, metalness: 0.2 }));
    knob.position.set(0, 0.35, 3.3);
    group.add(rod, tip, knob);
    group.position.set(wx(LANE_X), 0.27, wz(PLUNGER_REST));
    const coil: THREE.Vector3[] = [];
    for (let i = 0; i <= 160; i += 1) {
      const t = i / 160;
      coil.push(new THREE.Vector3(Math.cos(t * Math.PI * 24) * 0.16, Math.sin(t * Math.PI * 24) * 0.16, t));
    }
    const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 320, 0.025, 6), this.chrome());
    spring.position.set(wx(LANE_X), 0.27, wz(PLUNGER_REST) + 0.2);
    this.scene.add(group, spring);
    return { group, spring };
  }

  private buildBalls() {
    this.ballMaterial = this.standard({ color: "#ffffff", metalness: 1, roughness: this.environment ? 0.05 : 0.25, envMapIntensity: 1.3 });
    const shadowMaterial = this.basic("#000000", { map: this.texture(paintShadow()), transparent: true, depthWrite: false, opacity: 0.8 });
    shadowMaterial.toneMapped = true;
    const trailMaterial = (i: number) => this.basic(new THREE.Color(this.palette.neon).multiplyScalar(1.5), { transparent: true, opacity: 0.22 * (1 - i / TRAIL), blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < MAX_BALLS; i += 1) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 48, 32), this.ballMaterial);
      ball.castShadow = true;
      ball.visible = false;
      this.scene.add(ball);
      this.balls.push(ball);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), shadowMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.visible = false;
      shadow.renderOrder = 4;
      this.scene.add(shadow);
      this.shadows.push(shadow);
      const trail: THREE.Mesh[] = [];
      for (let t = 0; t < TRAIL; t += 1) {
        const ghost = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS * (0.9 - t * 0.09), 16, 12), trailMaterial(t));
        ghost.visible = false;
        this.scene.add(ghost);
        trail.push(ghost);
      }
      this.trails.push(trail);
    }
  }

  // ---------- Each frame ----------

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.placeCamera();
    this.composer?.setSize(this.width, this.height);
    if (this.bloom) this.bloom.resolution.set(this.width / 2, this.height / 2);
  }

  private placeCamera() {
    // Stand at the front of the machine looking down the table, far enough back to see all of it.
    const distance = this.camera.aspect < 1.2 ? 44 : 35.5;
    const tilt = (58 * Math.PI) / 180;
    this.camera.position.set(0, Math.sin(tilt) * distance, Math.cos(tilt) * distance + 0.9);
    this.camera.lookAt(0, 0, 0.9);
  }

  setQuality(level: Quality, force = false) {
    if (level === this.quality && !force) return;
    this.quality = level;
    const ratio = Math.min(window.devicePixelRatio || 1, [1, 1, 1.5, 2][level]);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(this.width, this.height);
    this.key.castShadow = level >= 2;
    const size = level >= 3 ? 2048 : 1024;
    if (this.key.shadow.mapSize.x !== size) {
      this.key.shadow.mapSize.set(size, size);
      this.key.shadow.map?.dispose();
      (this.key.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
    }
    // Live reflections in the ball on the better settings.
    if (level >= 2 && this.floatTargets && !this.cubeCamera) {
      this.cubeTarget = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      this.cubeCamera = new THREE.CubeCamera(0.05, 40, this.cubeTarget);
      this.scene.add(this.cubeCamera);
      this.ballMaterial.envMap = this.cubeTarget.texture;
      this.ballMaterial.needsUpdate = true;
    } else if (level < 2 && this.cubeCamera) {
      this.scene.remove(this.cubeCamera);
      this.cubeTarget?.dispose();
      this.cubeCamera = null;
      this.cubeTarget = null;
      this.ballMaterial.envMap = null;
      this.ballMaterial.needsUpdate = true;
    }
  }

  getQuality(): Quality {
    return this.quality;
  }

  /** Moves everything to match the game and draws a frame. `game` is null on the start screen. */
  render(game: Game | null, dt: number, events: GameEvent[]) {
    this.clock += dt;
    const now = this.clock;
    for (const event of events) this.react(event);
    const ago = (key: string) => (game ? since(game, key) : 99);

    this.table.flippers.forEach((def, index) => {
      this.flippers[index].rotation.y = game ? game.flippers[index].angle : (def.restAngle * Math.PI) / 180;
    });
    this.bumpers.forEach((bumper, index) => {
      const hit = Math.max(0, 1 - ago(`bumper${index}`) / 0.18);
      bumper.body.emissiveIntensity = 0.45 + hit * 3.5;
      bumper.ring.color.copy(bumper.colour).multiplyScalar(1.2 + hit * 4);
      bumper.skirt.position.y = 0.13 - hit * 0.06;
      bumper.light.intensity = hit * 18;
    });
    this.slings.forEach((sling, index) => {
      const hit = Math.max(0, 1 - ago(`sling${index}`) / 0.15);
      sling.plate.emissiveIntensity = 0.25 + hit * 3;
      sling.light.intensity = hit * 10;
    });
    this.targets.forEach((meshes, bank) =>
      meshes.forEach((mesh, index) => {
        const down = game ? game.banks[bank][index] : false;
        const drop = this.targetDrop[bank];
        drop[index] += ((down ? 1 : 0) - drop[index]) * Math.min(1, dt * (down ? 30 : 14));
        mesh.position.y = 0.26 - drop[index] * 0.56;
      }),
    );
    this.standups.forEach((mesh, index) => {
      const s = ago(`standup-${this.table.standups[index].id}`);
      mesh.rotation.z = s < 0.4 ? Math.sin(s * 50) * 0.18 * (1 - s / 0.4) : 0;
    });
    this.spinners.forEach((group, index) => {
      if (game) group.rotation.x = -game.spinners[index].angle;
    });
    this.holes.forEach(({ id, material }) => {
      material.uniforms.time.value = now;
      const state = game?.state as { lockLit?: boolean } | undefined;
      // A hole the rules can close (the whirlpool) fades when shut and pulses when open.
      const closable = game?.rules.holeOpen && id !== "blackHole";
      const open = closable ? game!.rules.holeOpen!(game!, id) : true;
      const excited = closable ? open : state?.lockLit || game?.multiball;
      material.uniforms.dim.value += ((open ? 1 : 0) - material.uniforms.dim.value) * Math.min(1, dt * 4);
      material.uniforms.boost.value = Math.max(0, 1 - ago(`hole-${id}`) / 1.2) + (excited ? 0.25 + 0.25 * Math.sin(now * 6) : 0);
    });
    if (this.centerPost) {
      // The Lifeguard post rises out of the playfield, and sinks back when its time is up.
      const target = game && postUp(game) ? 1 : 0;
      this.postRise += (target - this.postRise) * Math.min(1, dt * 12);
      this.centerPost.position.y = -0.62 * (1 - this.postRise);
      this.centerPost.visible = this.postRise > 0.02;
    }
    this.discs.forEach((mesh) => (mesh.rotation.y = game ? game.discAngle : now * 2));
    if (this.shark) {
      const mover = this.table.movers[0];
      const time = game?.time ?? now;
      const x = moverX(mover, time);
      const hit = ago(`mover-${mover.id}`);
      this.shark.group.position.set(wx(x), 0, wz(mover.y));
      this.shark.group.rotation.y = Math.sin(time * 2) * 0.12 + (hit < 0.4 ? Math.sin(hit * 40) * 0.2 : 0);
      const open = game && game.rules.holeOpen ? game.rules.holeOpen(game, "mouth") : false;
      const target = open ? 0.55 + Math.sin(now * 6) * 0.1 : 0.05;
      this.shark.jaw.rotation.x += (target - this.shark.jaw.rotation.x) * Math.min(1, dt * 8);
    }
    if (this.orb) {
      const catching = ago("hole-catchOrb");
      this.orb.rotation.y = now * 0.8;
      this.orb.rotation.z = catching < 1.6 ? Math.sin(catching * 25) * 0.35 * (1 - catching / 1.6) : 0;
    }

    const top = game ? plungerTop(game) : PLUNGER_REST;
    this.plunger.position.z = wz(top);
    this.spring.position.z = wz(top) + 0.2;
    this.spring.scale.z = Math.max(0.1, top + 0.4);

    this.updateBalls(game, dt);
    this.updateLamps(game, now);

    this.placeCamera();
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 3);
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.25;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.15;
    }

    // Refresh the ball's reflection every other frame, with the balls hidden so it doesn't see itself.
    const first = this.balls.find((ball) => ball.visible);
    if (this.cubeCamera && first && (this.cubeFrame++ & 1) === 0) {
      this.cubeCamera.position.copy(first.position);
      this.balls.forEach((ball) => (ball.userData.shown = ball.visible));
      this.balls.forEach((ball) => (ball.visible = false));
      this.cubeCamera.update(this.renderer, this.scene);
      this.balls.forEach((ball) => (ball.visible = ball.userData.shown as boolean));
    }

    if (this.composer && this.quality >= 1) {
      if (this.bloom) this.bloom.strength = this.quality >= 2 ? 0.6 : 0.45;
      this.composer.render(dt);
    } else this.renderer.render(this.scene, this.camera);
  }

  private react(event: GameEvent) {
    switch (event.kind) {
      case "multiball":
      case "jackpot":
      case "superJackpot":
      case "skillShot":
        this.showUntil = this.clock + 1.4;
        this.shake = Math.max(this.shake, 0.6);
        break;
      case "award":
        if (event.value >= 1_000_000) this.showUntil = this.clock + 1.4;
        break;
      case "tilt":
        this.shake = 1;
        break;
      case "bumper":
      case "mover":
        this.shake = Math.max(this.shake, 0.08);
        break;
      default:
    }
  }

  private updateBalls(game: Game | null, dt: number) {
    const balls = game?.balls ?? [];
    const seen = new Set<number>();
    for (let i = 0; i < MAX_BALLS; i += 1) {
      const ball = balls[i];
      const mesh = this.balls[i];
      const shadow = this.shadows[i];
      const trail = this.trails[i];
      if (!ball || (ball.state === "hole" && (ball.holeTime < 0 || ball.holeTime > 0.55))) {
        mesh.visible = false;
        shadow.visible = false;
        trail.forEach((ghost) => (ghost.visible = false));
        continue;
      }
      seen.add(ball.id);
      let scale = 1;
      let lift = BALL_RADIUS + ball.z;
      let x = ball.x;
      let y = ball.y;
      if (ball.state === "hole" && game) {
        scale = Math.max(0.15, 1 - ball.holeTime / 0.55);
        lift = BALL_RADIUS * scale - (1 - scale) * 0.3;
        const hole = this.table.holes.find((entry) => entry.id === ball.hole);
        if (hole?.rides) {
          const at = holeAt(game, hole);
          x = at.x;
          y = at.y;
          lift = 0.4 * scale;
        }
      }
      mesh.visible = true;
      mesh.scale.setScalar(scale);
      mesh.position.set(wx(x), lift, wz(y));
      mesh.rotation.x += (-ball.vy * dt) / BALL_RADIUS;
      mesh.rotation.z += (-ball.vx * dt) / BALL_RADIUS;
      shadow.visible = ball.state !== "hole";
      // The shadow falls on the floor under a ball on a ramp, softer and further off.
      shadow.position.set(wx(x) + 0.08 + ball.z * 0.12, 0.008, wz(y) - 0.05 - ball.z * 0.05);
      shadow.scale.setScalar(1 + ball.z * 0.35);
      (shadow.material as THREE.MeshBasicMaterial).opacity = 0.8;
      const history = this.history.get(ball.id) ?? [];
      history.unshift({ x, y, t: this.clock });
      while (history.length > 2 && history[history.length - 1].t < this.clock - 0.15) history.pop();
      this.history.set(ball.id, history);
      const show = Math.hypot(ball.vx, ball.vy) > 16 && ball.state === "play";
      trail.forEach((ghost, t) => {
        const point = show ? pointAt(history, this.clock - (t + 1) * 0.011) : null;
        ghost.visible = !!point;
        if (point) ghost.position.set(wx(point.x), BALL_RADIUS, wz(point.y));
      });
    }
    for (const id of this.history.keys()) if (!seen.has(id)) this.history.delete(id);
  }

  private lampLevels(game: Game | null, now: number): Map<string, number> {
    const levels = new Map<string, number>();
    const blink = (rate: number) => (Math.sin(now * Math.PI * 2 * rate) > 0 ? 1 : 0.05);
    if (!game || game.phase === "over") {
      // Attract mode: waves of light rolling up the table.
      for (const lamp of this.lamps) levels.set(lamp.id, Math.max(0, Math.sin(now * 3 - lamp.order * 0.9)) ** 3);
      return levels;
    }
    if (game.tilted) return levels;
    const t = game.time;
    levels.set("shootAgain", game.extraBalls > 0 ? 1 : t < game.ballSaveUntil || !game.launchedThisBall ? blink(game.ballSaveUntil - t < 3 ? 6 : 2) : 0);
    for (let m = 2; m <= 6; m += 1) levels.set(`bonus${m}`, game.bonusMultiplier >= m ? 1 : 0);
    game.lanes.forEach((lit, index) => {
      const skill = index === game.skillLane && (t < game.skillUntil || !game.launchedThisBall);
      const flash = Math.max(0, 1 - since(game, `lane${index}`) / 0.4);
      levels.set(`lane${index}`, skill ? blink(5) : Math.max(lit ? 1 : 0, flash));
    });
    for (const id of ["inlane0", "inlane1", "outlane0", "outlane1"]) levels.set(id, Math.max(0, 1 - since(game, id) / 0.7));
    for (const [id, level] of Object.entries(game.rules.lamps(game, blink))) levels.set(id, level);
    // Big moments flash every lamp on the table.
    if (this.clock < this.showUntil) {
      const strobe = Math.sin(this.clock * 40) > 0 ? 1 : 0.1;
      for (const lamp of this.lamps) levels.set(lamp.id, Math.max(levels.get(lamp.id) ?? 0, strobe));
    }
    return levels;
  }

  private updateLamps(game: Game | null, now: number) {
    const levels = this.lampLevels(game, now);
    for (const lamp of this.lamps) {
      const level = levels.get(lamp.id) ?? 0;
      lamp.material.color.copy(lamp.colour).multiplyScalar(0.16 + level * 2.6);
      lamp.halo.opacity = level * 0.55;
    }
  }

  dispose() {
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose?.();
    });
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.cubeTarget?.dispose();
    this.environment?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}

/** Wood grain for the cabinet's inside walls. */
function paintWood(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#b07a50";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i += 1) {
    ctx.strokeStyle = `rgba(${60 + Math.random() * 40}, ${30 + Math.random() * 20}, 10, ${0.15 + Math.random() * 0.25})`;
    ctx.lineWidth = 1 + Math.random() * 3;
    ctx.beginPath();
    const y = Math.random() * 256;
    ctx.moveTo(0, y);
    for (let x = 0; x <= 256; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * 4);
    ctx.stroke();
  }
  return canvas;
}

// ---------- Shapes ----------

/** The outline of a flipper: a big round end at the pivot, tapering to a small round tip. */
function flipperShape(length: number, base: number, tip: number): THREE.Shape {
  const taper = Math.asin((base - tip) / length);
  const up = Math.PI / 2 - taper;
  const shape = new THREE.Shape();
  // Round the pivot end from the top edge, round the back, to the bottom edge, then along to the tip.
  shape.moveTo(Math.cos(up) * base, Math.sin(up) * base);
  shape.absarc(0, 0, base, up, Math.PI * 2 - up, false);
  shape.lineTo(length + Math.cos(-up) * tip, Math.sin(-up) * tip);
  shape.absarc(length, 0, tip, -up, up, false);
  shape.closePath();
  return shape;
}

/** Moves every edge of a convex outline inwards by `distance` (negative grows it). */
function inset(outline: Point[], distance: number): Point[] {
  const count = outline.length;
  // Work out which way round the outline goes.
  let area = 0;
  for (let i = 0; i < count; i += 1) {
    const a = outline[i];
    const b = outline[(i + 1) % count];
    area += a.x * b.y - b.x * a.y;
  }
  const sign = area > 0 ? 1 : -1;
  const lines = outline.map((a, i) => {
    const b = outline[(i + 1) % count];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = (-(b.y - a.y) / length) * sign;
    const ny = ((b.x - a.x) / length) * sign;
    return { x: a.x + nx * distance, y: a.y + ny * distance, dx: (b.x - a.x) / length, dy: (b.y - a.y) / length };
  });
  return lines.map((line, i) => {
    const previous = lines[(i + count - 1) % count];
    const cross = previous.dx * line.dy - previous.dy * line.dx;
    const t = ((line.x - previous.x) * line.dy - (line.y - previous.y) * line.dx) / cross;
    return { x: previous.x + previous.dx * t, y: previous.y + previous.dy * t };
  });
}

/** Where a ball was at an earlier moment, worked out between the two nearest saved positions. */
function pointAt(history: Array<{ x: number; y: number; t: number }>, time: number): Point | null {
  for (let i = 0; i + 1 < history.length; i += 1) {
    const newer = history[i];
    const older = history[i + 1];
    if (older.t <= time && time <= newer.t) {
      const f = newer.t === older.t ? 0 : (time - older.t) / (newer.t - older.t);
      return { x: older.x + (newer.x - older.x) * f, y: older.y + (newer.y - older.y) * f };
    }
  }
  return null;
}

function centre(points: Point[]): Point {
  return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length };
}

/** A dark room with coloured light panels, blurred, for the chrome to reflect. */
function spaceEnvironment(renderer: THREE.WebGLRenderer, palette: Palette): THREE.Texture {
  const room = new THREE.Scene();
  room.background = new THREE.Color("#0b0718");
  const panel = (colour: THREE.ColorRepresentation, strength: number, w: number, h: number, position: [number, number, number], look: [number, number, number]) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(strength), side: THREE.DoubleSide }));
    mesh.position.set(...position);
    mesh.lookAt(...look);
    room.add(mesh);
  };
  panel("#ffffff", 3, 10, 1.5, [0, 9, 0], [0, 0, 0]);
  panel("#ffffff", 1.5, 2, 8, [0, 6, -8], [0, 0, 0]);
  panel(palette.clouds[1], 2.5, 3, 7, [-9, 3, 0], [0, 0, 0]);
  panel(palette.clouds[0], 2.5, 3, 7, [9, 3, 0], [0, 0, 0]);
  panel(palette.clouds[2], 0.6, 20, 20, [0, -6, 0], [0, 0, 0]);
  panel("#ffffff", 1.2, 8, 0.8, [0, 4, 9], [0, 0, 0]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(room, 0.03).texture;
  room.traverse((object) => {
    const mesh = object as THREE.Mesh;
    mesh.geometry?.dispose?.();
    (mesh.material as THREE.Material | undefined)?.dispose?.();
  });
  pmrem.dispose();
  return texture;
}
