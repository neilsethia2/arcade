import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import "@fontsource/fredoka/latin-700.css";
import { Segmented } from "../../components/Segmented";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { Overlay, useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { FRUITS, HEIGHT, STRIKES, WIDTH, newGame, step, swipe, type Flying, type FruitState, type Half, type Mode, type SwipePoint } from "./engine";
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
  const flash = useRef(0);
  const clock = useRef(0);
  const board = useRef<HTMLCanvasElement | null>(null);
  const canvas = useSharpCanvas();

  const begin = useCallback(() => {
    game.current = newGame(mode);
    splats.current = [];
    drops.current = [];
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
        const blobs: Array<[number, number, number]> = Array.from({ length: 7 }, () => [(Math.random() - 0.5) * 50, (Math.random() - 0.5) * 50, 6 + Math.random() * 14]);
        splats.current.push({ x: event.x, y: event.y, r: fruit.r * 1.3, colour: fruit.juice, life: 1, blobs });
        for (let i = 0; i < 16; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const s = 80 + Math.random() * 240;
          drops.current.push({ x: event.x, y: event.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, life: 1, colour: fruit.juice });
        }
      } else if (event.kind === "combo") {
        playSound("stPerfect");
        popups.current.push({ x: event.x, y: event.y - 30, text: `${event.count} fruit combo +${event.bonus}`, life: 1.4 });
      } else if (event.kind === "bomb") {
        playSound("boom");
        flash.current = 1;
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
      const body = ctx.createRadialGradient(-8, -8, 2, 0, 0, fruit.r);
      body.addColorStop(0, "#6a6a72");
      body.addColorStop(1, "#111114");
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(0, 0, fruit.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2a2a30";
      ctx.fillRect(-7, -fruit.r - 8, 14, 10);
      ctx.strokeStyle = "#c9a56a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -fruit.r - 8);
      ctx.quadraticCurveTo(10, -fruit.r - 22, 4, -fruit.r - 30);
      ctx.stroke();
      // A fizzing spark on the fuse.
      ctx.fillStyle = Math.floor(clock.current / 60) % 2 ? "#ffef6a" : "#ff7a1a";
      ctx.beginPath();
      ctx.arc(4, -fruit.r - 30, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ff3048";
      ctx.font = "700 18px Fredoka, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✕", 0, 6);
      ctx.restore();
      return;
    }
    const look = FRUITS[fruit.kind];
    const r = fruit.r;
    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    body.addColorStop(0, look.skin2);
    body.addColorStop(1, look.skin);
    ctx.fillStyle = body;
    ctx.beginPath();
    if (fruit.kind === "lemon") ctx.ellipse(0, 0, r * 1.15, r * 0.9, 0, 0, Math.PI * 2);
    else if (fruit.kind === "watermelon") ctx.ellipse(0, 0, r * 1.2, r * 0.95, 0, 0, Math.PI * 2);
    else ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    if (fruit.kind === "watermelon") {
      ctx.strokeStyle = "rgba(10,60,20,0.55)";
      ctx.lineWidth = 5;
      for (let i = -2; i <= 2; i += 1) {
        ctx.beginPath();
        ctx.ellipse(i * r * 0.35, 0, r * 0.12, r * 0.9, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (fruit.kind === "apple" || fruit.kind === "peach" || fruit.kind === "plum") {
      ctx.strokeStyle = "#5a3012";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.8);
      ctx.lineTo(3, -r * 1.2);
      ctx.stroke();
      ctx.fillStyle = "#3fae4a";
      ctx.beginPath();
      ctx.ellipse(r * 0.3, -r * 1.05, r * 0.3, r * 0.14, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (fruit.kind === "coconut" || fruit.kind === "kiwi") {
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      for (let i = 0; i < 20; i += 1) ctx.fillRect(Math.cos(i * 2.4) * r * 0.7, Math.sin(i * 1.7) * r * 0.7, 2, 2);
    }
    // A shiny highlight.
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHalf(ctx: CanvasRenderingContext2D, half: Half) {
    const look = FRUITS[half.kind];
    const r = half.r;
    ctx.save();
    ctx.translate(half.x, half.y);
    ctx.rotate(half.angle);
    ctx.beginPath();
    // A half moon: the cut edge is flat along the local x axis.
    if (half.side === 1) ctx.arc(0, 0, r, 0, Math.PI);
    else ctx.arc(0, 0, r, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = look.skin;
    ctx.fill();
    ctx.beginPath();
    if (half.side === 1) ctx.arc(0, 0, r * 0.86, 0, Math.PI);
    else ctx.arc(0, 0, r * 0.86, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = look.rind;
    ctx.fill();
    ctx.beginPath();
    if (half.side === 1) ctx.arc(0, 0, r * 0.78, 0, Math.PI);
    else ctx.arc(0, 0, r * 0.78, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = look.flesh;
    ctx.fill();
    ctx.fillStyle = look.seeds;
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI + 0.3;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.35 * half.side, 2.2, 3.5, a, 0, Math.PI * 2);
      ctx.fill();
    }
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
    const state = game.current;

    for (const splat of splats.current) {
      ctx.globalAlpha = Math.max(0, splat.life) * 0.55;
      ctx.fillStyle = splat.colour;
      ctx.beginPath();
      ctx.arc(splat.x, splat.y, splat.r, 0, Math.PI * 2);
      ctx.fill();
      for (const [bx, by, br] of splat.blobs) {
        ctx.beginPath();
        ctx.arc(splat.x + bx, splat.y + by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      splat.life -= dt * 0.18;
    }
    splats.current = splats.current.filter((splat) => splat.life > 0);
    ctx.globalAlpha = 1;

    for (const half of state.halves) drawHalf(ctx, half);
    for (const fruit of state.flying) drawWhole(ctx, fruit);

    for (const drop of drops.current) {
      drop.vy += 900 * dt;
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      drop.life -= dt * 1.6;
      ctx.globalAlpha = Math.max(0, drop.life);
      ctx.fillStyle = drop.colour;
      ctx.beginPath();
      ctx.arc(drop.x, drop.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    drops.current = drops.current.filter((drop) => drop.life > 0);
    ctx.globalAlpha = 1;

    // The blade: a glowing streak that thins towards its tail.
    const now = clock.current / 1000;
    const recent = trail.current.filter((point) => now - point.t < 0.15);
    if (recent.length >= 2) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 1; i < recent.length; i += 1) {
        const f = i / recent.length;
        ctx.strokeStyle = skin === "night" ? `rgba(120, 230, 255, ${f})` : `rgba(255, 255, 255, ${f})`;
        ctx.shadowColor = skin === "night" ? "#38e8ff" : "#ffffff";
        ctx.shadowBlur = 12;
        ctx.lineWidth = 2 + f * 7;
        ctx.beginPath();
        ctx.moveTo(recent[i - 1].x, recent[i - 1].y);
        ctx.lineTo(recent[i].x, recent[i].y);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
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
