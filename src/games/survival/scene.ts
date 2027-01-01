import * as THREE from "three";
import { buildCar, disposeObject } from "./CarModel";
import { DROP_TIME, SHAKE_TIME, arenaRadius, type Car, type World } from "./engine";
import { HEX_RADIUS } from "./hex";

/**
 * Draws a Survival Race world in 3D with three.js. The game rules live in
 * engine.ts; this file only turns the current state into a picture: the
 * floating hexagon arena, the cars, the sky and sea around them, a chase
 * camera behind the player and a few effects (sparks, falling tiles).
 */

export type LookId = "sunny" | "night";

interface Look {
  skyTop: string;
  skyBottom: string;
  fog: string;
  sea: string;
  tiles: [string, string, string];
  shake: string;
  sun: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  tileGlow: number;
  stars: boolean;
  exposure: number;
}

const LOOKS: Record<LookId, Look> = {
  sunny: {
    skyTop: "#3d8df5",
    skyBottom: "#cfeaff",
    fog: "#bfe0fb",
    sea: "#1aa6c9",
    tiles: ["#ffd84d", "#ff8fb1", "#7fd8ff"],
    shake: "#ff4d3d",
    sun: "#fff4dc",
    sunIntensity: 2.6,
    hemiSky: "#cfe8ff",
    hemiGround: "#5a7a8c",
    hemiIntensity: 1.1,
    tileGlow: 0,
    stars: false,
    exposure: 1.05,
  },
  night: {
    skyTop: "#04050f",
    skyBottom: "#1a1d4d",
    fog: "#0d0f2a",
    sea: "#0a1a3a",
    tiles: ["#2fe3ff", "#ff3fd1", "#8b5cff"],
    shake: "#ffffff",
    sun: "#b9c4ff",
    sunIntensity: 2.0,
    hemiSky: "#7080d0",
    hemiGround: "#202040",
    hemiIntensity: 1.2,
    tileGlow: 0.55,
    stars: true,
    exposure: 1.15,
  },
};

const TILE_HEIGHT = 1.1;

interface Spark {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
}

