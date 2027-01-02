import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myGameValue, saveGameValue, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { nearby, useNearbyState } from "../../services/nearby";
import { NearbyBar, NearbyLobby, useLeaveNearbyOnExit, useLockstep, useSnapshots } from "../nearby";
import type { EmberEvent } from "./engine";
import { HALF_W, HEIGHT, LEVELS, loadLevel, moverRect, result, slopeSurface, step, type Colour, type EmberState, type Hero, type Input, type Who } from "./engine";
import { TREE, TREE_HEIGHT } from "./levels";
import "./ember.css";

/**
 * Fireball and Water Girl on screen: a forest temple of sandy stone bricks
 * with black outlines over a dark brick back wall, vines and sprouts on the
 * ledges, shallow pools of lava, water and goo, coloured barriers, buttons
 * and levers, hanging planks and pulleys on chains, fans, stone blocks and
 * balls, glowing gems and two original heroes. Fireball uses the arrow keys;
 * Water Girl uses W A D.
 */

const TILE = 32;

type Phase = "map" | "playing" | "won" | "lost";

/** Nearby: Fireball on the host's Mac, Water Girl on the guest's. The host picks levels and runs the game. */
type NearbyMove = { type: "open"; level: number; flip: boolean };
type EmberSnap = Omit<EmberState, "grid" | "def" | "doors" | "width" | "height">;

interface Look {
  wall: string;
  wallLine: string;
  stone: string;
  brick: string;
  outline: string;
  leaf: string;
  leafDark: string;
}

const LOOKS: Record<string, Look> = {
  temple: { wall: "#3a3c1c", wallLine: "#2d2f14", stone: "#a89c64", brick: "#8e8450", outline: "#14130a", leaf: "#5aa032", leafDark: "#2f6a1c" },
  crystal: { wall: "#1a1f3a", wallLine: "#12162c", stone: "#7a88b8", brick: "#66739e", outline: "#0a0c18", leaf: "#7ad0ff", leafDark: "#3a7ab0" },
};

export const PAINT: Record<Colour, string> = {
  red: "#e8322a",
  blue: "#2a62e8",
  green: "#3ac83a",
  purple: "#b03ad8",
  yellow: "#f2d21a",
  white: "#f4f4f4",
  orange: "#ff8a1a",
};

const NAMES: Record<Who, string> = { ember: "Fireball", tide: "Water Girl" };
const starsFor = (index: number) => myGameValue("ember", `lv${index}`) ?? 0;
const unlocked = (index: number) => index === 0 || TREE[index].after.some((parent) => starsFor(parent) > 0);

/** Which sides of a tile are solid all the way along: top, right, bottom, left. */
function sides(char: string): [boolean, boolean, boolean, boolean] {
  switch (char) {
    case "#":
    case "L":
    case "W":
    case "G":
      return [char === "#", true, true, true];
    case "/":
      return [false, true, true, false];
    case "\\":
      return [false, false, true, true];
    case "F":
      return [true, false, false, true];
    case "7":
      return [true, true, false, false];
    default:
      return [false, false, false, false];
  }
}

