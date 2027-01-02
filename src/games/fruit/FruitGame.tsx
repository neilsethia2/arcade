import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import "@fontsource/fredoka/latin-700.css";
import { Segmented } from "../../components/Segmented";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { Overlay, useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { FRUITS, HEIGHT, STRIKES, WIDTH, newGame, step, swipe, type Flying, type FruitState, type Half, type Mode, type SwipePoint } from "./engine";
import { faceSprite, wholeSprite } from "./art";
import "./fruit.css";

/**
 * Fruit Slicer: drag the mouse (or a finger) across the screen to slice the
 * fruit thrown up from below. Every piece of fruit, the wooden board and
 * the blade are drawn here in code.
 */

type Phase = "ready" | "playing" | "over";

const MODES: Array<{ value: Mode; label: string }> = [
  { value: "classic", label: "Classic" },
  { value: "timed", label: "Timed" },
];

interface Splat {
  x: number;
  y: number;
  r: number;
  colour: string;
  life: number;
  blobs: Array<[number, number, number]>;
}

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  colour: string;
  size: number;
}

/** A bright sliver left along the cut for a moment. */
interface Slash {
  x: number;
  y: number;
  angle: number;
  length: number;
  life: number;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  life: number;
}

export function FruitGame() {
  const skin = useSkin("fruit");
  const [mode, setMode] = useState<Mode>("classic");
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [final, setFinal] = useState<{ score: number; best: boolean } | null>(null);
  const game = useRef<FruitState>(newGame("classic"));
  const trail = useRef<SwipePoint[]>([]);
  const down = useRef(false);
  const splats = useRef<Splat[]>([]);
  const drops = useRef<Drop[]>([]);
  const popups = useRef<Popup[]>([]);
  const slashes = useRef<Slash[]>([]);
  const flash = useRef(0);
  const clock = useRef(0);
  const board = useRef<HTMLCanvasElement | null>(null);
  /** Screen pixels per game unit, so the fruit pictures are drawn sharp. */
  const pixels = useRef(1);
  const canvas = useSharpCanvas();

  const begin = useCallback(() => {
    game.current = newGame(mode);
    splats.current = [];
    drops.current = [];
    slashes.current = [];
    popups.current = [];
    trail.current = [];
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("fruit");
    playSound("stSlice");
  }, [mode]);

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
  useKeys((event) => {
    if (event.repeat) return;
    if (event.key === " " || event.key === "Enter") {
      if (phase !== "playing") begin();
      else setPaused((value) => !value);
    } else if ((event.key === "p" || event.key === "P") && phase === "playing") setPaused((value) => !value);
  });

  const toGame = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * WIDTH, y: ((event.clientY - rect.top) / rect.height) * HEIGHT };
  };

  function handleEvents(events: ReturnType<typeof swipe>) {
    for (const event of events) {
      if (event.kind === "slice") {
        const fruit = FRUITS[event.fruit];
        playSound("stSlice");
        // A splat on the board: a main blob with droplets flung out along the cut.
        const blobs: Array<[number, number, number]> = [];
        for (let i = 0; i < 14; i += 1) {
          const along = (Math.random() - 0.5) * fruit.r * 4.5;
          const across = (Math.random() - 0.5) * fruit.r * 1.2;
          blobs.push([Math.cos(event.angle) * along - Math.sin(event.angle) * across, Math.sin(event.angle) * along + Math.cos(event.angle) * across, 2 + Math.random() * fruit.r * 0.35]);
        }
        splats.current.push({ x: event.x, y: event.y, r: fruit.r * 0.95, colour: fruit.juice, life: 1, blobs });
        if (splats.current.length > 24) splats.current.shift();
        for (let i = 0; i < 26; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const s = 100 + Math.random() * 320;
          drops.current.push({ x: event.x, y: event.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 120, life: 0.7 + Math.random() * 0.5, colour: fruit.juice, size: 1.5 + Math.random() * 3.5 });
        }
        slashes.current.push({ x: event.x, y: event.y, angle: event.angle, length: fruit.r * 3.2, life: 1 });
      } else if (event.kind === "combo") {
        playSound("stPerfect");
        popups.current.push({ x: event.x, y: event.y - 30, text: `${event.count} fruit combo +${event.bonus}`, life: 1.4 });
      } else if (event.kind === "bomb") {
        playSound("boom");
        flash.current = 1;
        for (let i = 0; i < 40; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const s = 150 + Math.random() * 450;
          drops.current.push({ x: event.x, y: event.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6 + Math.random() * 0.6, colour: i % 3 ? "#ffb340" : "#ffffff", size: 2 + Math.random() * 3 });
        }
        if (game.current.mode === "timed") popups.current.push({ x: event.x, y: event.y, text: "-10", life: 1.2 });
      } else if (event.kind === "miss") {
        if (game.current.mode === "classic") playSound("crash");
      } else if (event.kind === "throw") {
        playSound("pbLaunch");
      } else if (event.kind === "over") {
        const best = submitScore("fruit", game.current.mode, game.current.score);
        window.setTimeout(() => playSound(best ? "win" : "lose"), 400);
        window.setTimeout(() => {
          setFinal({ score: game.current.score, best });
          setPhase("over");
        }, 900);
      }
    }
  }

  const pointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    down.current = true;
    const point = toGame(event);
    trail.current = [{ ...point, t: clock.current / 1000 }];
  };
  const pointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    // The blade follows the mouse even without a click, as on the touchscreen original's trail.
    const point = { ...toGame(event), t: clock.current / 1000 };
    trail.current.push(point);
    if (trail.current.length > 14) trail.current.shift();
    if (phase === "playing" && !paused && trail.current.length >= 2) handleEvents(swipe(game.current, trail.current.slice(-2)));
  };
  const pointerUp = () => {
    down.current = false;
  };

  function drawBoard(width: number, height: number): HTMLCanvasElement {
    if (board.current && board.current.width === width && board.current.dataset.skin === skin) return board.current;
    const paper = document.createElement("canvas");
    paper.width = width;
    paper.height = height;
    paper.dataset.skin = skin;
    const ctx = paper.getContext("2d")!;
    const dark = skin === "night";
    const planks = 6;
    for (let i = 0; i < planks; i += 1) {
      const y = (i * height) / planks;
      const gradient = ctx.createLinearGradient(0, y, 0, y + height / planks);
      gradient.addColorStop(0, dark ? "#2a1f3a" : i % 2 ? "#a86a3c" : "#b87845");
      gradient.addColorStop(1, dark ? "#1c1428" : i % 2 ? "#8d5530" : "#9c6035");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, y, width, height / planks);
      // Grain lines and knots.
      for (let g = 0; g < 14; g += 1) {
        ctx.strokeStyle = dark ? "rgba(255,255,255,0.04)" : "rgba(60,30,10,0.18)";
        ctx.lineWidth = 1 + Math.random() * 2;
        ctx.beginPath();
        const gy = y + Math.random() * (height / planks);
        ctx.moveTo(0, gy);
        for (let x = 0; x <= width; x += 30) ctx.lineTo(x, gy + Math.sin(x * 0.01 + g) * 3);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(0, y, width, 3);
    }
    const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.3, width / 2, height / 2, height);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.5)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
    board.current = paper;
    return paper;
  }

  function drawWhole(ctx: CanvasRenderingContext2D, fruit: Flying) {
    ctx.save();
    ctx.translate(fruit.x, fruit.y);
    ctx.rotate(fruit.angle);
    if (fruit.kind === "bomb") {
      const r = fruit.r;
      // A glossy black iron ball with a blue rim light, a brass cap and a fizzing fuse.
      const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r);
      body.addColorStop(0, "#7a7f8c");
      body.addColorStop(0.35, "#2a2c33");
      body.addColorStop(1, "#060608");
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(120,170,255,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r - 1.5, 0.2, 1.6);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.38, -r * 0.42, r * 0.22, r * 0.12, -0.6, 0, Math.PI * 2);
      ctx.fill();
      const cap = ctx.createLinearGradient(-8, 0, 8, 0);
      cap.addColorStop(0, "#8a6a2a");
      cap.addColorStop(0.5, "#f0d08a");
      cap.addColorStop(1, "#7a5a1a");
      ctx.fillStyle = cap;
      ctx.fillRect(-8, -r - 7, 16, 10);
      ctx.strokeStyle = "#c9a56a";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, -r - 7);
      ctx.quadraticCurveTo(12, -r - 20, 5, -r - 30);
      ctx.stroke();
      const flicker = 0.7 + Math.sin(clock.current / 30) * 0.3;
      const spark = ctx.createRadialGradient(5, -r - 30, 0, 5, -r - 30, 14 * flicker);
      spark.addColorStop(0, "#ffffff");
      spark.addColorStop(0.3, "#ffe26a");
      spark.addColorStop(1, "rgba(255,90,20,0)");
      ctx.fillStyle = spark;
      ctx.beginPath();
      ctx.arc(5, -r - 30, 14 * flicker, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff3b0";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i += 1) {
        const a = i + clock.current / 90;
        ctx.beginPath();
        ctx.moveTo(5 + Math.cos(a) * 5, -r - 30 + Math.sin(a) * 5);
        ctx.lineTo(5 + Math.cos(a) * 12 * flicker, -r - 30 + Math.sin(a) * 12 * flicker);
        ctx.stroke();
      }
      ctx.fillStyle = "#ff3048";
      ctx.font = "700 18px Fredoka, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✕", 0, 6);
      ctx.restore();
      return;
    }
    const sprite = wholeSprite(fruit.kind, fruit.r, pixels.current);
    const size = sprite.width / pixels.current;
    ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  /** A soft shadow on the board under a flying fruit, so it looks lifted off the wood. */
  function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    const gradient = ctx.createRadialGradient(x + r * 0.35, y + r * 0.55, 0, x + r * 0.35, y + r * 0.55, r * 1.2);
    gradient.addColorStop(0, "rgba(0,0,0,0.28)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(x + r * 0.35, y + r * 0.55, r * 1.2, r * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawHalf(ctx: CanvasRenderingContext2D, half: Half) {
    const r = half.r;
    const scale = pixels.current;
    ctx.save();
    ctx.translate(half.x, half.y);
    ctx.rotate(half.angle);
    // Keep only this half: the cut runs along the local x axis.
    ctx.beginPath();
    ctx.rect(-r * 1.6, half.side === 1 ? 0 : -r * 1.6, r * 3.2, r * 1.6);
    ctx.clip();
    // The skin behind, then the juicy cut face on top, set in a little so a crescent of skin shows round the edge.
    const skin = wholeSprite(half.kind, r, scale);
    const skinSize = skin.width / scale;
    ctx.drawImage(skin, -skinSize / 2, -skinSize / 2, skinSize, skinSize);
    const face = faceSprite(half.kind, r, scale);
    const faceSize = (face.width / scale) * 0.92;
    ctx.drawImage(face, -faceSize / 2, -faceSize / 2 - half.side * r * 0.05, faceSize, faceSize);
    // A darker line along the cut edge gives the slice some thickness.
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(-r, half.side === 1 ? 0 : -1.5, r * 2, 1.5);
    ctx.restore();
  }

  function draw(dt: number) {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const scale = element.width / WIDTH;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(drawBoard(element.width, element.height), 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    pixels.current = scale;
    const state = game.current;

    for (const splat of splats.current) {
      ctx.globalAlpha = Math.min(1, Math.max(0, splat.life) * 1.4) * 0.6;
      // One path for the whole splat, so overlapping drops don't show darker rings.
      ctx.fillStyle = splat.colour;
      ctx.beginPath();
      ctx.arc(splat.x, splat.y, splat.r, 0, Math.PI * 2);
      for (const [bx, by, br] of splat.blobs) {
        ctx.moveTo(splat.x + bx + br, splat.y + by);
        ctx.arc(splat.x + bx, splat.y + by, br, 0, Math.PI * 2);
      }
      ctx.fill("nonzero");
      splat.life -= dt * 0.12;
    }
    splats.current = splats.current.filter((splat) => splat.life > 0);
    ctx.globalAlpha = 1;

    for (const half of state.halves) drawShadow(ctx, half.x, half.y, half.r * 0.8);
    for (const fruit of state.flying) drawShadow(ctx, fruit.x, fruit.y, fruit.r);
    for (const half of state.halves) drawHalf(ctx, half);
    for (const fruit of state.flying) drawWhole(ctx, fruit);

    // The bright sliver along each fresh cut.
    for (const slash of slashes.current) {
      slash.life -= dt * 5;
      if (slash.life <= 0) continue;
      ctx.save();
      ctx.translate(slash.x, slash.y);
      ctx.rotate(slash.angle);
      ctx.globalAlpha = slash.life;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(-slash.length / 2, 0);
      ctx.quadraticCurveTo(0, -4 * slash.life, slash.length / 2, 0);
      ctx.quadraticCurveTo(0, 4 * slash.life, -slash.length / 2, 0);
      ctx.fill();
      ctx.restore();
    }
    slashes.current = slashes.current.filter((slash) => slash.life > 0);
    ctx.globalAlpha = 1;

    for (const drop of drops.current) {
      drop.vy += 900 * dt;
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      drop.life -= dt * 1.6;
      // Each drop is stretched along the way it's flying.
      ctx.globalAlpha = Math.min(1, Math.max(0, drop.life) * 1.5);
      ctx.fillStyle = drop.colour;
      const speed = Math.hypot(drop.vx, drop.vy);
      ctx.beginPath();
      ctx.ellipse(drop.x, drop.y, drop.size + Math.min(8, speed * 0.012), drop.size, Math.atan2(drop.vy, drop.vx), 0, Math.PI * 2);
      ctx.fill();
    }
    drops.current = drops.current.filter((drop) => drop.life > 0);
    ctx.globalAlpha = 1;

    // The blade: a smooth tapering ribbon, a coloured glow round a bright white core.
    const now = clock.current / 1000;
    const recent = trail.current.filter((point) => now - point.t < 0.16);
    if (recent.length >= 2) {
      // Smooth the points so the ribbon curves instead of kinking.
      const points: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < recent.length - 1; i += 1) {
        const a = recent[i];
        const b = recent[i + 1];
        for (let k = 0; k < 4; k += 1) points.push({ x: a.x + ((b.x - a.x) * k) / 4, y: a.y + ((b.y - a.y) * k) / 4 });
      }
      points.push(recent[recent.length - 1]);
      for (let pass = 0; pass < 2; pass += 1)
        for (let i = 1; i < points.length - 1; i += 1) points[i] = { x: (points[i - 1].x + points[i].x * 2 + points[i + 1].x) / 4, y: (points[i - 1].y + points[i].y * 2 + points[i + 1].y) / 4 };
      const ribbon = (width: number) => {
        const left: Array<[number, number]> = [];
        const right: Array<[number, number]> = [];
        points.forEach((point, i) => {
          const next = points[Math.min(points.length - 1, i + 1)];
          const prev = points[Math.max(0, i - 1)];
          const dx = next.x - prev.x;
          const dy = next.y - prev.y;
          const length = Math.hypot(dx, dy) || 1;
          const w = width * Math.sin((i / (points.length - 1)) * Math.PI * 0.5 + 0.05);
          left.push([point.x - (dy / length) * w, point.y + (dx / length) * w]);
          right.push([point.x + (dy / length) * w, point.y - (dx / length) * w]);
        });
        ctx.beginPath();
        left.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        for (let i = right.length - 1; i >= 0; i -= 1) ctx.lineTo(right[i][0], right[i][1]);
        ctx.closePath();
        ctx.fill();
      };
      const night = skin === "night";
      ctx.shadowColor = night ? "#38e8ff" : "#bfe6ff";
      ctx.shadowBlur = 18;
      ctx.fillStyle = night ? "rgba(80,220,255,0.55)" : "rgba(190,230,255,0.55)";
      ribbon(9);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ffffff";
      ribbon(3.6);
    }

    for (const popup of popups.current) {
      popup.life -= dt;
      popup.y -= dt * 30;
      ctx.globalAlpha = Math.min(1, Math.max(0, popup.life));
      ctx.font = "700 26px Fredoka, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.strokeText(popup.text, popup.x, popup.y);
      ctx.fillStyle = "#ffe23f";
      ctx.fillText(popup.text, popup.x, popup.y);
    }
    popups.current = popups.current.filter((popup) => popup.life > 0);
    ctx.globalAlpha = 1;

    // Score, and strikes or time left.
    ctx.font = "700 40px Fredoka, sans-serif";
    ctx.textAlign = "left";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.strokeText(String(state.score), 20, 50);
    ctx.fillStyle = "#ffd23f";
    ctx.fillText(String(state.score), 20, 50);
    ctx.font = "700 16px Fredoka, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(`Best ${myBest("fruit", state.mode) ?? 0}`, 22, 74);
    ctx.textAlign = "right";
    if (state.mode === "classic") {
      for (let i = 0; i < STRIKES; i += 1) {
        ctx.font = "700 34px Fredoka, sans-serif";
        ctx.fillStyle = i < state.strikes ? "#ff3048" : "rgba(255,255,255,0.35)";
        ctx.fillText("✕", WIDTH - 20 - (STRIKES - 1 - i) * 38, 50);
      }
    } else {
      ctx.font = "700 36px Fredoka, sans-serif";
      ctx.fillStyle = state.left < 10 ? "#ff3048" : "#ffffff";
      ctx.fillText(`0:${String(Math.ceil(state.left)).padStart(2, "0")}`, WIDTH - 20, 50);
    }

    if (flash.current > 0) {
      ctx.globalAlpha = flash.current;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.globalAlpha = 1;
      flash.current = Math.max(0, flash.current - dt * 2.5);
    }
  }

  useAnimationLoop((elapsed) => {
    clock.current += elapsed;
    const dt = Math.min(0.05, elapsed / 1000);
    if (phase === "playing" && !paused) handleEvents(step(game.current, dt));
    draw(phase === "playing" && paused ? 0 : dt);
  });

  return (
    <div className="fruit" data-phase={paused ? "paused" : phase}>
      <div className="fruit__options">
        <Segmented label="Mode" value={mode} options={MODES} onChange={(value) => phase !== "playing" && setMode(value)} />
      </div>
      <div className="fruit__screen" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerLeave={pointerUp}>
        <canvas ref={canvas} className="fruit__canvas" aria-label="Fruit Slicer" />
        {phase === "ready" && (
          <Overlay title="Fruit Slicer" note={mode === "classic" ? "Swipe through the fruit. Drop three and it's over. Never slice a bomb." : "Slice as much fruit as you can in sixty seconds. Bombs cost ten points."}>
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Start <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
        {paused && phase === "playing" && (
          <Overlay title="Paused">
            <button type="button" className="gbtn gbtn--primary" onClick={() => setPaused(false)}>
              Resume <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
        {phase === "over" && final && (
          <Overlay title={final.best ? "New best!" : "Game over"} stats={[{ label: "Score", value: final.score, highlight: final.best }, { label: "Best", value: myBest("fruit", mode) ?? final.score }]}>
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </div>
    </div>
  );
}