export class SurvivalScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.5, 900);
  private look: Look;
  private tiles: THREE.InstancedMesh | null = null;
  private tileColours: THREE.Color[] = [];
  private tileSpin: number[] = [];
  private cars = new Map<number, THREE.Group>();
  private shadows = new Map<number, THREE.Mesh>();
  private marker: THREE.Mesh;
  private crown: THREE.Group;
  private sea: THREE.Mesh;
  private sparks: Spark[] = [];
  private sparkGeometry = new THREE.OctahedronGeometry(0.22, 0);
  private dummy = new THREE.Object3D();
  private cameraTarget = new THREE.Vector3();
  private cameraPosition = new THREE.Vector3(0, 60, 60);
  private clock = 0;
  private sun: THREE.DirectionalLight;

  constructor(canvas: HTMLCanvasElement, lookId: LookId) {
    this.look = LOOKS[lookId];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.look.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.fog = new THREE.Fog(this.look.fog, 90, 320);
    this.scene.add(this.makeSky());
    if (this.look.stars) this.scene.add(this.makeStars());

    const hemi = new THREE.HemisphereLight(this.look.hemiSky, this.look.hemiGround, this.look.hemiIntensity);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(this.look.sun, this.look.sunIntensity);
    this.sun.position.set(40, 80, 25);
    this.sun.castShadow = true;
    const reach = arenaRadius() + 8;
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: 220 });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);

    this.sea = this.makeSea();
    this.scene.add(this.sea);
    this.scene.add(this.makeClouds());

    // The bobbing arrow over the player's car.
    this.marker = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.1, 4),
      new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffe14d", emissiveIntensity: 0.9 }),
    );
    this.marker.rotation.x = Math.PI;
    this.scene.add(this.marker);

    this.crown = this.makeCrown();
    this.crown.visible = false;
    this.scene.add(this.crown);
  }

  // ---------- Building ----------

  private makeSky(): THREE.Mesh {
    const geometry = new THREE.SphereGeometry(600, 32, 16);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: new THREE.Color(this.look.skyTop) }, bottom: { value: new THREE.Color(this.look.skyBottom) } },
      vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vPos;
        void main() { float h = normalize(vPos).y; float t = smoothstep(-0.15, 0.6, h); gl_FragColor = vec4(mix(bottom, top, t), 1.0); }`,
    });
    return new THREE.Mesh(geometry, material);
  }

  private makeStars(): THREE.Points {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.9 + 0.1);
      positions.set([Math.sin(phi) * Math.cos(theta) * 500, Math.cos(phi) * 500, Math.sin(phi) * Math.sin(theta) * 500], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return new THREE.Points(geometry, new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: false, fog: false }));
  }

  private makeSea(): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(1400, 1400, 80, 80);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({ color: this.look.sea, roughness: 0.25, metalness: 0.1, flatShading: true });
    const sea = new THREE.Mesh(geometry, material);
    sea.position.y = -45;
    sea.receiveShadow = false;
    return sea;
  }

  private makeClouds(): THREE.Group {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({
      color: this.look.stars ? "#2a2f66" : "#ffffff",
      roughness: 1,
      flatShading: true,
      transparent: true,
      opacity: this.look.stars ? 0.6 : 0.95,
    });
    const ball = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 16; i += 1) {
      const cloud = new THREE.Group();
      const puffs = 3 + Math.floor(Math.random() * 3);
      for (let p = 0; p < puffs; p += 1) {
        const puff = new THREE.Mesh(ball, material);
        const size = 4 + Math.random() * 5;
        puff.scale.set(size * 1.4, size, size);
        puff.position.set(p * 6 - puffs * 3, Math.random() * 2, (Math.random() - 0.5) * 5);
        cloud.add(puff);
      }
      const angle = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
      const distance = 110 + Math.random() * 120;
      cloud.position.set(Math.cos(angle) * distance, -20 + Math.random() * 30, Math.sin(angle) * distance);
      group.add(cloud);
    }
    return group;
  }

  private makeCrown(): THREE.Group {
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

  /** Builds the arena tiles and the cars for a new round. */
  setWorld(world: World): void {
    if (this.tiles) {
      this.scene.remove(this.tiles);
      this.tiles.geometry.dispose();
      (this.tiles.material as THREE.Material).dispose();
    }
    for (const group of this.cars.values()) {
      this.scene.remove(group);
      disposeObject(group);
    }
    for (const shadow of this.shadows.values()) this.scene.remove(shadow);
    this.cars.clear();
    this.shadows.clear();
    this.sparks.forEach((spark) => this.scene.remove(spark.mesh));
    this.sparks = [];
    this.crown.visible = false;

    const geometry = new THREE.CylinderGeometry(HEX_RADIUS * 0.95, HEX_RADIUS * 0.9, TILE_HEIGHT, 6);
    geometry.translate(0, -TILE_HEIGHT / 2, 0);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, flatShading: true });
    if (this.look.tileGlow > 0) {
      material.emissive = new THREE.Color("#ffffff");
      material.emissiveIntensity = this.look.tileGlow;
    }
    this.tiles = new THREE.InstancedMesh(geometry, material, world.tiles.length);
    this.tiles.receiveShadow = true;
    this.tiles.castShadow = true;
    this.tileColours = world.tiles.map((tile) => {
      const colour = new THREE.Color(this.look.tiles[tile.shade]);
      // A touch of variation so the arena doesn't look flat.
      colour.offsetHSL(0, 0, (Math.random() - 0.5) * 0.05);
      return colour;
    });
    this.tileSpin = world.tiles.map(() => (Math.random() - 0.5) * 4);
    world.tiles.forEach((_, i) => this.tiles!.setColorAt(i, this.tileColours[i]));
    this.scene.add(this.tiles);
    if (this.look.tileGlow > 0) {
      // Emissive intensity uses the instance colour, so the glow takes each tile's own colour.
      material.emissive = new THREE.Color("#000000");
      material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance = vColor.rgb * " + this.look.tileGlow.toFixed(2) + ";",
        );
      };
    }

    const shadowMaterial = new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.28, depthWrite: false });
    const shadowGeometry = new THREE.CircleGeometry(1.5, 20);
    shadowGeometry.rotateX(-Math.PI / 2);
    for (const car of world.cars) {
      const group = buildCar(car.def.style, car.paint, car.def.trim);
      this.cars.set(car.id, group);
      this.scene.add(group);
      // A soft blob under each car that stays on the ground when it jumps, so height is easy to judge.
      const blob = new THREE.Mesh(shadowGeometry, shadowMaterial);
      blob.renderOrder = 1;
      this.shadows.set(car.id, blob);
      this.scene.add(blob);
    }
    this.update(world, 0, world.cars.find((car) => car.isPlayer) ?? null, true);
  }

  // ---------- Each frame ----------

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** Brings the picture up to date with the world and draws it. `follow` is the car the camera chases (null for an overview). */
  update(world: World, dt: number, follow: Car | null, snapCamera = false): void {
    this.clock += dt;
    this.updateTiles(world);
    this.updateCars(world, dt);
    this.updateEffects(world, dt);
    this.updateCamera(follow, dt, snapCamera);
    // Gentle swell on the sea.
    this.sea.position.y = -45 + Math.sin(this.clock * 0.6) * 0.6;
    this.renderer.render(this.scene, this.camera);
  }

  private updateTiles(world: World): void {
    const mesh = this.tiles;
    if (!mesh) return;
    const flash = new THREE.Color(this.look.shake);
    const colour = new THREE.Color();
    world.tiles.forEach((tile, i) => {
      const d = this.dummy;
      d.position.set(tile.x, 0, tile.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      let tint = 0;
      if (tile.state === "shaking") {
        const strength = 0.05 + (tile.timer / SHAKE_TIME) * 0.18;
        d.position.x += Math.sin(this.clock * 70 + i) * strength;
        d.position.z += Math.cos(this.clock * 63 + i * 1.7) * strength;
        d.position.y -= (tile.timer / SHAKE_TIME) * 0.15;
        tint = Math.min(1, tile.timer / SHAKE_TIME) * 0.75;
      } else if (tile.state === "dropping") {
        const t = tile.timer;
        d.position.y = -0.15 - 0.5 * 32 * t * t;
        d.rotation.set(t * this.tileSpin[i], 0, t * this.tileSpin[i] * 0.7);
        const shrink = Math.max(0.001, 1 - (t / DROP_TIME) * 0.6);
        d.scale.set(shrink, shrink, shrink);
        tint = 0.75;
      } else if (tile.state === "gone") {
        d.scale.set(0.0001, 0.0001, 0.0001);
        d.position.y = -200;
      }
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      colour.copy(this.tileColours[i]).lerp(flash, tint);
      mesh.setColorAt(i, colour);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private updateCars(world: World, dt: number): void {
    for (const car of world.cars) {
      const group = this.cars.get(car.id);
      const blob = this.shadows.get(car.id);
      if (!group || !blob) continue;
      group.visible = car.alive;
      blob.visible = car.alive && !car.falling && car.y > -0.5;
      if (!car.alive) continue;
      group.position.set(car.x, car.y, car.z);
      // three.js turns anticlockwise looking down, the engine measures heading from +x towards +z.
      group.rotation.set(0, -car.heading, 0);
      // Nose up while rising, down while dropping; tumble when falling out.
      if (!car.grounded) group.rotation.z = Math.max(-0.5, Math.min(0.35, car.vy * 0.03));
      if (car.falling) {
        group.rotation.x = Math.sin(this.clock * 3 + car.id) * 0.8;
        group.rotation.z = -0.6;
      }
      // The blob only shows in the air (the sun's shadow does the job on the ground).
      blob.position.set(car.x, 0.03, car.z);
      const height = Math.max(0, car.y);
      blob.visible = blob.visible && height > 0.15;
      blob.scale.setScalar(1 / (1 + height * 0.12));
      // Spin the wheels and animate the special parts.
      const spin = car.speed * dt * 2.4;
      group.children.forEach((child) => {
        if (child.name === "wheel") child.rotation.z -= spin;
        if (child.name === "flame") child.scale.setScalar(0.8 + Math.random() * 0.5);
        if (child.name === "hover") child.position.y = 0.32 + Math.sin(this.clock * 8 + car.id) * 0.05;
      });
    }
  }

  private updateEffects(world: World, dt: number): void {
    for (const event of world.events) {
      if (event.kind === "ram") this.burst(event.x, 1.2, event.z, Math.min(18, 6 + event.strength), ["#ffffff", "#ffe14d", "#ff8a3d"]);
      if (event.kind === "tileDrop" && Math.random() < 0.5) this.burst(event.x, 0, event.z, 3, [this.look.tiles[event.shade]]);
    }
    const gravity = 22;
    this.sparks = this.sparks.filter((spark) => {
      spark.life -= dt;
      spark.velocity.y -= gravity * dt;
      spark.mesh.position.addScaledVector(spark.velocity, dt);
      spark.mesh.rotation.x += dt * 8;
      spark.mesh.scale.setScalar(Math.max(0.01, spark.life * 1.6));
      if (spark.life <= 0) {
        this.scene.remove(spark.mesh);
        (spark.mesh.material as THREE.Material).dispose();
        return false;
      }
      return true;
    });

    const player = world.cars.find((car) => car.isPlayer);
    this.marker.visible = !!player && player.alive && !player.falling && world.winner === null;
    if (player && this.marker.visible) {
      const height = player.def.style === "monster" ? 5.2 : player.def.style === "bus" || player.def.style === "jeep" ? 4.2 : 3.6;
      this.marker.position.set(player.x, player.y + height + Math.sin(this.clock * 4) * 0.25, player.z);
      this.marker.rotation.y += dt * 2;
    }

    if (world.winner !== null) {
      const winner = world.cars[world.winner];
      this.crown.visible = true;
      this.crown.position.set(winner.x, winner.y + (winner.def.style === "monster" ? 4.6 : 3.4) + Math.sin(this.clock * 3) * 0.2, winner.z);
      this.crown.rotation.y += dt * 1.5;
    }
  }

  private burst(x: number, y: number, z: number, count: number, colours: string[]): void {
    for (let i = 0; i < count; i += 1) {
      const material = new THREE.MeshBasicMaterial({ color: colours[i % colours.length] });
      const mesh = new THREE.Mesh(this.sparkGeometry, material);
      mesh.position.set(x, y, z);
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 7;
      this.sparks.push({ mesh, velocity: new THREE.Vector3(Math.cos(angle) * speed, 5 + Math.random() * 7, Math.sin(angle) * speed), life: 0.5 + Math.random() * 0.4 });
      this.scene.add(mesh);
    }
  }

  private updateCamera(follow: Car | null, dt: number, snap: boolean): void {
    const wantPosition = new THREE.Vector3();
    const wantTarget = new THREE.Vector3();
    if (follow && follow.alive && !follow.falling) {
      const back = 11;
      const up = 7;
      wantPosition.set(follow.x - Math.cos(follow.heading) * back, Math.max(0, follow.y) * 0.5 + up, follow.z - Math.sin(follow.heading) * back);
      wantTarget.set(follow.x + Math.cos(follow.heading) * 6, Math.max(0, follow.y) * 0.5 + 0.5, follow.z + Math.sin(follow.heading) * 6);
    } else if (follow && follow.falling) {
      // Watch your car drop away.
      wantPosition.copy(this.cameraPosition);
      wantTarget.set(follow.x, follow.y, follow.z);
    } else {
      // Slowly circle the whole arena.
      const angle = this.clock * 0.12;
      const distance = arenaRadius() * 1.35;
      wantPosition.set(Math.cos(angle) * distance, arenaRadius() * 1.05, Math.sin(angle) * distance);
      wantTarget.set(0, -4, 0);
    }
    if (snap) {
      this.cameraPosition.copy(wantPosition);
      this.cameraTarget.copy(wantTarget);
    } else {
      const ease = 1 - Math.exp(-dt * 5);
      this.cameraPosition.lerp(wantPosition, ease);
      this.cameraTarget.lerp(wantTarget, 1 - Math.exp(-dt * 8));
    }
    this.camera.position.copy(this.cameraPosition);
    this.camera.lookAt(this.cameraTarget);
  }

  dispose(): void {
    this.setWorldEmpty();
    this.renderer.dispose();
  }

  private setWorldEmpty(): void {
    for (const group of this.cars.values()) disposeObject(group);
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose?.();
    });
  }
}

/**
 * A small turntable scene for the garage: one car slowly turning on a
 * hexagon plinth.
 */
export class GarageScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.5, 200);
  private car: THREE.Group | null = null;
  private turn = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#667788", 1.3));
    const key = new THREE.DirectionalLight("#ffffff", 2.4);
    key.position.set(6, 10, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    this.scene.add(key);
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.3, 3.5, 0.5, 6),
      new THREE.MeshStandardMaterial({ color: "#ffd84d", roughness: 0.5, flatShading: true }),
    );
    plinth.position.y = -0.25;
    plinth.receiveShadow = true;
    this.scene.add(plinth);
    this.camera.position.set(9.4, 5, 9.4);
    this.camera.lookAt(0, 0.9, 0);
  }

  show(style: Parameters<typeof buildCar>[0], paint: string, trim: string): void {
    if (this.car) {
      this.scene.remove(this.car);
      disposeObject(this.car);
    }
    this.car = buildCar(style, paint, trim);
    this.car.rotation.y = this.turn;
    this.scene.add(this.car);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  render(dt: number): void {
    this.turn += dt * 0.6;
    if (this.car) this.car.rotation.y = this.turn;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.car) disposeObject(this.car);
    this.renderer.dispose();
  }
}
