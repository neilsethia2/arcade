import * as THREE from "three";
import { BALL_R, CUP_R, movingBars, type GolfState } from "./engine";
import type { Hole, P } from "./holes";

/**
 * Mini Golf in 3D: green carpet inside wooden rails, raised blocks, sand,
 * water, bumpers, a turning windmill, a flag in the cup, and a white ball
 * with an aiming line. Course units map straight onto 3D units.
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
    this.scene.background = new THREE.Color(night ? "#0c1430" : "#9fd8ff");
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

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.35 }));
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
    const night = this.look === "night";
    // Lawn all round.
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ map: carpetTexture(night ? "#1d4a2a" : "#5fae4a"), roughness: 1 }));
    (lawn.material as THREE.MeshStandardMaterial).map!.repeat.set(20, 20);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = -0.2;
    lawn.receiveShadow = true;
    this.course.add(lawn);
    // The playing carpet, with the islands cut out.
    const carpet = new THREE.MeshStandardMaterial({ map: carpetTexture(night ? "#1f8a4a" : "#2fbf5a"), roughness: 0.92 });
    this.course.add(flat(hole.outline, carpet, -0.2, hole.islands, 0.2));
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
    for (const patch of hole.sand) this.course.add(flat(patch, new THREE.MeshStandardMaterial({ map: carpetTexture("#e8d2a0"), roughness: 1 }), 0.006));
    for (const pond of hole.water) {
      const material = new THREE.MeshStandardMaterial({ color: "#2a8aff", roughness: 0.08, metalness: 0.2, emissive: "#0a3a7a", emissiveIntensity: 0.3, transparent: true, opacity: 0.92 });
      this.waters.push(material);
      this.course.add(flat(pond, material, 0.007));
    }
    // Wooden rails round the edge, and raised blocks for the islands.
    const wood = new THREE.MeshStandardMaterial({ color: night ? "#6a4428" : "#a8703e", roughness: 0.7 });
    const cap = new THREE.MeshStandardMaterial({ color: "#f0e6d6", roughness: 0.5 });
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
    edges(hole.outline, true);
    for (const island of hole.islands) {
      const block = flat(island, new THREE.MeshStandardMaterial({ color: night ? "#7a6a5a" : "#c9b89a", roughness: 0.8 }), 0, [], 0.36);
      block.castShadow = true;
      this.course.add(block);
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
    const xs = hole.outline.map((p) => p.x);
    const ys = hole.outline.map((p) => p.y);
    const centre = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    this.camera.userData = { centre, size: Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * 1.7) };
    this.placeCamera();
    this.sun.position.set(centre.x - 6, 18, -centre.y + 10);
    this.sun.target.position.set(centre.x, 0, -centre.y);
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  private placeCamera() {
    const { centre, size } = this.camera.userData as { centre: P; size: number };
    if (!centre) return;
    const aspect = this.camera.aspect || 1.6;
    const distance = (size / Math.min(aspect, 2)) * 1.25 + 4;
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
    this.ball.position.set(state.ball.x, sinking ? -0.15 : BALL_R, -state.ball.y);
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
    for (const water of this.waters) water.emissiveIntensity = 0.25 + Math.sin(this.clock * 2) * 0.08;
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