/** A repeatable pseudo-random number for decorations. */
const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export function EmberGame() {
  const skin = useSkin("ember");
  const look = LOOKS[skin] ?? LOOKS.temple;
  const [phase, setPhase] = useState<Phase>("map");
  const [paused, setPaused] = useState(false);
  const [summary, setSummary] = useState<{ stars: number; gems: number; total: number; time: number; best: boolean } | null>(null);
  const [lostWho, setLostWho] = useState<{ who: Who; liquid: string } | null>(null);
  const game = useRef<EmberState>(loadLevel(0));
  const keys = useRef({ ember: { left: false, right: false, jump: false }, tide: { left: false, right: false, jump: false } });
  const background = useRef<{ back: HTMLCanvasElement; front: HTMLCanvasElement } | null>(null);
  const sparks = useRef<Array<{ x: number; y: number; vx: number; vy: number; life: number; colour: string }>>([]);
  const clock = useRef(0);
  const started = useRef(false);
  const canvas = useSharpCanvas(() => {
    background.current = null;
  });
  const treeBox = useRef<HTMLDivElement>(null);
  // The map's full height in pixels: the visible box shows 60 map units, the rest scrolls.
  // Measured in code because Safari can't size a percentage height inside a scrolling flex box.
  const [treePx, setTreePx] = useState(0);
  useLayoutEffect(() => {
    const box = treeBox.current;
    if (phase !== "map" || !box) return undefined;
    // At least 7.5 pixels per map unit, so neighbouring levels (9 to 10 units apart) never overlap.
    const fit = () => setTreePx(Math.round(Math.max((box.clientHeight * TREE_HEIGHT) / 60, TREE_HEIGHT * 7.5)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [phase]);

  // The map is taller than the screen: scroll to the highest level that is open but not yet finished.
  useLayoutEffect(() => {
    const box = treeBox.current;
    if (phase !== "map" || !box) return;
    let target = 0;
    LEVELS.forEach((_, i) => {
      if (unlocked(i) && (starsFor(i) === 0 || i === 0)) target = i;
    });
    const y = (TREE[target].y / TREE_HEIGHT) * box.scrollHeight;
    box.scrollTop = Math.max(0, y - box.clientHeight / 2);
  }, [phase, treePx > 0]);

  const link = useNearbyState();
  useLeaveNearbyOnExit();
  const [together, setTogether] = useState(false);
  const online = together && link.phase === "playing" && link.game === "ember";
  const hosting = online && link.isHost;
  const guest = online && !link.isHost;
  const net = useSnapshots<EmberSnap, Input>(online);
  const sentKeys = useRef("");
  /** On a nearby Mac, both key sets move this Mac's own hero. */
  const mine: Who = link.mySeat === 0 ? "ember" : "tide";
  const seatName = (seat: number) => link.seats.find((x) => x.seat === seat)?.name ?? (seat === 0 ? "Fireball" : "Water Girl");

  const open = useCallback((index: number, flip?: boolean) => {
    game.current = loadLevel(index, flip === undefined ? Math.random : () => (flip ? 0 : 1));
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

  // Nearby: the host opens a level on both Macs at once.
  const actNearby = useLockstep<NearbyMove>(online, (move) => open(move.level, move.flip));
  const openLevel = (index: number) => {
    if (!online) open(index);
    else actNearby({ type: "open", level: index, flip: Math.random() < 0.5 });
  };
  useEffect(() => {
    if (online) setPhase("map");
  }, [online, link.seed]);

  useEscape(
    useCallback(() => {
      if (phase === "playing" && together) return false;
      if (phase === "playing") {
        setPaused((value) => !value);
        return true;
      }
      if (phase !== "map") {
        setPhase("map");
        return true;
      }
      return false;
    }, [phase]),
  );
  // A nearby game can't pause on one Mac only.
  useLookAway(() => phase === "playing" && !together && setPaused(true));

  const nextLevel = () => {
    const here = game.current.level;
    const after = TREE.findIndex((node, i) => i > here && node.after.includes(here) && starsFor(i) === 0);
    return after >= 0 ? after : here + 1 < LEVELS.length ? here + 1 : -1;
  };

  useKeys(
    (event) => {
      const key = event.key;
      const k = keys.current;
      if (online) {
        // Either key set moves this Mac's own hero.
        const h = k[mine];
        if (key === "ArrowLeft" || key === "a" || key === "A") h.left = true;
        else if (key === "ArrowRight" || key === "d" || key === "D") h.right = true;
        else if (key === "ArrowUp" || key === "w" || key === "W") h.jump = true;
      } else if (key === "ArrowLeft") k.ember.left = true;
      else if (key === "ArrowRight") k.ember.right = true;
      else if (key === "ArrowUp") k.ember.jump = true;
      else if (key === "a" || key === "A") k.tide.left = true;
      else if (key === "d" || key === "D") k.tide.right = true;
      else if (key === "w" || key === "W") k.tide.jump = true;
      if (event.repeat) return;
      if (together && !online) return;
      if (key === "r" || key === "R") {
        if (phase !== "map") openLevel(game.current.level);
      } else if (key === "Enter" || key === " ") {
        if (phase === "won") {
          const next = nextLevel();
          if (next >= 0 && unlocked(next)) openLevel(next);
          else setPhase("map");
        } else if (phase === "lost") openLevel(game.current.level);
        else if (phase === "map") {
          if (online && !link.isHost) return;
          const first = LEVELS.findIndex((_, i) => starsFor(i) === 0 && unlocked(i));
          openLevel(first < 0 ? 0 : first);
        } else if (phase === "playing" && paused) setPaused(false);
      } else if ((key === "p" || key === "P") && phase === "playing" && !together) setPaused((value) => !value);
    },
    (event) => {
      const key = event.key;
      const k = keys.current;
      if (online) {
        const h = k[mine];
        if (key === "ArrowLeft" || key === "a" || key === "A") h.left = false;
        else if (key === "ArrowRight" || key === "d" || key === "D") h.right = false;
        else if (key === "ArrowUp" || key === "w" || key === "W") h.jump = false;
        return;
      }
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
    // Nearby host: Water Girl moves with the guest's keys.
    const inputs: Record<Who, Input> = { ember: { ...keys.current.ember }, tide: hosting ? { ...(net.inputs.current[1] ?? { left: false, right: false, jump: false }) } : { ...keys.current.tide } };
    const events = step(state, inputs, dt);
    if (hosting) {
      const { grid: _grid, def: _def, doors: _doors, width: _width, height: _height, ...dynamic } = state;
      net.share(() => dynamic, events.filter((e) => e.kind !== "land"), false, 20);
    }
    handleEvents(state, events, dt);
  }

  /** Sounds, sparks, stars and the end of the level, for the host's own steps or a guest's snapshots. */
  function handleEvents(state: EmberState, events: EmberEvent[], dt: number) {
    for (const event of events) {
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
        setLostWho({ who: event.who, liquid: event.liquid });
        window.setTimeout(() => setPhase("lost"), 700);
      } else if (event.kind === "win") {
        const rating = result(state);
        const previous = starsFor(state.level);
        const bestTime = myGameValue("ember", `lt${state.level}`);
        if (rating.stars > previous) saveGameValue("ember", `lv${state.level}`, rating.stars);
        const best = bestTime === undefined || rating.time < bestTime;
        if (best) saveGameValue("ember", `lt${state.level}`, Math.round(rating.time * 10) / 10);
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

  /** The temple, drawn once per level and size: the back wall, and the stone and doors in front (barriers slide away behind the stone). */
  function paintRoom(state: EmberState, scale: number): { back: HTMLCanvasElement; front: HTMLCanvasElement } {
    const W = state.width * TILE;
    const H = state.height * TILE;
    const layer = () => {
      const paper = document.createElement("canvas");
      paper.width = Math.round(W * scale);
      paper.height = Math.round(H * scale);
      const c = paper.getContext("2d")!;
      c.scale(scale, scale);
      return { paper, c };
    };
    const backLayer = layer();
    const frontLayer = layer();
    let ctx = backLayer.c;
    // Back wall: dark bricks with a faint glow in the middle.
    ctx.fillStyle = look.wall;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = look.wallLine;
    ctx.lineWidth = 2;
    for (let y = 0; y < state.height * 2; y += 1) {
      for (let x = -1; x < state.width / 1.5 + 1; x += 1) ctx.strokeRect(x * TILE * 1.5 + (y % 2) * TILE * 0.75, y * (TILE / 2), TILE * 1.5, TILE / 2);
    }
    const glow = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7);
    glow.addColorStop(0, "rgba(255,240,180,0.06)");
    glow.addColorStop(1, "rgba(0,0,0,0.35)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx = frontLayer.c;

    // The stone: every solid tile's shape in one path.
    const stone = new Path2D();
    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        const c = state.grid[y][x];
        const px = x * TILE;
        const py = y * TILE;
        if (c === "#") stone.rect(px, py, TILE, TILE);
        else if ("LWG".includes(c)) stone.rect(px, py + TILE * 0.25, TILE, TILE * 0.75);
        else if (c === "/" || c === "\\" || c === "F" || c === "7") {
          const pts = { "/": [[0, 1], [1, 0], [1, 1]], "\\": [[0, 0], [1, 1], [0, 1]], F: [[0, 0], [1, 0], [0, 1]], "7": [[0, 0], [1, 0], [1, 1]] }[c]!;
          stone.moveTo(px + pts[0][0] * TILE, py + pts[0][1] * TILE);
          for (const p of pts.slice(1)) stone.lineTo(px + p[0] * TILE, py + p[1] * TILE);
          stone.closePath();
        }
      }
    }
    ctx.fillStyle = look.stone;
    ctx.fill(stone);
    ctx.save();
    ctx.clip(stone);
    ctx.strokeStyle = look.brick;
    ctx.lineWidth = 1.5;
    for (let y = 0; y < state.height * 2; y += 1) {
      ctx.beginPath();
      ctx.moveTo(0, y * (TILE / 2));
      ctx.lineTo(W, y * (TILE / 2));
      ctx.stroke();
      for (let x = 0; x < state.width + 1; x += 1) {
        const bx = x * TILE + (y % 2) * (TILE / 2);
        ctx.beginPath();
        ctx.moveTo(bx, y * (TILE / 2));
        ctx.lineTo(bx, (y + 1) * (TILE / 2));
        ctx.stroke();
      }
    }
    // A little light along the top of the stone.
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // Black outlines wherever stone meets air.
    ctx.strokeStyle = look.outline;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    const solid = (x: number, y: number, side: number) => {
      if (x < 0 || y < 0 || x >= state.width || y >= state.height) return true;
      return sides(state.grid[y][x])[side];
    };
    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        const c = state.grid[y][x];
        const [t, r, b, l] = sides(c);
        const px = x * TILE;
        const py = y * TILE;
        const pool = "LWG".includes(c);
        const top = pool ? py + TILE * 0.25 : py;
        if (t && !solid(x, y - 1, 2)) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + TILE, py);
        }
        if (b && !solid(x, y + 1, 0)) {
          ctx.moveTo(px, py + TILE);
          ctx.lineTo(px + TILE, py + TILE);
        }
        if (r && !solid(x + 1, y, 3)) {
          ctx.moveTo(px + TILE, top);
          ctx.lineTo(px + TILE, py + TILE);
        }
        if (l && !solid(x - 1, y, 1)) {
          ctx.moveTo(px, top);
          ctx.lineTo(px, py + TILE);
        }
        // The lip of stone beside a pool.
        if (c === "#" && x + 1 < state.width && "LWG".includes(state.grid[y][x + 1])) {
          ctx.moveTo(px + TILE, py);
          ctx.lineTo(px + TILE, py + TILE * 0.25);
        }
        if (c === "#" && x > 0 && "LWG".includes(state.grid[y][x - 1])) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + TILE * 0.25);
        }
        if (c === "/" || c === "F") {
          ctx.moveTo(px, py + (c === "/" ? TILE : TILE));
          ctx.lineTo(px + TILE, py + (c === "/" ? 0 : 0));
        }
        if (c === "\\" || c === "7") {
          ctx.moveTo(px, py);
          ctx.lineTo(px + TILE, py + TILE);
        }
      }
    }
    ctx.stroke();

    // Sprouts and leaves on open tops, vines hanging under some ledges.
    for (let y = 1; y < state.height; y += 1) {
      for (let x = 1; x < state.width - 1; x += 1) {
        const c = state.grid[y][x];
        const above = state.grid[y - 1][x];
        const h = hash(x, y);
        if (c === "#" && above === "." && h < 0.22) {
          const px = x * TILE + 6 + h * 60;
          const py = y * TILE;
          ctx.fillStyle = h < 0.1 ? look.leaf : look.leafDark;
          ctx.strokeStyle = look.leafDark;
          ctx.lineWidth = 2;
          if (h < 0.11) {
            // A curly sprout.
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.quadraticCurveTo(px - 3, py - 10, px + 2, py - 16);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(px + 4, py - 15, 4, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // A clump of leaves.
            for (let i = 0; i < 3; i += 1) {
              ctx.beginPath();
              ctx.ellipse(px + i * 5 - 5, py - 3, 5, 3.5, (i - 1) * 0.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        const below = y + 1 < state.height ? state.grid[y + 1][x] : "#";
        if (c === "#" && below === "." && h > 0.9) {
          ctx.strokeStyle = look.leaf;
          ctx.globalAlpha = 0.7;
          ctx.lineWidth = 2;
          for (let i = 0; i < 4; i += 1) {
            ctx.beginPath();
            ctx.moveTo(x * TILE + 8 + i * 4, (y + 1) * TILE);
            ctx.quadraticCurveTo(x * TILE + 4 + i * 5, (y + 1) * TILE + 14, x * TILE + 8 + i * 4, (y + 1) * TILE + 22 + i * 3);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
    }

    // Doors: tall stone frames.
    for (const who of ["ember", "tide"] as Who[]) {
      const door = state.doors[who];
      const px = (door.x - 0.62) * TILE;
      const py = (door.y - 1.9) * TILE;
      ctx.fillStyle = look.stone;
      ctx.strokeStyle = look.outline;
      ctx.lineWidth = 3;
      ctx.fillRect(px, py, TILE * 1.24, TILE * 1.9);
      ctx.strokeRect(px, py, TILE * 1.24, TILE * 1.9);
      ctx.fillStyle = "#1a1408";
      ctx.fillRect(px + 7, py + 7, TILE * 1.24 - 14, TILE * 1.9 - 7);
      ctx.strokeRect(px + 7, py + 7, TILE * 1.24 - 14, TILE * 1.9 - 7);
    }
    return { back: backLayer.paper, front: frontLayer.paper };
  }

  function drawHero(ctx: CanvasRenderingContext2D, state: EmberState, hero: Hero, t: number) {
    if (hero.dead) return;
    const fire = hero.who === "ember";
    // Stand on the true diagonal of a slope rather than its little steps.
    let feet = hero.y;
    if (hero.grounded && hero.plank < 0) {
      const surface = slopeSurface(state, hero.x, hero.y);
      if (surface !== null && Math.abs(surface - hero.y) < 0.3) feet = surface;
    }
    ctx.save();
    ctx.translate(hero.x * TILE, feet * TILE);
    ctx.scale(1.35, 1.35);
    const moving = Math.abs(hero.vx) > 0.5 && hero.grounded;
    const bob = moving ? Math.abs(Math.sin(t * 14)) * 2 : 0;
    const stretch = hero.grounded ? 1 : 1.08;
    const w = HALF_W * 2 * TILE;
    const h = HEIGHT * TILE * stretch;
    const glow = ctx.createRadialGradient(0, -h * 0.55, 2, 0, -h * 0.55, 30);
    glow.addColorStop(0, fire ? "rgba(255,140,40,0.4)" : "rgba(60,170,255,0.35)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-36, -h - 36, 72, h + 50);
    const outline = "#14130a";
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = outline;
    // Legs.
    const stepX = moving ? Math.sin(t * 14) * 3 : 0;
    ctx.fillStyle = fire ? "#d8301a" : "#2a8ae8";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(side * 4 - 2.5 + side * stepX, -9, 5, 9, 2);
      ctx.fill();
      ctx.stroke();
    }
    // Body.
    const body = ctx.createLinearGradient(0, -h, 0, 0);
    body.addColorStop(0, fire ? "#ff7a2a" : "#7ad0ff");
    body.addColorStop(1, fire ? "#e03a1a" : "#2a8ae8");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.roundRect(-w * 0.42, -h * 0.56 - bob, w * 0.84, h * 0.5, 6);
    ctx.fill();
    ctx.stroke();
    // Head: a big round face.
    const headY = -h * 0.72 - bob;
    const headR = w * 0.5;
    ctx.fillStyle = fire ? "#ff5a1a" : "#5ab8ff";
    ctx.beginPath();
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (fire) {
      // Flame hair rising from the head.
      for (let i = 0; i < 4; i += 1) {
        const fx = -headR * 0.75 + (i * headR * 1.5) / 3;
        const tall = 9 + ((i * 5) % 4) * 2 + Math.sin(t * 16 + i * 1.9) * 2.5;
        ctx.fillStyle = i % 2 ? "#ffd23f" : "#ff8a1a";
        ctx.beginPath();
        ctx.moveTo(fx - 5, headY - headR * 0.5);
        ctx.quadraticCurveTo(fx - hero.facing * 3, headY - headR - tall * 0.6, fx - hero.facing * 4, headY - headR - tall);
        ctx.quadraticCurveTo(fx + 4, headY - headR - tall * 0.3, fx + 5, headY - headR * 0.5);
        ctx.fill();
      }
    } else {
      // A wave of hair and a droplet ponytail.
      ctx.fillStyle = "#9fe4ff";
      ctx.beginPath();
      ctx.arc(0, headY - 2, headR * 1.02, Math.PI * 1.05, Math.PI * 1.95);
      ctx.fill();
      ctx.beginPath();
      const tail = -hero.facing;
      ctx.moveTo(tail * headR * 0.6, headY - headR * 0.7);
      ctx.quadraticCurveTo(tail * (headR + 12), headY - headR - 6 + Math.sin(t * 6) * 2, tail * (headR + 14), headY - 2);
      ctx.quadraticCurveTo(tail * (headR + 4), headY - headR * 0.4, tail * headR * 0.6, headY - headR * 0.3);
      ctx.fill();
      ctx.stroke();
    }
    // Eyes looking the way they face, and a smile.
    const ex = hero.facing * 2.5;
    ctx.fillStyle = "#fff8d0";
    ctx.beginPath();
    ctx.ellipse(ex - 4, headY - 1, 3, 3.6, 0, 0, Math.PI * 2);
    ctx.ellipse(ex + 4, headY - 1, 3, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a1a10";
    ctx.beginPath();
    ctx.arc(ex - 4 + hero.facing, headY - 0.5, 1.6, 0, Math.PI * 2);
    ctx.arc(ex + 4 + hero.facing, headY - 0.5, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(ex, headY + 3, 3, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.restore();
    if (hero.inDoor) {
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = "700 14px Fredoka, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✓", hero.x * TILE, (feet - 2.1) * TILE);
    }
  }

  function drawMovers(ctx: CanvasRenderingContext2D, state: EmberState, outline: string) {
    // White stone frames with a coloured stripe.
    for (const mover of state.movers) {
      const r = moverRect(mover);
      const px = r.x * TILE;
      const py = r.y * TILE;
      const w = r.w * TILE;
      const h = r.h * TILE;
      ctx.fillStyle = "#e6e6e2";
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(px, py, w, h, 3);
      ctx.fill();
      ctx.stroke();
      if (mover.colour) {
        ctx.fillStyle = PAINT[mover.colour];
        const inset = Math.min(w, h) * 0.28;
        ctx.fillRect(px + inset, py + inset, w - inset * 2, h - inset * 2);
        ctx.strokeStyle = "rgba(0,0,0,0.35)";
        ctx.lineWidth = 1;
        ctx.strokeRect(px + inset, py + inset, w - inset * 2, h - inset * 2);
      } else {
        ctx.fillStyle = "#b8b8b0";
        ctx.fillRect(px + 3, py + h - 4, w - 6, 2);
      }
    }
  }

  function chain(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
    const length = Math.hypot(x2 - x1, y2 - y1);
    const links = Math.max(1, Math.floor(length / 7));
    ctx.strokeStyle = "#8a8a90";
    ctx.lineWidth = 2;
    for (let i = 0; i < links; i += 1) {
      const a = i / links;
      const b = (i + 0.8) / links;
      ctx.beginPath();
      ctx.moveTo(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a);
      ctx.lineTo(x1 + (x2 - x1) * b, y1 + (y2 - y1) * b);
      ctx.stroke();
    }
    ctx.strokeStyle = "#c8c8d0";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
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
    ctx.drawImage(background.current.back, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const outline = look.outline;

    // Barriers and pulley platforms first, so they slide away behind the stone.
    drawMovers(ctx, state, outline);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(background.current.front, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    // Doors glow when their hero is inside; the signs are a flame and a droplet.
    for (const who of ["ember", "tide"] as Who[]) {
      const door = state.doors[who];
      const hero = state.heroes.find((h) => h.who === who)!;
      const fire = who === "ember";
      const px = (door.x - 0.62) * TILE + 7;
      const py = (door.y - 1.9) * TILE + 7;
      const w = TILE * 1.24 - 14;
      const h = TILE * 1.9 - 7;
      ctx.fillStyle = hero.inDoor ? (fire ? "rgba(255,140,50,0.55)" : "rgba(70,170,255,0.55)") : fire ? "rgba(140,40,20,0.35)" : "rgba(20,70,150,0.35)";
      ctx.fillRect(px, py, w, h);
      const cx = px + w / 2;
      const cy = py + 20;
      ctx.fillStyle = fire ? "#ff5a2a" : "#3aa8ff";
      ctx.beginPath();
      if (fire) {
        ctx.moveTo(cx, cy - 11);
        ctx.quadraticCurveTo(cx + 10, cy + 2, cx, cy + 9);
        ctx.quadraticCurveTo(cx - 10, cy + 2, cx, cy - 11);
      } else {
        ctx.moveTo(cx, cy - 11);
        ctx.quadraticCurveTo(cx + 8, cy, cx + 7, cy + 3);
        ctx.arc(cx, cy + 3, 7, 0, Math.PI);
        ctx.quadraticCurveTo(cx - 8, cy, cx, cy - 11);
      }
      ctx.fill();
    }

    // Pools: a thin rippling strip of liquid in each basin.
    for (let y = 0; y < state.height; y += 1) {
      for (let x = 0; x < state.width; x += 1) {
        const char = state.grid[y][x];
        if (!"LWG".includes(char)) continue;
        const px = x * TILE;
        const py = y * TILE;
        const colours = char === "L" ? ["#ff5a1a", "#ffb347", "#c81e0a"] : char === "W" ? ["#2a8aff", "#9fe0ff", "#1a4ab0"] : ["#4ad02a", "#c8ff6a", "#1f7a1a"];
        const surface = (i: number) => py + TILE * 0.22 + Math.sin(t * 3 + x * 1.3 + i * 0.8) * 1.6;
        const body = ctx.createLinearGradient(0, py, 0, py + TILE * 0.6);
        body.addColorStop(0, colours[0]);
        body.addColorStop(1, colours[2]);
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.moveTo(px, py + TILE * 0.62);
        for (let i = 0; i <= 8; i += 1) ctx.lineTo(px + (i / 8) * TILE, surface(i));
        ctx.lineTo(px + TILE, py + TILE * 0.62);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = colours[1];
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 8; i += 1) {
          if (i === 0) ctx.moveTo(px, surface(i));
          else ctx.lineTo(px + (i / 8) * TILE, surface(i));
        }
        ctx.stroke();
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(px, py + TILE * 0.62);
        ctx.lineTo(px + TILE, py + TILE * 0.62);
        ctx.stroke();
        if (char !== "W" && Math.sin(t * 2 + x * 3.1) > 0.6) {
          ctx.fillStyle = colours[1];
          ctx.beginPath();
          ctx.arc(px + 10 + ((x * 7) % 12), py + 10 - ((t * 20 + x * 5) % 6), 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (char === "L" || char === "G") {
          const g = ctx.createLinearGradient(0, py - TILE, 0, py + 10);
          g.addColorStop(0, "rgba(0,0,0,0)");
          g.addColorStop(1, char === "L" ? "rgba(255,120,40,0.22)" : "rgba(120,255,60,0.15)");
          ctx.fillStyle = g;
          ctx.fillRect(px, py - TILE, TILE, TILE + 10);
        }
      }
    }

    // Fans: a grate on the floor and rising streaks of air.
    for (const fan of state.fans) {
      const px = fan.x * TILE;
      const bottom = (fan.y + fan.h) * TILE;
      ctx.fillStyle = "#2a2a26";
      ctx.fillRect(px, bottom - 8, fan.w * TILE, 8);
      ctx.strokeStyle = "#c8a040";
      ctx.lineWidth = 2;
      ctx.strokeRect(px, bottom - 8, fan.w * TILE, 8);
      ctx.strokeStyle = "#5a5a54";
      for (let gx = px + 5; gx < px + fan.w * TILE; gx += 6) {
        ctx.beginPath();
        ctx.moveTo(gx, bottom - 7);
        ctx.lineTo(gx, bottom - 1);
        ctx.stroke();
      }
      if (fan.on) {
        ctx.strokeStyle = "rgba(230,240,255,0.35)";
        ctx.lineWidth = 2;
        for (let i = 0; i < fan.w * 3; i += 1) {
          const sx = px + ((i + 0.5) / (fan.w * 3)) * fan.w * TILE;
          const travel = fan.h * TILE;
          const off = ((t * 140 + i * 37) % travel);
          ctx.beginPath();
          ctx.moveTo(sx, bottom - 8 - off);
          ctx.quadraticCurveTo(sx + 4, bottom - 18 - off, sx, bottom - 30 - off);
          ctx.stroke();
        }
      }
    }

    // Buttons and levers: gold bases with coloured tops.
    for (const sw of state.switches) {
      const px = sw.x * TILE;
      const py = (sw.y + 1) * TILE;
      const colour = PAINT[sw.colour];
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2;
      if (sw.kind === "button") {
        const up = sw.on ? 2 : 6;
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.roundRect(px + 9, py - 6 - up, TILE - 18, 6, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#e0a830";
        ctx.beginPath();
        ctx.moveTo(px + 3, py);
        ctx.lineTo(px + 8, py - 7);
        ctx.lineTo(px + TILE - 8, py - 7);
        ctx.lineTo(px + TILE - 3, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        const a = sw.on ? 0.65 : -0.65;
        const bx = px + TILE / 2;
        ctx.strokeStyle = "#e0a830";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(bx, py - 6);
        ctx.lineTo(bx + Math.sin(a) * 20, py - 6 - Math.cos(a) * 20);
        ctx.stroke();
        ctx.fillStyle = colour;
        ctx.strokeStyle = outline;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx + Math.sin(a) * 20, py - 6 - Math.cos(a) * 20, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#e0a830";
        ctx.beginPath();
        ctx.moveTo(px + 1, py);
        ctx.lineTo(px + 6, py - 8);
        ctx.lineTo(px + TILE - 6, py - 8);
        ctx.lineTo(px + TILE - 1, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = colour;
        ctx.fillRect(px + 9, py - 5, TILE - 18, 3);
      }
    }

    // Pulley chains and wheels.
    for (const pulley of state.pulleys) {
      const a = moverRect(pulley.a);
      const b = moverRect(pulley.b);
      const top = (pulley.top + 0.5) * TILE;
      const ax = (a.x + a.w / 2) * TILE;
      const bx = (b.x + b.w / 2) * TILE;
      chain(ctx, ax, top, ax, a.y * TILE);
      chain(ctx, bx, top, bx, b.y * TILE);
      chain(ctx, ax, top - 8, bx, top - 8);
      for (const x of [ax, bx]) {
        ctx.fillStyle = "#9a9aa0";
        ctx.strokeStyle = outline;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, top - 8, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#4a4a50";
        ctx.beginPath();
        ctx.arc(x, top - 8, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Hanging planks.
    for (const plank of state.planks) {
      const cx = plank.cx * TILE;
      const cy = plank.cy * TILE;
      const anchor = (plank.top + 0.5) * TILE;
      chain(ctx, cx, anchor, cx, cy);
      ctx.fillStyle = "#9a9aa0";
      ctx.beginPath();
      ctx.arc(cx, anchor, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(plank.angle);
      ctx.fillStyle = "#e6e6e2";
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect((-plank.w / 2) * TILE, 0, plank.w * TILE, 9, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e0a830";
      ctx.beginPath();
      ctx.arc(0, 4.5, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Stone blocks (grey with gold corners) and rolling balls.
    for (const body of state.bodies) {
      const px = body.x * TILE;
      const py = body.y * TILE;
      const s = body.size * TILE;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.5;
      if (body.kind === "box") {
        const g = ctx.createRadialGradient(px + s * 0.4, py + s * 0.35, 2, px + s / 2, py + s / 2, s * 0.7);
        g.addColorStop(0, "#f0f0ec");
        g.addColorStop(1, "#a8a8a4");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(px, py, s, s, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#e8b830";
        for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          ctx.beginPath();
          ctx.moveTo(px + cx * s, py + cy * s + (cy ? -9 : 9));
          ctx.lineTo(px + cx * s, py + cy * s);
          ctx.lineTo(px + cx * s + (cx ? -9 : 9), py + cy * s);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else {
        const cx = px + s / 2;
        const cy = py + s / 2;
        const g = ctx.createRadialGradient(cx - s * 0.15, cy - s * 0.15, 2, cx, cy, s * 0.55);
        g.addColorStop(0, "#d8d8d4");
        g.addColorStop(1, "#6a6a66");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(body.roll) * s * 0.3, cy + Math.sin(body.roll) * s * 0.3);
        ctx.lineTo(cx - Math.cos(body.roll) * s * 0.3, cy - Math.sin(body.roll) * s * 0.3);
        ctx.stroke();
      }
    }

    // Gems: glowing diamonds that bob.
    for (const gem of state.gems) {
      if (gem.taken) continue;
      const px = gem.x * TILE;
      const py = gem.y * TILE + Math.sin(t * 3 + gem.x) * 2.5;
      const fire = gem.who === "ember";
      const halo = ctx.createRadialGradient(px, py, 2, px, py, 20);
      halo.addColorStop(0, fire ? "rgba(255,60,60,0.5)" : "rgba(60,160,255,0.5)");
      halo.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(px - 20, py - 20, 40, 40);
      ctx.fillStyle = fire ? "#e8242a" : "#2a8ae8";
      ctx.strokeStyle = fire ? "#7a0a10" : "#0a3a7a";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px - 10, py - 4);
      ctx.lineTo(px - 5, py - 10);
      ctx.lineTo(px + 5, py - 10);
      ctx.lineTo(px + 10, py - 4);
      ctx.lineTo(px, py + 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fire ? "#ff8a90" : "#9ad4ff";
      ctx.beginPath();
      ctx.moveTo(px - 10, py - 4);
      ctx.lineTo(px - 5, py - 10);
      ctx.lineTo(px + 5, py - 10);
      ctx.lineTo(px + 10, py - 4);
      ctx.closePath();
      ctx.fill();
      if (Math.sin(t * 4 + gem.x * 2) > 0.85) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(px - 1, py - 15, 2, 8);
        ctx.fillRect(px - 4, py - 12, 8, 2);
      }
    }

    for (const hero of state.heroes) drawHero(ctx, state, hero, t);

    for (const spark of sparks.current) {
      ctx.globalAlpha = Math.max(0, spark.life);
      ctx.fillStyle = spark.colour;
      ctx.fillRect(spark.x * TILE - 2, spark.y * TILE - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    // The clock in a dark plate at the top, as in the temple games; the level and gems in the corner.
    const W = state.width * TILE;
    const minutes = Math.floor(state.time / 60);
    const seconds = Math.floor(state.time % 60);
    ctx.fillStyle = "#15140a";
    ctx.strokeStyle = "#5a4a20";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 86, 0);
    ctx.lineTo(W / 2 + 86, 0);
    ctx.lineTo(W / 2 + 66, 40);
    ctx.lineTo(W / 2 - 66, 40);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = look.leaf;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.ellipse(W / 2 + side * (70 + i * 10), 6 + i * 9, 7, 4, side * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = "#e8d28a";
    ctx.font = "700 28px Fredoka, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`, W / 2, 21);
    const taken = state.gems.filter((g) => g.taken).length;
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.beginPath();
    ctx.roundRect(8, 6, 250, 24, 8);
    ctx.fill();
    ctx.fillStyle = "#f4ecd8";
    ctx.font = "700 14px Fredoka, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`${state.level + 1}. ${state.def.name}   ◆ ${taken}/${state.gems.length}`, 18, 18);
  }

  /** Nearby guest: show the host's latest picture of the level, and send Water Girl's keys. */
  function follow(dt: number) {
    const snap = net.latest.current;
    if (snap && snap.level === game.current.level) Object.assign(game.current, snap);
    handleEvents(game.current, net.takeEvents() as EmberEvent[], dt);
    const input = keys.current[mine];
    const text = JSON.stringify(input);
    if (text !== sentKeys.current) {
      sentKeys.current = text;
      net.sendInput({ ...input });
    }
  }

  useAnimationLoop((elapsed) => {
    clock.current += elapsed;
    // The two-Mac test stand reads the heroes' positions from here.
    if ((globalThis as { __arcadeNearbyDev?: boolean }).__arcadeNearbyDev) (globalThis as { __ember?: EmberState }).__ember = game.current;
    if (guest && phase !== "map") {
      follow(Math.min(0.05, elapsed / 1000));
    } else if (phase === "playing" && !paused) {
      let left = Math.min(0.05, elapsed / 1000);
      while (left > 1e-6) {
        const slice = Math.min(1 / 120, left);
        tick(slice);
        left -= slice;
      }
    }
    if (phase !== "map") draw();
  });

  const state = game.current;
  const totalStars = LEVELS.reduce((sum, _, i) => sum + starsFor(i), 0);
  return (
    <div className="ember" data-phase={paused ? "paused" : phase}>
      <div className="ember__screen">
        <canvas ref={canvas} className="ember__canvas" aria-label="Fireball and Water Girl" />
        {phase === "map" && together && !online && (
          <div className="ember__map">
            <div className="ember__map-head">
              <p className="ember__title">Fireball and Water Girl</p>
            </div>
            <NearbyLobby game="ember" max={2} seatNames={["Fireball", "Water Girl"]} />
            <button
              type="button"
              className="gbtn"
              onClick={() => {
                nearby.leave();
                setTogether(false);
              }}
            >
              One keyboard instead
            </button>
          </div>
        )}
        {phase === "map" && (!together || online) && (
          <div className="ember__map">
            <div className="ember__map-head">
              <p className="ember__title">Fireball and Water Girl</p>
              {online ? (
                <>
                  <NearbyBar state={link} seatNames={["Fireball", "Water Girl"]} />
                  <p className="ember__lead">
                    {link.isHost
                      ? `You're Fireball and ${seatName(1)} is Water Girl. Pick a level.`
                      : `You're Water Girl. ${seatName(0)} is Fireball and picks the level.`}{" "}
                    Arrow keys or W A D move your hero.
                  </p>
                </>
              ) : (
                <p className="ember__lead">
                  Two players, one keyboard. Get both to their doors. <b className="ember__fire">Fireball</b> (← ↑ →) is safe in lava, <b className="ember__water">Water Girl</b> (A W D) is safe in water, and nobody survives the green goo.{" "}
                  <button type="button" className="ember__nearby-link" onClick={() => setTogether(true)}>
                    Or play on two Macs nearby.
                  </button>
                </p>
              )}
            </div>
            <div className="ember__tree" ref={treeBox}>
              <div className="ember__tree-inner" style={{ height: treePx || undefined }}>
              <svg viewBox={`0 0 100 ${TREE_HEIGHT}`} preserveAspectRatio="none" className="ember__lines" aria-hidden="true">
                {TREE.map((node, i) =>
                  node.after.map((parent) => (
                    <line key={`${i}-${parent}`} x1={TREE[parent].x} y1={TREE[parent].y} x2={node.x} y2={node.y} className={unlocked(i) ? "ember__line ember__line--open" : "ember__line"} />
                  )),
                )}
              </svg>
              {LEVELS.map((level, index) => {
                const node = TREE[index];
                const open_ = unlocked(index);
                const stars = starsFor(index);
                return (
                  <button
                    key={level.name}
                    type="button"
                    className={`ember__node${open_ ? " ember__node--open" : ""}${stars ? " ember__node--done" : ""}`}
                    style={{ left: `${node.x}%`, top: `${(node.y / TREE_HEIGHT) * 100}%` }}
                    disabled={!open_ || (online && !link.isHost)}
                    title={level.name}
                    onClick={() => openLevel(index)}
                  >
                    <b>{index + 1}</b>
                    <small>{open_ ? "★".repeat(stars) + "☆".repeat(3 - stars) : "🔒"}</small>
                  </button>
                );
              })}
              </div>
            </div>
            <p className="ember__note">
              {totalStars} of {LEVELS.length * 3} stars. Stars for finishing, collecting every gem and beating the time. R restarts, Esc pauses.
            </p>
          </div>
        )}
        {paused && phase === "playing" && (
          <div className="ember__card">
            <p className="ember__card-title">Paused</p>
            <div className="ember__buttons">
              <button type="button" className="gbtn gbtn--primary" onClick={() => setPaused(false)}>
                Carry on <kbd>Space</kbd>
              </button>
              <button type="button" className="gbtn" onClick={() => open(state.level)}>
                Restart
              </button>
              <button type="button" className="gbtn" onClick={() => setPhase("map")}>
                Level map
              </button>
            </div>
          </div>
        )}
        {phase === "lost" && lostWho && (
          <div className="ember__card">
            <p className="ember__card-title">{lostWho.liquid === "G" ? `${NAMES[lostWho.who]} fell in the goo` : lostWho.who === "ember" ? "Fireball was put out" : "Water Girl boiled away"}</p>
            <p className="ember__card-note">Try the level again.</p>
            <div className="ember__buttons">
              <button type="button" className="gbtn gbtn--primary" onClick={() => openLevel(state.level)}>
                Restart <kbd>R</kbd>
              </button>
              <button type="button" className="gbtn" onClick={() => setPhase("map")}>
                Level map
              </button>
            </div>
          </div>
        )}
        {phase === "won" && summary && (
          <div className="ember__card">
            <p className="ember__card-title">Level complete!</p>
            <p className="ember__stars">{"★".repeat(summary.stars) + "☆".repeat(3 - summary.stars)}</p>
            <p className="ember__card-note">
              Gems {summary.gems}/{summary.total} · Time {summary.time.toFixed(1)}s (target {state.def.parTime}s){summary.best ? " · best time!" : ""}
            </p>
            <div className="ember__buttons">
              {nextLevel() >= 0 && (
                <button type="button" className="gbtn gbtn--primary" onClick={() => openLevel(nextLevel())}>
                  Next level <kbd>Enter</kbd>
                </button>
              )}
              <button type="button" className="gbtn" onClick={() => openLevel(state.level)}>
                Play again
              </button>
              <button type="button" className="gbtn" onClick={() => setPhase("map")}>
                Level map
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="ember__hint">Fireball: ← → move, ↑ jump. Water Girl: A D move, W jump. R restarts.</p>
    </div>
  );
}
