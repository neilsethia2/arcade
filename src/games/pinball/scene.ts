import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PALETTES, paintApron, paintPlanet, paintPlayfield, paintShadow, paintTargetFace, type LookId, type Palette } from "./art";
import { MISSIONS, plungerTop, type Game, type GameEvent } from "./engine";
import {
  ARCH,
  BALL_RADIUS,
  BLACK_HOLE,
  BUMPERS,
  DROP_TARGETS,
  DROP_TARGET_FACE_X,
  DROP_TARGET_HALF,
  FIELD_MIDDLE,
  FIELD_RIGHT,
  FLIPPERS,
  INLANES,
  LANE_X,
  ORBIT_CURVE,
  OUTLANES,
  PLUNGER_REST,
  POSTS,
  SLINGS,
  SPINNER,
  STANDUPS,
  STANDUP_FACE_X,
  STANDUP_HALF,
  TABLE_LENGTH,
  TABLE_WIDTH,
  TOP_LANES,
  WALLS,
  type Point,
  type WallStyle,
} from "./table";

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
  /** Position in table units, for the attract-mode light chase. */
  order: number;
}

interface BumperParts {
  body: THREE.MeshStandardMaterial;
  ring: THREE.MeshBasicMaterial;
  skirt: THREE.Mesh;
  light: THREE.PointLight;
  colour: THREE.Color;
}

const MISSION_COLOURS: Record<string, string> = {
  mercury: "#c9c9e8",
  asteroids: "#e0955a",
  moon: "#eef0ff",
  flare: "#ffb030",
  comet: "#38e8ff",
  dive: "#c04dff",
};

