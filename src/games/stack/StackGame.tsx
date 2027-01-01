import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import { drop, newGame, slide, type Block, type StackState } from "./engine";
import "./stack.css";

/**
 * Stack Tower: tap (or press Space) to drop the sliding block. A soft 3D
 * tower in slowly shifting colours, seen from above at an angle; sliced
 * pieces tumble away and perfect drops send out a ring of light.
 */

type Phase = "ready" | "playing" | "over";
const HEIGHT = 0.75;

interface Falling {
  mesh: THREE.Mesh;
  vy: number;
  spinX: number;
  spinZ: number;
  vx: number;
  vz: number;
}

const LOOKS = {
  pastel: { saturation: 0.55, light: 0.62, skyLight: [0.82, 0.62], glow: false },
  night: { saturation: 0.85, light: 0.55, skyLight: [0.2, 0.08], glow: true },
};

class StackScene {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
  blocks: THREE.Mesh[] = [];
  moving: THREE.Mesh | null = null;
  falling: Falling[] = [];
  rings: Array<{ mesh: THREE.Mesh; life: number }> = [];
  cameraY = 0;
  geometry = new THREE.BoxGeometry(1, HEIGHT, 1);
  look: (typeof LOOKS)["pastel"];
  environment: THREE.Texture | null = null;

  constructor(canvas: HTMLCanvasElement, look: keyof typeof LOOKS) {
    this.look = LOOKS[look];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const extensions = this.renderer.extensions;
    if (extensions.has("EXT_color_buffer_float") || extensions.has("EXT_color_buffer_half_float")) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      this.scene.environment = this.environment;
      this.scene.environmentIntensity = 0.35;
    }
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#8080a0", this.environment ? 0.9 : 1.6));
    const sun = new THREE.DirectionalLight("#ffffff", 1.6);
    sun.position.set(8, 20, 12);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 80 });
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0008;
    this.sun = sun;
    this.scene.add(sun, sun.target);
  }

  sun: THREE.DirectionalLight;

  colour(hue: number, level: number): THREE.Color {
    return new THREE.Color().setHSL(((hue + level * 5) % 360) / 360, this.look.saturation, this.look.light);
  }

  material(hue: number, level: number): THREE.MeshStandardMaterial {
    const colour = this.colour(hue, level);
    return new THREE.MeshStandardMaterial({ color: colour, roughness: 0.42, metalness: 0.05, emissive: this.look.glow ? colour : "#000000", emissiveIntensity: this.look.glow ? 0.25 : 0 });
  }

  block(block: Block, hue: number): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geometry, this.material(hue, block.level));
    mesh.scale.set(block.w, 1, block.d);
    mesh.position.set(block.x, block.level * HEIGHT, block.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  reset(state: StackState) {
    for (const mesh of [...this.blocks, ...this.falling.map((f) => f.mesh), ...this.rings.map((r) => r.mesh)]) {
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    }
    if (this.moving) this.scene.remove(this.moving);
    this.blocks = [];
    this.falling = [];
    this.rings = [];
    // The tower's base reaches down out of sight.
    const base = state.blocks[0];
    const pillar = new THREE.Mesh(this.geometry, this.material(state.hue, 0));
    pillar.scale.set(base.w, 40, base.d);
    pillar.position.set(0, -20 * HEIGHT + HEIGHT / 2, 0);
    pillar.receiveShadow = true;
    this.scene.add(pillar);
    this.blocks.push(pillar);
    this.moving = state.moving ? this.block(state.moving, state.hue) : null;
    this.cameraY = 0;
  }

  placed(state: StackState, cut: Block | null, perfect: boolean) {
    const top = state.blocks[state.blocks.length - 1];
    if (this.moving) {
      this.scene.remove(this.moving);
      (this.moving.material as THREE.Material).dispose();
    }
    this.blocks.push(this.block(top, state.hue));
    if (cut) this.fall(cut, state.hue);
    if (perfect) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.5, 0.56, 4, 1),
        new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.rotation.z = Math.PI / 4;
      ring.position.set(top.x, top.level * HEIGHT + HEIGHT / 2 + 0.01, top.z);
      ring.scale.set(Math.hypot(top.w, top.d), Math.hypot(top.w, top.d), 1);
      this.scene.add(ring);
      this.rings.push({ mesh: ring, life: 1 });
    }
    this.moving = state.moving ? this.block(state.moving, state.hue) : null;
  }

  fall(piece: Block, hue: number) {
    const mesh = this.block(piece, hue);
    this.falling.push({ mesh, vy: 0, spinX: (Math.random() - 0.5) * 3, spinZ: (Math.random() - 0.5) * 3, vx: Math.sign(piece.x) * 1.5, vz: Math.sign(piece.z) * 1.5 });
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    const view = 12.5;
    Object.assign(this.camera, { left: -view * aspect, right: view * aspect, top: view, bottom: -view });
    this.camera.updateProjectionMatrix();
  }

  render(state: StackState, dt: number) {
    if (this.moving && state.moving) this.moving.position.set(state.moving.x, state.moving.level * HEIGHT, state.moving.z);
    const topLevel = state.blocks.length - 1;
    const targetY = topLevel * HEIGHT;
    this.cameraY += (targetY - this.cameraY) * Math.min(1, dt * 3);
    this.camera.position.set(14, this.cameraY + 16, 14);
    this.camera.lookAt(0, this.cameraY - 3.5, 0);
    this.sun.position.set(8, this.cameraY + 20, 12);
    this.sun.target.position.set(0, this.cameraY, 0);
    for (const piece of this.falling) {
      piece.vy -= 30 * dt;
      piece.mesh.position.x += piece.vx * dt;
      piece.mesh.position.z += piece.vz * dt;
      piece.mesh.position.y += piece.vy * dt;
      piece.mesh.rotation.x += piece.spinX * dt;
      piece.mesh.rotation.z += piece.spinZ * dt;
    }
    this.falling = this.falling.filter((piece) => {
      if (piece.mesh.position.y > this.cameraY - 30) return true;
      this.scene.remove(piece.mesh);
      (piece.mesh.material as THREE.Material).dispose();
      return false;
    });
    for (const ring of this.rings) {
      ring.life -= dt * 1.6;
      ring.mesh.scale.multiplyScalar(1 + dt * 0.9);
      (ring.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, ring.life);
    }
    this.rings = this.rings.filter((ring) => {
      if (ring.life > 0) return true;
      this.scene.remove(ring.mesh);
      return false;
    });
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry !== this.geometry) mesh.geometry.dispose();
      if (mesh.isMesh) (mesh.material as THREE.Material).dispose();
    });
    this.geometry.dispose();
    this.environment?.dispose();
    this.renderer.dispose();
  }
}

