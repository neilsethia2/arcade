import { useCallback, useRef, useState } from "react";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myGameValue, saveGameValue, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { HALF_W, HEIGHT, LEVELS, liftBox, loadLevel, result, step, type EmberState, type Input, type Who } from "./engine";
import "./ember.css";

/**
 * Ember and Tide on screen: an old stone temple lit by torches, pools of
 * lava, water and goo that ripple and bubble, gems that bob and sparkle,
 * and two original heroes: Ember with flickering flame hair and Tide with a
 * wave of water for hair. Ember uses the arrow keys; Tide uses W A D.
 */

const TILE = 32;

type Phase = "rooms" | "playing" | "won" | "lost";

interface Look {
  wall: string;
  wallLine: string;
  stone: string;
  stoneLight: string;
  stoneDark: string;
  moss: string;
}

const LOOKS: Record<string, Look> = {
  temple: { wall: "#2b2a1c", wallLine: "#3a3826", stone: "#8a8260", stoneLight: "#b0a77c", stoneDark: "#5a5338", moss: "#6f8f3a" },
  crystal: { wall: "#181c34", wallLine: "#242a4a", stone: "#5a6a9a", stoneLight: "#8a9ad0", stoneDark: "#343e66", moss: "#7ad0ff" },
};

const starsFor = (index: number) => myGameValue("ember", `stars${index}`) ?? 0;