export class PinballScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(33, 1, 0.5, 200);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private environment: THREE.Texture | null = null;
  private palette: Palette;
  private quality: Quality = 2;
  private floatTargets: boolean;
  private key: THREE.DirectionalLight;
  private textures: THREE.Texture[] = [];
  private materials: THREE.Material[] = [];

  private balls: THREE.Mesh[] = [];
  private shadows: THREE.Mesh[] = [];
  private trails: THREE.Mesh[][] = [];
  private history = new Map<number, Array<{ x: number; y: number; t: number }>>();
  private flippers: THREE.Group[] = [];
  private bumpers: BumperParts[] = [];
  private slings: Array<{ plate: THREE.MeshStandardMaterial; light: THREE.PointLight; band: THREE.Mesh }> = [];
  private targets: THREE.Mesh[] = [];
  private targetDrop = [0, 0, 0];
  private standups: THREE.Mesh[] = [];
  private spinner: THREE.Group;
  private hole: THREE.ShaderMaterial;
  private plunger: THREE.Group;
  private spring: THREE.Mesh;
  private lamps: Lamp[] = [];
  private neon: THREE.MeshBasicMaterial;

  private clock = 0;
  private shake = 0;
  private showUntil = 0;
  private laneFlash = { inlane: [-9, -9], outlane: [-9, -9] };
  private width = 1;
  private height = 1;

  constructor(canvas: HTMLCanvasElement, look: LookId) {
    this.palette = PALETTES[look];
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

    // Light: a soft room glow, a main light from above the player's head, and coloured fill from the sides.
    this.scene.add(new THREE.HemisphereLight("#9d90ff", "#140a26", this.environment ? 0.35 : 0.9));
    this.key = new THREE.DirectionalLight("#ffffff", 1.5);
    this.key.position.set(-3, 22, 9);
    this.key.target.position.set(0, 0, -1);
    Object.assign(this.key.shadow.camera, { left: -8, right: 8, top: 13, bottom: -13, near: 5, far: 45 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.scene.add(this.key, this.key.target);
    const fillA = new THREE.PointLight(this.palette.clouds[0], 14, 18, 2);
    fillA.position.set(-5.5, 3, -5);
    const fillB = new THREE.PointLight(this.palette.clouds[1], 14, 18, 2);
    fillB.position.set(5.5, 3, 3);
    this.scene.add(fillA, fillB);

    this.neon = this.basic(new THREE.Color(this.palette.neon).multiplyScalar(1.5));
    this.buildCabinet(look);
    this.buildWalls();
    this.buildPosts();
    this.buildSlings();
    this.buildBumpers();
    this.buildTargets();
    this.spinner = this.buildSpinner();
    this.hole = this.buildHole();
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

  private chrome(): THREE.MeshStandardMaterial {
    return this.standard({ color: "#e8ecf5", metalness: 1, roughness: this.environment ? 0.18 : 0.35 });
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
    // The playfield itself: painted, under a glossy clear coat that reflects the lights.
    const art = this.texture(paintPlayfield(look));
    const playfield = new THREE.Mesh(
      new THREE.PlaneGeometry(TABLE_WIDTH, TABLE_LENGTH),
      new THREE.MeshPhysicalMaterial({ map: art, roughness: 0.7, metalness: 0, clearcoat: this.environment ? 0.35 : 0, clearcoatRoughness: 0.25, envMapIntensity: 0.35 }),
    );
    this.materials.push(playfield.material as THREE.Material);
    playfield.rotation.x = -Math.PI / 2;
    playfield.receiveShadow = true;
    this.scene.add(playfield);

    const wood = this.standard({ color: "#0f0a1f", roughness: 0.55, metalness: 0.1 });
    // The solid top end round the arch, and the block behind the curve at the bottom of the orbit.
    const arch: Point[] = [];
    for (let i = 0; i <= 48; i += 1) {
      const a = (i / 48) * Math.PI;
      arch.push({ x: ARCH.x + Math.cos(a) * ARCH.r, y: ARCH.y + Math.sin(a) * ARCH.r });
    }
    // The arch runs right to left; reversed, it goes left to right over the top of the outline.
    const top = [{ x: -0.35, y: ARCH.y }, ...arch.slice().reverse(), { x: TABLE_WIDTH + 0.35, y: ARCH.y }, { x: TABLE_WIDTH + 0.35, y: TABLE_LENGTH + 0.6 }, { x: -0.35, y: TABLE_LENGTH + 0.6 }];
    this.addBlock(top, 1.15, wood);
    const curve: Point[] = [{ x: -0.35, y: 10.2 }, { x: 0, y: 9.8 }];
    for (let i = 1; i <= 12; i += 1) {
      const a = ((180 + (92 * i) / 12) * Math.PI) / 180;
      curve.push({ x: ORBIT_CURVE.x + Math.cos(a) * ORBIT_CURVE.r, y: ORBIT_CURVE.y + Math.sin(a) * ORBIT_CURVE.r });
    }
    curve.push({ x: 0.95, y: 6.9 }, { x: 0, y: 6.5 }, { x: -0.35, y: 6.3 });
    this.addBlock(curve, 0.9, wood);
    // Side walls of the cabinet.
    for (const x of [-0.35, TABLE_WIDTH]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.15, TABLE_LENGTH + 2.2), wood);
      side.position.set(wx(x + 0.175), 0.575, wz(TABLE_LENGTH / 2) + 0.5);
      side.castShadow = true;
      side.receiveShadow = true;
      this.scene.add(side);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, TABLE_LENGTH + 2.2), this.neon);
      strip.position.set(wx(x < 0 ? -0.03 : TABLE_WIDTH + 0.03), 1.16, side.position.z);
      this.scene.add(strip);
    }
    // The lockdown bar across the front.
    const bar = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 0.9, 0.35, 0.6), this.chrome());
    bar.position.set(0, 0.9, wz(-1.55));
    this.scene.add(bar);
    const front = new THREE.Mesh(new THREE.BoxGeometry(TABLE_WIDTH + 0.7, 1.15, 0.5), wood);
    front.position.set(0, 0.575, wz(-1.2));
    this.scene.add(front);

    // The apron at the bottom, with its printed panel.
    const apronArt = this.texture(paintApron(look));
    const apronTop = this.standard({ map: apronArt, roughness: 0.5, metalness: 0.1 });
    const apronSide = this.standard({ color: "#2a2550", roughness: 0.4, metalness: 0.5 });
    const apron = new THREE.Mesh(new THREE.BoxGeometry(FIELD_RIGHT, 0.32, 1.9), [apronSide, apronSide, apronTop, apronSide, apronSide, apronSide]);
    apron.position.set(wx(FIELD_RIGHT / 2), 0.16, wz(0.22));
    apron.receiveShadow = true;
    this.scene.add(apron);

    // A far backdrop of stars beyond the table.
    const stars = new THREE.BufferGeometry();
    const positions: number[] = [];
    for (let i = 0; i < 900; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 40;
      positions.push(Math.cos(a) * r, -10 + Math.random() * 60, -30 - Math.random() * 40);
    }
    stars.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const starMaterial = new THREE.PointsMaterial({ color: "#ffffff", size: 0.25, sizeAttenuation: true, transparent: true, opacity: 0.7 });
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
    // A glowing edge along the top.
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 40), new THREE.LineBasicMaterial({ color: this.palette.neon, transparent: true, opacity: 0.18 }));
    this.materials.push(edge.material as THREE.Material);
    this.scene.add(edge);
  }

  private buildWalls() {
    const styles: Record<WallStyle, { height: number; thickness: number; material: THREE.Material; outward: boolean }> = {
      outer: { height: 1.15, thickness: 0.3, material: this.standard({ color: "#120c26", roughness: 0.5, metalness: 0.1 }), outward: true },
      rail: { height: 0.62, thickness: 0.09, material: this.chrome(), outward: false },
      gate: { height: 0.5, thickness: 0.035, material: this.chrome(), outward: false },
      guide: { height: 0.52, thickness: 0.08, material: this.chrome(), outward: false },
      laneGuide: { height: 0.46, thickness: 0.1, material: this.chrome(), outward: false },
    };
    const pieces: Record<WallStyle, THREE.BufferGeometry[]> = { outer: [], rail: [], gate: [], guide: [], laneGuide: [] };
    const caps: THREE.BufferGeometry[] = [];
    const plastics: THREE.BufferGeometry[] = [];
    for (const wall of WALLS) {
      const style = styles[wall.style];
      for (let i = 0; i + 1 < wall.points.length; i += 1) {
        const a = wall.points[i];
        const b = wall.points[i + 1];
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        const dx = (b.x - a.x) / length;
        const dy = (b.y - a.y) / length;
        // Outer walls sit outside the line the ball bounces off (on the right of the line's direction).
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
          cap.translate(wx(a.x + (b.x - a.x) / 2 + dy * 0.035), style.height + 0.02, wz(a.y + (b.y - a.y) / 2 - dx * 0.035));
          caps.push(cap);
        }
        if (wall.style === "guide") {
          // A translucent coloured plastic strip along the top of each guide.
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
    const glow = new THREE.Mesh(mergeGeometries(caps), this.neon);
    caps.forEach((geometry) => geometry.dispose());
    this.scene.add(glow);
    const plastic = this.standard({ color: this.palette.accent, emissive: this.palette.accent, emissiveIntensity: 0.35, transparent: true, opacity: 0.75, roughness: 0.2 });
    const plasticMesh = new THREE.Mesh(mergeGeometries(plastics), plastic);
    plastics.forEach((geometry) => geometry.dispose());
    this.scene.add(plasticMesh);
  }

  private buildPosts() {
    const chrome = this.chrome();
    const rubber = this.standard({ color: "#15151c", roughness: 0.6 });
    for (const post of POSTS) {
      if (post.rubber) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 16), chrome);
        pin.position.set(wx(post.x), 0.3, wz(post.y));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(post.r - 0.055, 0.055, 10, 24), rubber);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(wx(post.x), 0.22, wz(post.y));
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), chrome);
        top.position.set(wx(post.x), 0.6, wz(post.y));
        for (const mesh of [pin, ring, top]) {
          mesh.castShadow = true;
          this.scene.add(mesh);
        }
      } else {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(post.r, post.r, 0.46, 16), chrome);
        pin.position.set(wx(post.x), 0.23, wz(post.y));
        pin.castShadow = true;
        this.scene.add(pin);
      }
    }
  }

  private buildSlings() {
    const rubber = this.standard({ color: "#f2f2f5", roughness: 0.55 });
    const body = this.standard({ color: "#d9d9e6", roughness: 0.35, metalness: 0.1 });
    for (const sling of SLINGS) {
      const outline = [sling.top, sling.back, sling.foot];
      // The white plastic body, set in from the rubber.
      const inner = inset(outline, 0.16);
      const shape = new THREE.Shape(inner.map((point) => new THREE.Vector2(wx(point.x), -wz(point.y))));
      const bodyGeometry = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
      bodyGeometry.rotateX(-Math.PI / 2);
      const bodyMesh = new THREE.Mesh(bodyGeometry, body);
      bodyMesh.castShadow = true;
      this.scene.add(bodyMesh);
      // The rubber band round it.
      const band = inset(outline, 0.065);
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 0; i < band.length; i += 1) {
        const a = band[i];
        const b = band[(i + 1) % band.length];
        path.add(new THREE.LineCurve3(new THREE.Vector3(wx(a.x), 0.22, wz(a.y)), new THREE.Vector3(wx(b.x), 0.22, wz(b.y))));
      }
      const bandMesh = new THREE.Mesh(new THREE.TubeGeometry(path, 60, 0.065, 8, true), rubber);
      bandMesh.castShadow = true;
      this.scene.add(bandMesh);
      // A coloured see-through plastic on top that flashes when it kicks.
      const plateMaterial = this.standard({
        color: this.palette.accent,
        emissive: this.palette.accent,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.72,
        roughness: 0.2,
      });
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
      this.slings.push({ plate: plateMaterial, light, band: bandMesh });
    }
  }

  private buildBumpers() {
    const colours: Record<string, string> = { mars: "#ff5a2a", neptune: "#2e8bff", saturn: "#ffc23a" };
    const chrome = this.chrome();
    for (const bumper of BUMPERS) {
      const colour = new THREE.Color(colours[bumper.planet]);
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
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(bumper.r + 0.02, bumper.r + 0.02, 0.05, 32), chrome);
      rim.position.y = 0.53;
      const capTexture = this.texture(paintPlanet(bumper.planet));
      const capTop = this.standard({ map: capTexture, emissive: "#ffffff", emissiveMap: capTexture, emissiveIntensity: 0.55, roughness: 0.2 });
      const capSide = this.standard({ color: "#ffffff", roughness: 0.2, transparent: true, opacity: 0.85 });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(bumper.r * 0.98, bumper.r * 0.98, 0.1, 40), [capSide, capTop, capSide]);
      cap.position.y = 0.6;
      cap.rotation.y = Math.random() * Math.PI * 2;
      group.add(base, ring, skirt, body, rim, cap);
      group.traverse((object) => {
        if ((object as THREE.Mesh).isMesh) object.castShadow = true;
      });
      this.scene.add(group);
      const light = new THREE.PointLight(colour, 0, 4.5, 2);
      light.position.set(wx(bumper.x), 1, wz(bumper.y));
      this.scene.add(light);
      this.bumpers.push({ body: bodyMaterial, ring: ringMaterial, skirt, light, colour });
    }
  }

  private buildTargets() {
    const dropFace = this.standard({ map: this.texture(paintTargetFace("#ff4fd8", "moon")), roughness: 0.35 });
    const dropSide = this.standard({ color: "#ffb8f0", roughness: 0.4 });
    for (const target of DROP_TARGETS) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, DROP_TARGET_HALF * 2 - 0.04), [dropSide, dropFace, dropSide, dropSide, dropSide, dropSide]);
      mesh.position.set(wx(DROP_TARGET_FACE_X + 0.09), 0.26, wz(target.y));
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.targets.push(mesh);
    }
    const standFace = this.standard({ map: this.texture(paintTargetFace("#38e8ff", "star")), roughness: 0.35 });
    const standSide = this.standard({ color: "#b8f4ff", roughness: 0.4 });
    for (const target of STANDUPS) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, STANDUP_HALF * 2 - 0.04), [standFace, standSide, standSide, standSide, standSide, standSide]);
      mesh.position.set(wx(STANDUP_FACE_X - 0.06), 0.25, wz(target.y));
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.standups.push(mesh);
    }
  }

  private buildSpinner(): THREE.Group {
    const chrome = this.chrome();
    const width = SPINNER.right - SPINNER.left;
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, width, 8), chrome);
    wire.rotation.z = Math.PI / 2;
    wire.position.set(wx(SPINNER.left + width / 2), 0.62, wz(SPINNER.y));
    this.scene.add(wire);
    const group = new THREE.Group();
    group.position.copy(wire.position);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(width - 0.25, 0.36, 0.025), this.standard({ color: "#ffe9a8", metalness: 0.9, roughness: 0.25 }));
    plate.position.y = -0.2;
    plate.castShadow = true;
    group.add(plate);
    this.scene.add(group);
    return group;
  }

  private buildHole(): THREE.ShaderMaterial {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        time: { value: 0 },
        boost: { value: 0 },
        inner: { value: new THREE.Color("#ffe2a8") },
        middle: { value: new THREE.Color(this.palette.clouds[0]) },
        outer: { value: new THREE.Color(this.palette.clouds[2]) },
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
          gl_FragColor = vec4(colour * 1.5, alpha);
        }
      `,
    });
    this.materials.push(material);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.05, 96), material);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(wx(BLACK_HOLE.x), 0.012, wz(BLACK_HOLE.y));
    disc.renderOrder = 1;
    this.scene.add(disc);
    return material;
  }

  private addLamp(id: string, shape: THREE.Shape | number, x: number, y: number, colour: string, angle = 0) {
    const geometry = typeof shape === "number" ? new THREE.CircleGeometry(shape, 32) : new THREE.ShapeGeometry(shape);
    const lampColour = new THREE.Color(colour);
    const material = this.basic(lampColour.clone().multiplyScalar(0.2), {
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      map: typeof shape === "number" ? this.lensTexture() : null,
    });
    // A thin bright rim round each round lamp, like the edge of a plastic insert.
    if (typeof shape === "number") {
      const rim = new THREE.Mesh(new THREE.RingGeometry(shape, shape + 0.035, 32), this.rimMaterial());
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(wx(x), 0.005, wz(y));
      this.scene.add(rim);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = angle;
    mesh.position.set(wx(x), 0.006, wz(y));
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    // A soft halo round the lamp, so it glows even without the bloom effect.
    const size = typeof shape === "number" ? shape * 3.4 : 1.4;
    const halo = this.basic(lampColour, { transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: this.haloTexture() });
    const haloMesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), halo);
    haloMesh.rotation.x = -Math.PI / 2;
    haloMesh.position.set(wx(x), 0.01, wz(y));
    haloMesh.renderOrder = 3;
    this.scene.add(haloMesh);
    this.lamps.push({ id, material, halo, colour: lampColour, order: y * 0.7 + x * 0.2 });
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

  private rim: THREE.MeshBasicMaterial | null = null;
  private rimMaterial(): THREE.MeshBasicMaterial {
    if (!this.rim) this.rim = this.basic("#5a5a78", { transparent: true, opacity: 0.8, depthWrite: false });
    return this.rim;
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
    const arrow = (size: number) => {
      const s = new THREE.Shape();
      s.moveTo(0, size * 0.55);
      s.lineTo(size * 0.42, -size * 0.1);
      s.lineTo(size * 0.16, -size * 0.1);
      s.lineTo(size * 0.16, -size * 0.5);
      s.lineTo(-size * 0.16, -size * 0.5);
      s.lineTo(-size * 0.16, -size * 0.1);
      s.lineTo(-size * 0.42, -size * 0.1);
      s.closePath();
      return s;
    };
    const rect = (w: number, h: number) => {
      const s = new THREE.Shape();
      s.moveTo(-w / 2, -h / 2);
      s.lineTo(w / 2, -h / 2);
      s.lineTo(w / 2, h / 2);
      s.lineTo(-w / 2, h / 2);
      s.closePath();
      return s;
    };
    this.addLamp("shootAgain", 0.3, FIELD_MIDDLE, 3.25, "#ff3048");
    for (let i = 0; i < 5; i += 1) this.addLamp(`bonus${i + 2}`, 0.17, FIELD_MIDDLE - 1 + i * 0.5, 4.2, "#ffd23f");
    this.addLamp("extraBall", 0.25, FIELD_MIDDLE, 5.05, "#ff8a1f");
    this.addLamp("lock1", 0.2, FIELD_MIDDLE - 0.38, 6.2, "#3dff8a");
    this.addLamp("lock2", 0.2, FIELD_MIDDLE + 0.38, 6.2, "#3dff8a");
    this.addLamp("lockArrow", arrow(0.75), FIELD_MIDDLE, 7.25, "#3dff8a");
    MISSIONS.forEach((mission, index) => {
      const a = ((-90 + 30 + index * 60) * Math.PI) / 180;
      this.addLamp(`mission-${mission.id}`, 0.2, BLACK_HOLE.x + Math.cos(a) * 1.35, BLACK_HOLE.y + Math.sin(a) * 1.35, MISSION_COLOURS[mission.id]);
    });
    this.addLamp("orbitArrow", arrow(0.8), 2.2, 8.15, this.palette.neon, Math.PI / 4);
    DROP_TARGETS.forEach((target, index) => this.addLamp(`target${index}`, rect(0.16, 0.42), 8.38, target.y, "#ff4fd8"));
    STANDUPS.forEach((target, index) => this.addLamp(`comet${index}`, 0.15, 1.95, target.y, "#38e8ff"));
    this.addLamp("superSpinner", 0.17, 0.65, 10.75, "#ffe23f");
    TOP_LANES.forEach((lane, index) => this.addLamp(`lane${index}`, 0.19, lane.x, 16.3, "#8fd8ff"));
    INLANES.forEach((lane, index) => this.addLamp(`inlane${index}`, 0.14, lane.x, 5.05, "#ff4fd8"));
    OUTLANES.forEach((lane, index) => this.addLamp(`outlane${index}`, 0.14, lane.x, 4.75, "#ffd23f"));
  }

  private buildFlippers() {
    const plastic = this.standard({ color: "#f7f7ff", roughness: 0.28, metalness: 0.05 });
    const rubber = this.standard({ color: "#e8243a", roughness: 0.55 });
    const chrome = this.chrome();
    for (const def of FLIPPERS) {
      const group = new THREE.Group();
      group.position.set(wx(def.pivot.x), 0, wz(def.pivot.y));
      const outline = (grow: number) => flipperShape(def.length, def.baseRadius + grow, def.tipRadius + grow);
      const body = new THREE.ExtrudeGeometry(outline(-0.04), { depth: 0.3, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 20 });
      body.rotateX(-Math.PI / 2);
      body.translate(0, 0.04, 0);
      const band = new THREE.ExtrudeGeometry(outline(0), { depth: 0.12, bevelEnabled: false, curveSegments: 20 });
      band.rotateX(-Math.PI / 2);
      band.translate(0, 0.12, 0);
      const bodyMesh = new THREE.Mesh(body, plastic);
      const bandMesh = new THREE.Mesh(band, rubber);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), chrome);
      cap.position.y = 0.38;
      for (const mesh of [bodyMesh, bandMesh, cap]) {
        mesh.castShadow = true;
        group.add(mesh);
      }
      this.scene.add(group);
      this.flippers.push(group);
    }
  }

  private buildPlunger(): { group: THREE.Group; spring: THREE.Mesh } {
    const group = new THREE.Group();
    const chrome = this.chrome();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 12), chrome);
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
    const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 320, 0.025, 6), chrome);
    spring.position.set(wx(LANE_X), 0.27, wz(PLUNGER_REST) + 0.2);
    this.scene.add(group, spring);
    return { group, spring };
  }

  private buildBalls() {
    const chrome = this.standard({ color: "#ffffff", metalness: 1, roughness: this.environment ? 0.06 : 0.25, envMapIntensity: 1.3 });
    const shadowMaterial = this.basic("#000000", { map: this.texture(paintShadow()), transparent: true, depthWrite: false, opacity: 0.8 });
    shadowMaterial.toneMapped = true;
    const trailMaterial = (i: number) => this.basic(new THREE.Color(this.palette.neon).multiplyScalar(1.5), { transparent: true, opacity: 0.28 * (1 - i / TRAIL), blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < MAX_BALLS; i += 1) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 48, 32), chrome);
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
    // Stand at the front of the machine looking down the table, and step back until the whole table fits.
    const aspect = this.camera.aspect;
    const distance = aspect < 1.2 ? 44 : 35.5;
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
  }

  getQuality(): Quality {
    return this.quality;
  }

  /** Moves everything to match the game and draws a frame. `game` is null on the start screen. */
  render(game: Game | null, dt: number, events: GameEvent[]) {
    this.clock += dt;
    const now = this.clock;
    for (const event of events) this.react(event, game);

    const time = game?.time ?? 0;
    // Flippers.
    FLIPPERS.forEach((def, index) => {
      const angle = game ? game.flippers[index].angle : (def.restAngle * Math.PI) / 180;
      this.flippers[index].rotation.y = angle;
    });

    // Bumpers flash and their skirts jump when hit.
    this.bumpers.forEach((bumper, index) => {
      const since = game ? time - game.flash.bumpers[index] : 9;
      const hit = Math.max(0, 1 - since / 0.18);
      bumper.body.emissiveIntensity = 0.45 + hit * 3.5;
      bumper.ring.color.copy(bumper.colour).multiplyScalar(1.2 + hit * 4);
      bumper.skirt.position.y = 0.13 - hit * 0.06;
      bumper.light.intensity = hit * 18;
    });
    this.slings.forEach((sling, index) => {
      const since = game ? time - game.flash.slings[index] : 9;
      const hit = Math.max(0, 1 - since / 0.15);
      sling.plate.emissiveIntensity = 0.25 + hit * 3;
      sling.light.intensity = hit * 10;
      sling.band.scale.setScalar(1);
    });

    // Drop targets sink into the playfield and pop back up.
    this.targets.forEach((mesh, index) => {
      const down = game ? game.targets[index] : false;
      this.targetDrop[index] += ((down ? 1 : 0) - this.targetDrop[index]) * Math.min(1, dt * (down ? 30 : 14));
      mesh.position.y = 0.26 - this.targetDrop[index] * 0.56;
    });
    this.standups.forEach((mesh, index) => {
      const since = game ? time - game.flash.standups[index] : 9;
      mesh.rotation.z = since < 0.4 ? Math.sin(since * 50) * 0.18 * (1 - since / 0.4) : 0;
    });

    if (game) this.spinner.rotation.x = -game.spinner.angle;
    const holeSince = game ? time - game.flash.hole : 9;
    this.hole.uniforms.time.value = now;
    this.hole.uniforms.boost.value = Math.max(0, 1 - holeSince / 1.2) + (game?.lockLit || game?.multiball ? 0.25 + 0.25 * Math.sin(now * 6) : 0);

    // The plunger pulls back, squashing its spring.
    const top = game ? plungerTop(game) : PLUNGER_REST;
    this.plunger.position.z = wz(top);
    this.spring.position.z = wz(top) + 0.2;
    this.spring.scale.z = Math.max(0.1, top + 0.4);

    this.updateBalls(game, dt);
    this.updateLamps(game, now);

    // A little camera shake on big moments.
    this.placeCamera();
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 3);
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.25;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.15;
    }

    if (this.composer && this.quality >= 1) {
      if (this.bloom) this.bloom.strength = this.quality >= 2 ? 0.6 : 0.45;
      this.composer.render(dt);
    } else this.renderer.render(this.scene, this.camera);
  }

  private react(event: GameEvent, game: Game | null) {
    const time = game?.time ?? 0;
    switch (event.kind) {
      case "multiball":
      case "jackpot":
      case "superJackpot":
      case "galaxyMaster":
      case "skillShot":
        this.showUntil = this.clock + 1.4;
        this.shake = Math.max(this.shake, 0.6);
        break;
      case "tilt":
        this.shake = 1;
        break;
      case "bumper":
        this.shake = Math.max(this.shake, 0.08);
        break;
      case "inlane":
        this.laneFlash.inlane[event.index] = time;
        break;
      case "outlane":
        this.laneFlash.outlane[event.index] = time;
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
      let lift = BALL_RADIUS;
      if (ball.state === "hole") {
        scale = Math.max(0.15, 1 - ball.holeTime / 0.55);
        lift = BALL_RADIUS * scale - (1 - scale) * 0.3;
      }
      mesh.visible = true;
      mesh.scale.setScalar(scale);
      mesh.position.set(wx(ball.x), lift, wz(ball.y));
      mesh.rotation.x += (-ball.vy * dt) / BALL_RADIUS;
      mesh.rotation.z += (-ball.vx * dt) / BALL_RADIUS;
      shadow.visible = ball.state !== "hole";
      shadow.position.set(wx(ball.x) + 0.08, 0.008, wz(ball.y) - 0.05);
      // A glowing trail behind a fast ball, spaced by time so it looks the same at any frame rate.
      const history = this.history.get(ball.id) ?? [];
      history.unshift({ x: ball.x, y: ball.y, t: this.clock });
      while (history.length > 2 && history[history.length - 1].t < this.clock - 0.15) history.pop();
      this.history.set(ball.id, history);
      const speed = Math.hypot(ball.vx, ball.vy);
      const show = speed > 16 && ball.state === "play";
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
    if (game.tilted) {
      for (const lamp of this.lamps) levels.set(lamp.id, 0);
      return levels;
    }
    const t = game.time;
    levels.set("shootAgain", game.extraBalls > 0 ? 1 : t < game.ballSaveUntil || !game.launchedThisBall ? blink(game.ballSaveUntil - t < 3 ? 6 : 2) : 0);
    for (let m = 2; m <= 6; m += 1) levels.set(`bonus${m}`, game.bonusMultiplier >= m ? 1 : 0);
    levels.set("extraBall", game.extraBallLit ? blink(3) : 0);
    levels.set("lock1", game.locks >= 1 ? 1 : game.lockLit && game.locks === 0 ? blink(3) : 0);
    levels.set("lock2", game.locks >= 2 ? 1 : game.lockLit && game.locks === 1 ? blink(3) : 0);
    levels.set("lockArrow", game.lockLit || game.multiball ? blink(game.multiball ? 6 : 4) : 0);
    for (const mission of MISSIONS) {
      const done = game.missionsDone.includes(mission.id);
      levels.set(`mission-${mission.id}`, done ? 1 : game.mission === mission.id ? blink(2.5) : 0);
    }
    levels.set("orbitArrow", game.multiball ? blink(6) : game.mission === "mercury" ? blink(2.5) : Math.max(0, 1 - (t - game.flash.orbit) / 0.6));
    game.targets.forEach((down, index) => levels.set(`target${index}`, down ? 1 : 0));
    game.standups.forEach((lit, index) => levels.set(`comet${index}`, lit ? 1 : Math.max(0, 1 - (t - game.flash.standups[index]) / 0.3)));
    const spinnerLeft = game.superSpinnerUntil - t;
    levels.set("superSpinner", spinnerLeft > 0 ? (spinnerLeft < 5 ? blink(6) : 1) : 0);
    game.lanes.forEach((lit, index) => {
      const skill = index === game.skillLane && (t < game.skillUntil || !game.launchedThisBall);
      const flash = Math.max(0, 1 - (t - game.flash.lanes[index]) / 0.4);
      levels.set(`lane${index}`, skill ? blink(5) : Math.max(lit ? 1 : 0, flash));
    });
    [0, 1].forEach((index) => {
      levels.set(`inlane${index}`, Math.max(0, 1 - (t - this.laneFlash.inlane[index]) / 0.6));
      levels.set(`outlane${index}`, Math.max(0, 1 - (t - this.laneFlash.outlane[index]) / 0.8));
    });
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
    this.environment?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }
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
