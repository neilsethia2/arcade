import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { Overlay, useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { ARENA, bodyPoints, leaders, newGame, player, radiusOf, step, type NoodleState, type Worm } from "./engine";
import "./noodle.css";

/**
 * Noodle Arena: steer with the mouse (the noodle heads towards the
 * pointer) or the arrow keys, and hold the mouse button, Space or ↑ to
 * boost. Glowing pellets, striped noodles with googly eyes, a leaderboard
 * and a little map of the arena.
 */

type Phase = "ready" | "playing" | "over";

interface Look {
  background: string;
  hex: string;
  edge: string;
}

const LOOKS: Record<string, Look> = {
  neon: { background: "#0c0f1e", hex: "rgba(120,140,255,0.08)", edge: "#ff3b5a" },
  garden: { background: "#13261a", hex: "rgba(160,255,160,0.07)", edge: "#ffb13b" },
};

export function NoodleGame() {
  const skin = useSkin("noodle");
  const look = LOOKS[skin] ?? LOOKS.neon;
  const profile = useCurrentProfile();
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [final, setFinal] = useState<{ length: number; best: boolean; by: string; kills: number; rank: number } | null>(null);
  const game = useRef<NoodleState>(newGame());
  const steer = useRef<number | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const keys = useRef({ left: false, right: false, boost: false, mouse: false });
  const zoom = useRef(1);
  const popups = useRef<Array<{ text: string; life: number }>>([]);
  const pattern = useRef<CanvasPattern | null>(null);
  const glows = useRef(new Map<string, HTMLCanvasElement>());
  const canvas = useSharpCanvas();

  const begin = useCallback(() => {
    game.current = newGame(Math.random, profile?.name ?? "You");
    steer.current = null;
    zoom.current = 1;
    popups.current = [];
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("noodle");
    playSound("arcadeStart");
  }, [profile]);

  useEscape(
    useCallback(() => {
      if (phase === "playing") {
        setPaused((value) => !value);
        return true;
      }
      return false;
    }, [phase]),
  );
  useLookAway(() => phase === "playing" && setPaused(true));

  useKeys(
    (event) => {
      const key = event.key;
      if (key === "ArrowLeft" || key === "a" || key === "A") keys.current.left = true;
      else if (key === "ArrowRight" || key === "d" || key === "D") keys.current.right = true;
      else if (key === "ArrowUp" || key === "Shift" || key === "w" || key === "W") keys.current.boost = true;
      else if (key === " ") {
        if (event.repeat) return;
        if (phase !== "playing") begin();
        else keys.current.boost = true;
      } else if (key === "Enter" && phase !== "playing") begin();
      else if ((key === "p" || key === "P") && phase === "playing") setPaused((value) => !value);
    },
    (event) => {
      const key = event.key;
      if (key === "ArrowLeft" || key === "a" || key === "A") keys.current.left = false;
      if (key === "ArrowRight" || key === "d" || key === "D") keys.current.right = false;
      if (key === "ArrowUp" || key === "Shift" || key === " " || key === "w" || key === "W") keys.current.boost = false;
    },
  );

  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    pointer.current = { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  };

  /** A soft glowing dot in a colour, drawn once and reused. */
  const glow = (colour: string) => {
    let dot = glows.current.get(colour);
    if (!dot) {
      dot = document.createElement("canvas");
      dot.width = dot.height = 32;
      const ctx = dot.getContext("2d")!;
      const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      gradient.addColorStop(0, "#ffffff");
      gradient.addColorStop(0.25, colour);
      gradient.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 32, 32);
      glows.current.set(colour, dot);
    }
    return dot;
  };

  const hexPattern = (ctx: CanvasRenderingContext2D) => {
    if (pattern.current) return pattern.current;
    const tile = document.createElement("canvas");
    tile.width = 60;
    tile.height = 104;
    const t = tile.getContext("2d")!;
    t.fillStyle = look.background;
    t.fillRect(0, 0, 60, 104);
    t.strokeStyle = look.hex;
    t.lineWidth = 2;
    const hex = (cx: number, cy: number) => {
      t.beginPath();
      for (let i = 0; i <= 6; i += 1) {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        const x = cx + Math.cos(a) * 30;
        const y = cy + Math.sin(a) * 30;
        if (i === 0) t.moveTo(x, y);
        else t.lineTo(x, y);
      }
      t.stroke();
    };
    hex(0, 0);
    hex(60, 0);
    hex(30, 52);
    hex(0, 104);
    hex(60, 104);
    pattern.current = ctx.createPattern(tile, "repeat");
    return pattern.current;
  };

  function drawWorm(ctx: CanvasRenderingContext2D, worm: Worm, t: number, lookAt: number) {
    const points = bodyPoints(worm);
    const r = radiusOf(worm);
    // Tail to head, so the head sits on top. Stripes every few segments.
    if (worm.boosting) {
      ctx.shadowColor = worm.colour;
      ctx.shadowBlur = 24;
    }
    for (let i = points.length - 1; i >= 0; i -= 1) {
      const p = points[i];
      const stripe = Math.floor(i / 3) % 2 === 0;
      ctx.fillStyle = stripe ? worm.colour : shade(worm.colour, -0.28);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * (i === 0 ? 1.08 : 1 - (i / points.length) * 0.25), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    // A shine along the body.
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = r * 0.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    points.slice(0, Math.min(points.length, 60)).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x - r * 0.3, p.y - r * 0.3) : ctx.lineTo(p.x - r * 0.3, p.y - r * 0.3)));
    ctx.stroke();
    // Googly eyes that look where the noodle is heading.
    const head = worm.head;
    for (const side of [-1, 1]) {
      const ex = head.x + Math.cos(worm.angle + side * 0.7) * r * 0.55;
      const ey = head.y + Math.sin(worm.angle + side * 0.7) * r * 0.55;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#111122";
      ctx.beginPath();
      ctx.arc(ex + Math.cos(lookAt) * r * 0.18, ey + Math.sin(lookAt) * r * 0.18, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    void t;
  }

  useAnimationLoop((elapsed) => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const dt = Math.min(0.05, elapsed / 1000);
    const state = game.current;
    const you = player(state);
    const ratio = window.devicePixelRatio || 1;

    if (phase === "playing" && !paused) {
      // Steering: towards the mouse if it's been moved, otherwise the arrow keys turn.
      if (keys.current.left || keys.current.right) {
        steer.current = (steer.current ?? you.angle) + ((keys.current.right ? 1 : 0) - (keys.current.left ? 1 : 0)) * dt * 3.4;
        pointer.current = null;
      } else if (pointer.current && Math.hypot(pointer.current.x, pointer.current.y) > 8) steer.current = Math.atan2(pointer.current.y, pointer.current.x);
      const boost = keys.current.boost || keys.current.mouse;
      for (const event of step(state, steer.current, boost, dt)) {
        if (event.kind === "eat") {
          if (Math.random() < 0.25) playSound("tap");
        } else if (event.kind === "burst") {
          playSound(event.byPlayer ? "bigClear" : "crash");
          if (event.byPlayer) popups.current.push({ text: `You burst ${event.name}!`, life: 2.2 });
        } else if (event.kind === "out") {
          playSound("boom");
          const length = state.best;
          const best = submitScore("noodle", "length", Math.floor(player(state).length));
          const board = leaders({ ...state, worms: [...state.worms.filter((w) => !w.player), { ...you, alive: true }] });
          window.setTimeout(() => {
            setFinal({ length: Math.floor(you.length), best, by: event.by, kills: you.kills, rank: board.findIndex((entry) => entry.player) + 1 });
            setPhase("over");
            playSound(best ? "win" : "lose");
          }, 900);
          void length;
        }
      }
      for (const popup of popups.current) popup.life -= dt;
      popups.current = popups.current.filter((popup) => popup.life > 0);
    }

    // The camera follows the head, zooming out as the noodle grows.
    const wantZoom = Math.max(0.45, 1.05 - radiusOf(you) * 0.025);
    zoom.current += (wantZoom - zoom.current) * Math.min(1, dt * 2);
    const w = element.width;
    const h = element.height;
    const scale = zoom.current * ratio * (Math.min(w, h * 1.6) / (1100 * ratio));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#05060c";
    ctx.fillRect(0, 0, w, h);
    ctx.setTransform(scale, 0, 0, scale, w / 2 - you.head.x * scale, h / 2 - you.head.y * scale);

    // The arena floor: a hex pattern inside the ring, darkness outside.
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA, 0, Math.PI * 2);
    ctx.fillStyle = hexPattern(ctx) ?? look.background;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = look.edge;
    ctx.lineWidth = 14;
    ctx.shadowColor = look.edge;
    ctx.shadowBlur = 30;
    ctx.beginPath();
    ctx.arc(0, 0, ARENA, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Only draw what's on screen.
    const viewR = Math.hypot(w, h) / scale / 2 + 40;
    const onScreen = (x: number, y: number) => Math.abs(x - you.head.x) < viewR && Math.abs(y - you.head.y) < viewR;
    const t = performance.now() / 1000;
    for (const food of state.pellets) {
      if (!onScreen(food.x, food.y)) continue;
      const size = 10 + food.value * 4 + Math.sin(t * 4 + food.x) * 1.5;
      ctx.drawImage(glow(food.colour), food.x - size / 2, food.y - size / 2, size, size);
    }
    const mouseAngle = steer.current ?? you.angle;
    for (const worm of state.worms) {
      if (!worm.alive || worm.player || !onScreen(worm.head.x, worm.head.y)) continue;
      drawWorm(ctx, worm, t, worm.angle);
    }
    if (you.alive) drawWorm(ctx, you, t, mouseAngle);
    // Name tags.
    ctx.font = "700 14px Fredoka, sans-serif";
    ctx.textAlign = "center";
    for (const worm of state.worms) {
      if (!worm.alive || !onScreen(worm.head.x, worm.head.y)) continue;
      ctx.fillStyle = worm.player ? "#ffffff" : "rgba(255,255,255,0.75)";
      ctx.fillText(worm.name, worm.head.x, worm.head.y - radiusOf(worm) - 12);
    }

    // The screen overlay: length, leaderboard and map.
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const cw = w / ratio;
    const chh = h / ratio;
    ctx.font = "700 20px Fredoka, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`Length ${Math.floor(you.length)}`, 16, 30);
    ctx.font = "600 13px Fredoka, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fillText(`Best ${Math.max(myBest("noodle", "length") ?? 0, state.best)}`, 16, 50);
    const board = leaders(state);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.roundRect(cw - 190, 10, 178, 24 + board.length * 17, 10);
    ctx.fill();
    ctx.font = "700 13px Fredoka, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("Leaderboard", cw - 178, 28);
    board.forEach((entry, i) => {
      ctx.fillStyle = entry.player ? "#35f2ff" : "rgba(255,255,255,0.8)";
      ctx.textAlign = "left";
      ctx.fillText(`${i + 1}. ${entry.name}`, cw - 178, 46 + i * 17);
      ctx.textAlign = "right";
      ctx.fillText(String(entry.length), cw - 22, 46 + i * 17);
    });
    const mapR = 48;
    const mx = cw - mapR - 16;
    const my = chh - mapR - 16;
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.arc(mx, my, mapR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = look.edge;
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const worm of state.worms) {
      if (!worm.alive) continue;
      ctx.fillStyle = worm.player ? "#ffffff" : worm.colour;
      const size = worm.player ? 3.5 : 2;
      ctx.beginPath();
      ctx.arc(mx + (worm.head.x / ARENA) * mapR, my + (worm.head.y / ARENA) * mapR, size, 0, Math.PI * 2);
      ctx.fill();
    }
    popups.current.forEach((popup, i) => {
      ctx.globalAlpha = Math.min(1, popup.life);
      ctx.font = "700 22px Fredoka, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffd23f";
      ctx.fillText(popup.text, cw / 2, 70 + i * 28);
    });
    ctx.globalAlpha = 1;
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";
  });

  return (
    <div className="noodle" data-phase={paused ? "paused" : phase}>
      <div
        className="noodle__screen"
        onPointerMove={onMove}
        onPointerDown={() => {
          if (phase !== "playing") begin();
          else keys.current.mouse = true;
        }}
        onPointerUp={() => (keys.current.mouse = false)}
        onPointerLeave={() => (keys.current.mouse = false)}
      >
        <canvas ref={canvas} className="noodle__canvas" data-drawn="no" aria-label="Noodle Arena" />
        {phase === "ready" && (
          <Overlay title="Noodle Arena" note="Eat pellets to grow. Steer with the mouse or ← →; hold the mouse button or Space to boost. Don't run your head into another noodle, but make them run into you.">
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Play <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
        {paused && phase === "playing" && (
          <Overlay title="Paused">
            <button type="button" className="gbtn gbtn--primary" onClick={() => setPaused(false)}>
              Carry on <kbd>Esc</kbd>
            </button>
          </Overlay>
        )}
        {phase === "over" && final && (
          <Overlay
            title={final.best ? "New best length!" : "You were caught"}
            note={`Caught by ${final.by}.`}
            stats={[
              { label: "Length", value: final.length, highlight: final.best },
              { label: "Noodles burst", value: final.kills },
              { label: "Best", value: myBest("noodle", "length") ?? final.length },
            ]}
          >
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </div>
      <p className="noodle__hint">Steer with the mouse or ← →. Hold the mouse button, Space or ↑ to boost (it costs length).</p>
    </div>
  );
}

/** A colour made lighter (amount above 0) or darker (below 0). */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(amount > 0 ? c + (255 - c) * amount : c * (1 + amount));
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}