export function EmberGame() {
  const skin = useSkin("ember");
  const look = LOOKS[skin] ?? LOOKS.temple;
  const [phase, setPhase] = useState<Phase>("rooms");
  const [paused, setPaused] = useState(false);
  const [summary, setSummary] = useState<{ stars: number; gems: number; total: number; time: number; best: boolean } | null>(null);
  const [lostWho, setLostWho] = useState<Who | null>(null);
  const game = useRef<EmberState>(loadLevel(0));
  const keys = useRef({ ember: { left: false, right: false, jump: false }, tide: { left: false, right: false, jump: false } });
  const background = useRef<HTMLCanvasElement | null>(null);
  const sparks = useRef<Array<{ x: number; y: number; vx: number; vy: number; life: number; colour: string }>>([]);
  const clock = useRef(0);
  const started = useRef(false);
  const canvas = useSharpCanvas(() => {
    background.current = null;
  });

  const open = useCallback((index: number) => {
    game.current = loadLevel(index, Math.random);
    background.current = null;
    sparks.current = [];
    setSummary(null);
    setLostWho(null);
    setPaused(false);
    setPhase("playing");
    if (!started.current) {
      started.current = true;
      countPlay("ember");
    }
  }, []);

  const unlocked = (index: number) => index === 0 || starsFor(index - 1) > 0;

  useEscape(
    useCallback(() => {
      if (phase === "playing") {
        setPaused((value) => !value);
        return true;
      }
      if (phase !== "rooms") {
        setPhase("rooms");
        return true;
      }
      return false;
    }, [phase]),
  );
  useLookAway(() => phase === "playing" && setPaused(true));

  useKeys(
    (event) => {
      const key = event.key;
      const k = keys.current;
      if (key === "ArrowLeft") k.ember.left = true;
      else if (key === "ArrowRight") k.ember.right = true;
      else if (key === "ArrowUp") k.ember.jump = true;
      else if (key === "a" || key === "A") k.tide.left = true;
      else if (key === "d" || key === "D") k.tide.right = true;
      else if (key === "w" || key === "W") k.tide.jump = true;
      if (event.repeat) return;
      if (key === "r" || key === "R") {
        if (phase !== "rooms") open(game.current.level);
      } else if (key === "Enter" || key === " ") {
        if (phase === "won") {
          const next = game.current.level + 1;
          if (next < LEVELS.length) open(next);
          else setPhase("rooms");
        } else if (phase === "lost") open(game.current.level);
        else if (phase === "rooms") {
          const first = LEVELS.findIndex((_, i) => starsFor(i) === 0 && unlocked(i));
          open(first < 0 ? 0 : first);
        } else if (phase === "playing" && paused) setPaused(false);
      } else if ((key === "p" || key === "P") && phase === "playing") setPaused((value) => !value);
    },
    (event) => {
      const key = event.key;
      const k = keys.current;
      if (key === "ArrowLeft") k.ember.left = false;
      else if (key === "ArrowRight") k.ember.right = false;
      else if (key === "ArrowUp") k.ember.jump = false;
      else if (key === "a" || key === "A") k.tide.left = false;
      else if (key === "d" || key === "D") k.tide.right = false;
      else if (key === "w" || key === "W") k.tide.jump = false;
    },
  );

  function burst(x: number, y: number, colour: string, count = 14) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 4;
      sparks.current.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, life: 1, colour });
    }
  }

  function tick(dt: number) {
    const state = game.current;
    const inputs: Record<Who, Input> = { ember: { ...keys.current.ember }, tide: { ...keys.current.tide } };
    for (const event of step(state, inputs, dt)) {
      if (event.kind === "jump") playSound("jump");
      else if (event.kind === "gem") {
        playSound("eat");
        const hero = state.heroes.find((h) => h.who === event.who)!;
        burst(hero.x, hero.y - 0.6, event.who === "ember" ? "#ff5a3a" : "#3ab6ff", 10);
      } else if (event.kind === "switch") playSound(event.on ? "pbTarget" : "tap");
      else if (event.kind === "door") playSound("pbLane");
      else if (event.kind === "die") {
        playSound(event.liquid === "L" ? "crash" : "drop");
        const hero = state.heroes.find((h) => h.who === event.who)!;
        burst(hero.x, hero.y - 0.4, event.who === "ember" ? "#ffb347" : "#8fd8ff", 24);
        setLostWho(event.who);
        window.setTimeout(() => setPhase("lost"), 700);
      } else if (event.kind === "win") {
        const rating = result(state);
        const previous = starsFor(state.level);
        const bestTime = myGameValue("ember", `time${state.level}`);
        if (rating.stars > previous) saveGameValue("ember", `stars${state.level}`, rating.stars);
        const best = bestTime === undefined || rating.time < bestTime;
        if (best) saveGameValue("ember", `time${state.level}`, Math.round(rating.time * 10) / 10);
        const total = LEVELS.reduce((sum, _, i) => sum + starsFor(i), 0);
        submitScore("ember", "stars", total);
        setSummary({ ...rating, best });
        playSound("bigClear");
        window.setTimeout(() => setPhase("won"), 500);
      }
    }
    for (const spark of sparks.current) {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += 9 * dt;
      spark.life -= dt * 1.4;
    }
    sparks.current = sparks.current.filter((spark) => spark.life > 0);
  }

  /** The temple's back wall and stone blocks, drawn once per room and size. */
  function paintRoom(state: EmberState, scale: number): HTMLCanvasElement {
    const paper = document.createElement("canvas");
    paper.width = state.width * TILE * scale;
    paper.height = state.height * TILE * scale;
    const ctx = paper.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.fillStyle = look.wall;
    ctx.fillRect(0, 0, state.width * TILE, state.height * TILE);
    // Back wall bricks, with carved sun and wave glyphs here and there.
    ctx.strokeStyle = look.wallLine;
    ctx.lineWidth = 2;
    for (let y = 0; y < state.height * 2; y += 1) {
      for (let x = -1; x < state.width; x += 1) {
        ctx.strokeRect(x * TILE + (y % 2) * (TILE / 2), y * (TILE / 2), TILE, TILE / 2);
      }
    }
    for (let i = 0; i < 7; i += 1) {
      const gx = ((i * 7919) % (state.width - 4)) + 2;
      const gy = ((i * 104729) % (state.height - 8)) + 2;
      ctx.strokeStyle = "rgba(255,230,160,0.07)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (i % 2) {
        ctx.arc(gx * TILE, gy * TILE, 18, 0, Math.PI * 2);
        for (let r = 0; r < 8; r += 1) {
          ctx.moveTo(gx * TILE + Math.cos((r * Math.PI) / 4) * 22, gy * TILE + Math.sin((r * Math.PI) / 4) * 22);
          ctx.lineTo(gx * TILE + Math.cos((r * Math.PI) / 4) * 30, gy * TILE + Math.sin((r * Math.PI) / 4) * 30);
        }
      } else {
        for (let w = 0; w < 3; w += 1) {
          ctx.moveTo(gx * TILE - 24, gy * TILE + w * 10);
          ctx.quadraticCurveTo(gx * TILE - 12, gy * TILE - 8 + w * 10, gx * TILE, gy * TILE + w * 10);
          ctx.quadraticCurveTo(gx * TILE + 12, gy * TILE + 8 + w * 10, gx * TILE + 24, gy * TILE + w * 10);
        }
      }
      ctx.stroke();
    }
    // Stone blocks: bevelled, with moss along any top edge that's open to the air.
    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        if (state.grid[y][x] !== "#") continue;
        const px = x * TILE;
        const py = y * TILE;
        const shade = ((x * 13 + y * 7) % 5) * 4 - 8;
        ctx.fillStyle = look.stone;
        ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = `rgba(${shade > 0 ? "255,255,255" : "0,0,0"},${Math.abs(shade) / 100})`;
        ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = look.stoneLight;
        ctx.fillRect(px, py, TILE, 3);
        ctx.fillRect(px, py, 3, TILE);
        ctx.fillStyle = look.stoneDark;
        ctx.fillRect(px, py + TILE - 3, TILE, 3);
        ctx.fillRect(px + TILE - 3, py, 3, TILE);
        const above = y > 0 ? state.grid[y - 1][x] : "#";
        if (above !== "#" && !"LWG".includes(above)) {
          ctx.fillStyle = look.moss;
          ctx.fillRect(px, py, TILE, 4);
          for (let m = 0; m < 4; m += 1) ctx.fillRect(px + 3 + m * 8, py + 4, 3, 2 + ((x + m) % 3) * 2);
        }
      }
    }
    // Doors: stone arches with the hero's sign above.
    for (const who of ["ember", "tide"] as Who[]) {
      const door = state.doors[who];
      const px = (door.x - 0.5) * TILE;
      const py = (door.y - 1.6) * TILE;
      ctx.fillStyle = look.stoneDark;
      ctx.beginPath();
      ctx.roundRect(px - 4, py - 4, TILE + 8, TILE * 1.6 + 4, [18, 18, 0, 0]);
      ctx.fill();
      ctx.fillStyle = "#120c08";
      ctx.beginPath();
      ctx.roundRect(px, py, TILE, TILE * 1.6, [14, 14, 0, 0]);
      ctx.fill();
    }
    return paper;
  }

  function drawHero(ctx: CanvasRenderingContext2D, state: EmberState, who: Who, t: number) {
    const hero = state.heroes.find((h) => h.who === who)!;
    if (hero.dead) return;
    const fire = who === "ember";
    // Drawn a little bigger than the hit box, about the size of the originals' heroes.
    ctx.save();
    ctx.translate(hero.x * TILE, hero.y * TILE);
    ctx.scale(1.3, 1.3);
    ctx.translate(-hero.x * TILE, -hero.y * TILE);
    const x = hero.x * TILE;
    const y = hero.y * TILE;
    const moving = Math.abs(hero.vx) > 0.5 && hero.grounded;
    const bob = moving ? Math.abs(Math.sin(t * 14)) * 2 : 0;
    const stretch = hero.grounded ? 1 : 1.08;
    const w = HALF_W * 2 * TILE;
    const h = HEIGHT * TILE * stretch;
    // Soft glow.
    const glow = ctx.createRadialGradient(x, y - h * 0.5, 2, x, y - h * 0.5, 34);
    glow.addColorStop(0, fire ? "rgba(255,140,40,0.35)" : "rgba(60,170,255,0.3)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - 40, y - h - 40, 80, h + 60);
    // Legs.
    ctx.fillStyle = fire ? "#7a1e0e" : "#0e3a7a";
    const step = moving ? Math.sin(t * 14) * 3 : 0;
    ctx.fillRect(x - w * 0.3 + step, y - 8, 6, 8);
    ctx.fillRect(x + w * 0.3 - 6 - step, y - 8, 6, 8);
    // Body: a rounded shape with a lighter belly.
    const body = ctx.createLinearGradient(x, y - h, x, y);
    body.addColorStop(0, fire ? "#ffb347" : "#8fe0ff");
    body.addColorStop(1, fire ? "#e0421a" : "#1f7ae0");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h + 8 - bob, w, h - 14, 10);
    ctx.fill();
    // Hair: flickering flames for Ember, a curling wave for Tide.
    const top = y - h + 10 - bob;
    if (fire) {
      for (let i = 0; i < 5; i += 1) {
        const fx = x - w / 2 + 3 + (i * (w - 6)) / 4;
        const flick = Math.sin(t * 18 + i * 1.7) * 3;
        const tall = 10 + ((i * 7) % 3) * 4 + flick;
        ctx.fillStyle = i % 2 ? "#ffd23f" : "#ff6a1a";
        ctx.beginPath();
        ctx.moveTo(fx - 5, top + 2);
        ctx.quadraticCurveTo(fx - 2 + hero.facing * -2, top - tall * 0.6, fx + hero.facing * -3, top - tall);
        ctx.quadraticCurveTo(fx + 3, top - tall * 0.4, fx + 5, top + 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = "#c8f0ff";
      ctx.beginPath();
      ctx.moveTo(x - w / 2, top + 2);
      for (let i = 0; i <= 8; i += 1) {
        const wx = x - w / 2 + (i / 8) * w;
        ctx.lineTo(wx, top - 4 - Math.sin(t * 6 + i) * 3 - (i === (hero.facing > 0 ? 2 : 6) ? 6 : 0));
      }
      ctx.lineTo(x + w / 2, top + 2);
      ctx.fill();
      // The droplet curl at the back.
      ctx.beginPath();
      ctx.arc(x - hero.facing * (w / 2), top + 4, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Face.
    const eyeX = x + hero.facing * 3;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(eyeX - 5, top + 9, 3.2, 4, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeX + 5, top + 9, 3.2, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a1a2a";
    ctx.beginPath();
    ctx.arc(eyeX - 5 + hero.facing, top + 10, 1.8, 0, Math.PI * 2);
    ctx.arc(eyeX + 5 + hero.facing, top + 10, 1.8, 0, Math.PI * 2);
    ctx.fill();
    if (hero.inDoor) {
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = "700 12px Fredoka, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✓", x, top - 16);
    }
    ctx.restore();
  }

  function draw() {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const state = game.current;
    const scale = element.width / (state.width * TILE);
    const t = clock.current / 1000;
    if (!background.current) background.current = paintRoom(state, scale);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(background.current, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    // Doors glow and open when their hero is inside.
    for (const who of ["ember", "tide"] as Who[]) {
      const door = state.doors[who];
      const hero = state.heroes.find((h) => h.who === who)!;
      const px = (door.x - 0.5) * TILE;
      const py = (door.y - 1.6) * TILE;
      const fire = who === "ember";
      ctx.fillStyle = hero.inDoor ? (fire ? "rgba(255,150,60,0.55)" : "rgba(80,180,255,0.55)") : fire ? "rgba(180,60,20,0.4)" : "rgba(30,90,170,0.4)";
      ctx.beginPath();
      ctx.roundRect(px + 3, py + 3, TILE - 6, TILE * 1.6 - 3, [12, 12, 0, 0]);
      ctx.fill();
      // The sign: a flame or a droplet.
      ctx.fillStyle = fire ? "#ff7a2a" : "#4ab8ff";
      ctx.beginPath();
      const cx = px + TILE / 2;
      const cy = py + 18;
      if (fire) {
        ctx.moveTo(cx, cy - 10);
        ctx.quadraticCurveTo(cx + 9, cy + 2, cx, cy + 8);
        ctx.quadraticCurveTo(cx - 9, cy + 2, cx, cy - 10);
      } else {
        ctx.moveTo(cx, cy - 10);
        ctx.quadraticCurveTo(cx + 8, cy, cx + 7, cy + 3);
        ctx.arc(cx, cy + 3, 7, 0, Math.PI);
        ctx.quadraticCurveTo(cx - 8, cy, cx, cy - 10);
      }
      ctx.fill();
    }

    // Pools: a rippling surface over a glowing body.
    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        const char = state.grid[y][x];
        if (!"LWG".includes(char)) continue;
        const px = x * TILE;
        const py = y * TILE;
        const colours = char === "L" ? ["#ff5a1a", "#ffb347", "#c81e0a"] : char === "W" ? ["#2a8aff", "#9fe0ff", "#1a4ab0"] : ["#4ad02a", "#c8ff6a", "#1f7a1a"];
        ctx.fillStyle = look.stone;
        ctx.fillRect(px, py + TILE * 0.25, TILE, TILE * 0.75);
        const body = ctx.createLinearGradient(0, py + 8, 0, py + TILE);
        body.addColorStop(0, colours[0]);
        body.addColorStop(1, colours[2]);
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(px, py + TILE * 0.55);
        for (let i = 0; i <= 8; i += 1) ctx.lineTo(px + (i / 8) * TILE, py + 9 + Math.sin(t * 3 + x * 1.3 + i * 0.8) * 2.2);
        ctx.lineTo(px + TILE, py + TILE * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = colours[1];
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 8; i += 1) {
          const wx = px + (i / 8) * TILE;
          const wy = py + 9 + Math.sin(t * 3 + x * 1.3 + i * 0.8) * 2.2;
          if (i === 0) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.stroke();
        // Bubbles in lava and goo.
        if (char !== "W" && Math.sin(t * 2 + x * 3.1) > 0.6) {
          ctx.fillStyle = colours[1];
          ctx.beginPath();
          ctx.arc(px + 10 + ((x * 7) % 12), py + 10 - ((t * 20 + x * 5) % 6), 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // A glow above lava.
        if (char === "L") {
          const glow = ctx.createLinearGradient(0, py - TILE, 0, py + 10);
          glow.addColorStop(0, "rgba(255,120,40,0)");
          glow.addColorStop(1, "rgba(255,120,40,0.25)");
          ctx.fillStyle = glow;
          ctx.fillRect(px, py - TILE, TILE, TILE + 10);
        }
      }
    }

    // Plates and levers.
    for (const sw of state.switches) {
      const px = sw.x * TILE;
      const py = sw.y * TILE;
      if (sw.kind === "plate") {
        ctx.fillStyle = "#5a4a30";
        ctx.fillRect(px + 2, py + TILE - 4, TILE - 4, 4);
        ctx.fillStyle = sw.on ? "#ffd23f" : "#c8a040";
        ctx.fillRect(px + 5, py + TILE - (sw.on ? 6 : 10), TILE - 10, sw.on ? 3 : 6);
      } else {
        ctx.fillStyle = "#5a4a30";
        ctx.beginPath();
        ctx.arc(px + TILE / 2, py + TILE, 9, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = "#c8c8d0";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        const a = sw.on ? -0.6 : 0.6;
        ctx.beginPath();
        ctx.moveTo(px + TILE / 2, py + TILE - 4);
        ctx.lineTo(px + TILE / 2 + Math.sin(a) * 22, py + TILE - 4 - Math.cos(a) * 22);
        ctx.stroke();
        ctx.fillStyle = sw.on ? "#ffd23f" : "#ff5a3a";
        ctx.beginPath();
        ctx.arc(px + TILE / 2 + Math.sin(a) * 22, py + TILE - 4 - Math.cos(a) * 22, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Lifts (stone slabs with gold trim) and gates (iron bars).
    for (const lift of state.lifts) {
      const box = liftBox(lift);
      const px = box.x * TILE;
      const py = box.y * TILE;
      if (lift.kind === "gate") {
        ctx.fillStyle = "#3a3a44";
        ctx.fillRect(px + 2, py, box.w * TILE - 4, box.h * TILE);
        ctx.fillStyle = "#7a7a88";
        for (let bx = px + 5; bx < px + box.w * TILE - 4; bx += 7) ctx.fillRect(bx, py, 3, box.h * TILE);
      } else {
        ctx.fillStyle = look.stoneLight;
        ctx.fillRect(px, py, box.w * TILE, box.h * TILE);
        ctx.fillStyle = "#d8b040";
        ctx.fillRect(px, py, box.w * TILE, 3);
        ctx.fillRect(px, py + box.h * TILE - 3, box.w * TILE, 3);
      }
    }

    // Boxes.
    for (const box of state.boxes) {
      const px = box.x * TILE;
      const py = box.y * TILE;
      const size = 0.96 * TILE;
      ctx.fillStyle = look.stoneLight;
      ctx.fillRect(px, py, size, size);
      ctx.strokeStyle = look.stoneDark;
      ctx.lineWidth = 3;
      ctx.strokeRect(px + 2, py + 2, size - 4, size - 4);
      ctx.beginPath();
      ctx.moveTo(px + 4, py + 4);
      ctx.lineTo(px + size - 4, py + size - 4);
      ctx.moveTo(px + size - 4, py + 4);
      ctx.lineTo(px + 4, py + size - 4);
      ctx.stroke();
    }

    // Gems bob and glint.
    for (const gem of state.gems) {
      if (gem.taken) continue;
      const px = gem.x * TILE;
      const py = gem.y * TILE + Math.sin(t * 3 + gem.x) * 3;
      const fire = gem.who === "ember";
      ctx.fillStyle = fire ? "#ff3048" : "#2f8fff";
      ctx.beginPath();
      ctx.moveTo(px, py - 10);
      ctx.lineTo(px + 8, py - 2);
      ctx.lineTo(px, py + 10);
      ctx.lineTo(px - 8, py - 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = fire ? "#ff9aa8" : "#a8d8ff";
      ctx.beginPath();
      ctx.moveTo(px, py - 10);
      ctx.lineTo(px + 8, py - 2);
      ctx.lineTo(px, py - 2);
      ctx.closePath();
      ctx.fill();
      if (Math.sin(t * 4 + gem.x * 2) > 0.85) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(px - 1, py - 14, 2, 8);
        ctx.fillRect(px - 4, py - 11, 8, 2);
      }
    }

    drawHero(ctx, state, "ember", t);
    drawHero(ctx, state, "tide", t);

    for (const spark of sparks.current) {
      ctx.globalAlpha = Math.max(0, spark.life);
      ctx.fillStyle = spark.colour;
      ctx.fillRect(spark.x * TILE - 2, spark.y * TILE - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    // The room's name, the time and the gems.
    const taken = state.gems.filter((g) => g.taken).length;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.roundRect(TILE * 0.5, TILE * 0.3, 300, 26, 8);
    ctx.fill();
    ctx.fillStyle = "#f4ecd8";
    ctx.font = "700 15px Fredoka, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`${state.level + 1}. ${state.def.name}`, TILE * 0.5 + 10, TILE * 0.3 + 13);
    ctx.textAlign = "right";
    ctx.fillText(`◆ ${taken}/${state.gems.length}   ${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, "0")}`, TILE * 0.5 + 290, TILE * 0.3 + 13);
  }

  useAnimationLoop((elapsed) => {
    clock.current += elapsed;
    if (phase === "playing" && !paused) {
      let left = Math.min(0.05, elapsed / 1000);
      while (left > 1e-6) {
        const slice = Math.min(1 / 120, left);
        tick(slice);
        left -= slice;
      }
    }
    draw();
  });

  const state = game.current;
  return (
    <div className="ember" data-phase={paused ? "paused" : phase}>
        <div className="ember__screen">
          <canvas ref={canvas} className="ember__canvas" aria-label="Ember and Tide" />
          {phase === "rooms" && (
            <div className="ember__rooms">
              <p className="ember__title">Ember and Tide</p>
              <p className="ember__lead">Two players, one keyboard. Get both heroes to their doors. Ember (arrow keys) is safe in lava but not water; Tide (W A D) is safe in water but not lava. Nobody survives the green goo.</p>
              <div className="ember__grid">
                {LEVELS.map((level, index) => (
                  <button key={level.name} type="button" className="ember__room" disabled={!unlocked(index)} onClick={() => open(index)}>
                    <b>{index + 1}</b>
                    <span>{level.name}</span>
                    <small>{unlocked(index) ? "★".repeat(starsFor(index)) + "☆".repeat(3 - starsFor(index)) : "Locked"}</small>
                  </button>
                ))}
              </div>
              <p className="ember__note">Stars: finish the room, collect every gem, beat the time. R restarts a room, Esc pauses.</p>
            </div>
          )}
          {paused && phase === "playing" && (
            <div className="ember__card">
              <p className="ember__card-title">Paused</p>
              <div className="ember__buttons">
                <button type="button" className="gbtn gbtn--primary" onClick={() => setPaused(false)}>
                  Carry on <kbd>Space</kbd>
                </button>
                <button type="button" className="gbtn" onClick={() => setPhase("rooms")}>
                  Rooms
                </button>
              </div>
            </div>
          )}
          {phase === "lost" && (
            <div className="ember__card">
              <p className="ember__card-title">{lostWho === "ember" ? "Ember was put out" : "Tide boiled away"}</p>
              <p className="ember__card-note">Try the room again.</p>
              <button type="button" className="gbtn gbtn--primary" onClick={() => open(state.level)}>
                Restart <kbd>R</kbd>
              </button>
            </div>
          )}
          {phase === "won" && summary && (
            <div className="ember__card">
              <p className="ember__card-title">Room complete!</p>
              <p className="ember__stars">{"★".repeat(summary.stars) + "☆".repeat(3 - summary.stars)}</p>
              <p className="ember__card-note">
                Gems {summary.gems}/{summary.total} · Time {summary.time.toFixed(1)}s (target {state.def.parTime}s){summary.best ? " · best time!" : ""}
              </p>
              <div className="ember__buttons">
                {state.level + 1 < LEVELS.length && (
                  <button type="button" className="gbtn gbtn--primary" onClick={() => open(state.level + 1)}>
                    Next room <kbd>Enter</kbd>
                  </button>
                )}
                <button type="button" className="gbtn" onClick={() => open(state.level)}>
                  Play again
                </button>
                <button type="button" className="gbtn" onClick={() => setPhase("rooms")}>
                  Rooms
                </button>
              </div>
            </div>
          )}
        </div>
      <p className="ember__hint">Ember: ← → move, ↑ jump. Tide: A D move, W jump. R restarts.</p>
    </div>
  );
}