export function StackGame() {
  const chosen = useSkin("stack");
  const skin: keyof typeof LOOKS = chosen === "night" ? "night" : "pastel";
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0);
  const [praise, setPraise] = useState<{ id: number; text: string } | null>(null);
  const [final, setFinal] = useState<{ score: number; best: boolean } | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<StackScene | null>(null);
  const state = useRef<StackState>(newGame());
  const backdrop = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const element = canvas.current;
    const view = new StackScene(element, skin);
    view.reset(state.current);
    scene.current = view;
    const fit = () => view.resize(element.clientWidth, element.clientHeight);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
      view.dispose();
      scene.current = null;
    };
  }, [skin]);

  const begin = useCallback(() => {
    state.current = newGame();
    scene.current?.reset(state.current);
    setScore(0);
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("stack");
  }, []);

  const tap = useCallback(() => {
    if (phase !== "playing") {
      begin();
      return;
    }
    if (paused) {
      setPaused(false);
      return;
    }
    const events = drop(state.current);
    for (const event of events) {
      if (event.kind === "place") {
        scene.current?.placed(state.current, event.cut, event.perfect);
        setScore(state.current.score);
        if (event.perfect) {
          playSound("stPerfect");
          setPraise({ id: Date.now(), text: event.combo >= 3 ? `Perfect ×${event.combo}` : "Perfect!" });
        } else {
          playSound("stPlace");
          if (event.cut) playSound("stSlice");
        }
      } else {
        scene.current?.fall(event.piece, state.current.hue);
        playSound("stFall");
        const best = submitScore("stack", "height", state.current.score);
        window.setTimeout(() => playSound(best ? "win" : "lose"), 500);
        window.setTimeout(() => {
          setFinal({ score: state.current.score, best });
          setPhase("over");
        }, 900);
      }
    }
  }, [phase, paused, begin]);

  useEscape(
    useCallback(() => {
      if (phase === "playing" && !state.current.over) {
        setPaused((value) => !value);
        return true;
      }
      return false;
    }, [phase]),
  );
  useLookAway(() => phase === "playing" && setPaused(true));

  useKeys((event) => {
    if (event.repeat) return;
    if (event.key === " " || event.key === "Enter" || event.key === "ArrowDown") tap();
    else if ((event.key === "p" || event.key === "P") && phase === "playing") setPaused((value) => !value);
  });

  useAnimationLoop((elapsed) => {
    const view = scene.current;
    if (!view) return;
    const seconds = Math.min(0.05, elapsed / 1000);
    if (phase === "playing" && !paused) slide(state.current, seconds);
    view.render(state.current, paused ? 0 : seconds);
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";
    // The sky behind shifts colour with the tower.
    if (backdrop.current) {
      const look = LOOKS[skin];
      const hue = (state.current.hue + state.current.blocks.length * 5 + 180) % 360;
      backdrop.current.style.background = `linear-gradient(180deg, hsl(${hue} 45% ${look.skyLight[0] * 100}%), hsl(${(hue + 40) % 360} 55% ${look.skyLight[1] * 100}%))`;
    }
  });

  return (
    <div className="stack" data-phase={paused ? "paused" : phase}>
      <div className="stack__frame" ref={backdrop} onPointerDown={tap}>
        <canvas ref={canvas} className="stack__canvas" data-drawn="no" aria-label="Stack Tower" />
        <p className="stack__score">{phase === "ready" ? "" : score}</p>
        {praise && (
          <p key={praise.id} className="stack__praise">
            {praise.text}
          </p>
        )}
        {phase === "ready" && (
          <div className="stack__card">
            <p className="stack__title">Stack Tower</p>
            <p className="stack__note">Tap or press Space to drop each block. Whatever hangs over the edge is cut off.</p>
            <p className="stack__note">Best: {myBest("stack", "height") ?? 0}</p>
            <p className="stack__go">Tap to start</p>
          </div>
        )}
        {paused && phase === "playing" && (
          <div className="stack__card">
            <p className="stack__title">Paused</p>
            <p className="stack__go">Tap to carry on</p>
          </div>
        )}
        {phase === "over" && final && (
          <div className="stack__card">
            <p className="stack__title">{final.best ? "New best!" : "Game over"}</p>
            <p className="stack__big">{final.score}</p>
            <p className="stack__note">Best: {myBest("stack", "height") ?? final.score}</p>
            <p className="stack__go">Tap to play again</p>
          </div>
        )}
      </div>
    </div>
  );
}
