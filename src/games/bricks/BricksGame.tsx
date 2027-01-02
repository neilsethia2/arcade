import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { drawText } from "../pixel/font";
import { Overlay, useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import {
  BALL_SIZE,
  HEIGHT,
  LEVELS,
  PADDLE_HEIGHT,
  PADDLE_Y,
  POWER_LABELS,
  WIDTH,
  brickRect,
  newGame,
  step,
  type Brick,
  type BricksState,
  type Colour,
  type Power,
} from "./engine";
import "./bricks.css";

/**
 * The Brick Breaker screen. Move the paddle with the mouse or the arrow
 * keys; bricks burst into sparks, a fast ball leaves a streak, and each
 * level opens with its name. Silver bricks crack before they break, gold
 * steel rings, bombs flash, and prize bricks shine and drop capsules.
 */

const POWER_COLOURS: Record<Power, string> = { wide: "#2f8fff", multi: "#ff4fd8", slow: "#3dffa0", fire: "#ff7a1a", life: "#ff3b4a" };
const POWER_LETTERS: Record<Power, string> = { wide: "W", multi: "M", slow: "S", fire: "F", life: "+" };

type Phase = "ready" | "playing" | "over";

interface Look {
  background: string;
  bricks: Record<Colour, string>;
  paddle: string;
  ball: string;
  text: string;
  glow: boolean;
  walls: string;
}

const LOOKS: Record<string, Look> = {
  arcade: {
    background: "#000000",
    bricks: { red: "#d8262e", orange: "#e88a1c", green: "#20a84a", yellow: "#e8d52a" },
    paddle: "#2f8fff",
    ball: "#ffffff",
    text: "#d9d9d9",
    glow: false,
    walls: "#6d6d6d",
  },
  neon: {
    background: "#070a1f",
    bricks: { red: "#ff3f6a", orange: "#ff9a3b", green: "#3dff8a", yellow: "#ffe23f" },
    paddle: "#35f2ff",
    ball: "#ffffff",
    text: "#e6ebff",
    glow: true,
    walls: "#2a3366",
  },
};

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  colour: string;
}

export function BricksGame() {
  const skin = useSkin("bricks");
  const look = LOOKS[skin] ?? LOOKS.arcade;
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [final, setFinal] = useState<{ score: number; level: number; best: boolean; champion: boolean } | null>(null);
  const game = useRef<BricksState>(newGame());
  const paddle = useRef(WIDTH / 2);
  const keys = useRef({ left: false, right: false });
  const sparks = useRef<Spark[]>([]);
  const trails = useRef<Array<Array<{ x: number; y: number }>>>([]);
  const banner = useRef<{ text: string; sub: string; life: number } | null>(null);
  const flashes = useRef<Array<{ x: number; y: number; life: number; colour: string; big: boolean }>>([]);
  const champion = useRef(false);
  const shake = useRef(0);
  const spare = useRef(0);
  const clock = useRef(0);
  const canvas = useSharpCanvas();

  const begin = useCallback(() => {
    game.current = newGame();
    sparks.current = [];
    trails.current = [];
    flashes.current = [];
    champion.current = false;
    banner.current = { text: "LEVEL 1", sub: game.current.layout, life: 110 };
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("bricks");
    playSound("pongScore");
  }, []);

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
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") keys.current.left = true;
      else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") keys.current.right = true;
      else if (event.repeat) return;
      else if (event.key === " " || event.key === "Enter") {
        if (phase !== "playing") begin();
        else setPaused((value) => !value);
      } else if ((event.key === "p" || event.key === "P") && phase === "playing") setPaused((value) => !value);
    },
    (event) => {
      if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") keys.current.left = false;
      if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") keys.current.right = false;
    },
  );

  const follow = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    paddle.current = ((event.clientX - rect.left) / rect.width) * WIDTH;
  };

  function burst(x: number, y: number, colour: string) {
    for (let i = 0; i < 12; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 3;
      sparks.current.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, life: 1, colour });
    }
  }

  function tick() {
    const state = game.current;
    if (keys.current.left) paddle.current -= 9;
    if (keys.current.right) paddle.current += 9;
    paddle.current = Math.max(0, Math.min(WIDTH, paddle.current));
    const events = step(state, paddle.current);
    for (const event of events) {
      switch (event.kind) {
        case "paddle":
          playSound("pongPaddle");
          break;
        case "wall":
          playSound("pongWall");
          break;
        case "brick": {
          playSound(event.brick === "prize" ? "pbTarget" : "bkBrick");
          const rect = brickRect(event);
          burst(rect.x + rect.w / 2, rect.y + rect.h / 2, event.brick === "tough" ? "#d9dde6" : look.bricks[event.colour]);
          shake.current = Math.max(shake.current, 2);
          break;
        }
        case "dent": {
          playSound("pbRubber");
          const rect = brickRect(event);
          flashes.current.push({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, life: 1, colour: "#ffffff", big: false });
          break;
        }
        case "steel":
          playSound("pbWall");
          break;
        case "bomb": {
          playSound("boom");
          const rect = brickRect(event);
          flashes.current.push({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, life: 1, colour: "#ffb340", big: true });
          shake.current = 7;
          break;
        }
        case "capsule":
          playSound(event.power === "life" ? "extraLife" : "power");
          banner.current = { text: POWER_LABELS[event.power].toUpperCase(), sub: "", life: 70 };
          break;
        case "faster":
          playSound("milestone");
          break;
        case "shrink":
          playSound("pbWarning");
          break;
        case "lost":
          playSound("crash");
          shake.current = 6;
          trails.current = [];
          break;
        case "cleared":
          playSound("bigClear");
          banner.current = { text: `LEVEL ${event.level + 1}`, sub: state.layout, life: 140 };
          break;
        case "champion":
          champion.current = true;
          window.setTimeout(() => playSound("win"), 400);
          banner.current = { text: "ALL 10 CLEARED!", sub: `Bonus levels: ${state.layout}`, life: 180 };
          break;
        case "over": {
          const best = submitScore("bricks", "score", state.score);
          window.setTimeout(() => playSound(best ? "win" : "lose"), 300);
          setFinal({ score: state.score, level: state.level, best, champion: champion.current });
          setPhase("over");
          break;
        }
        default:
      }
    }
    trails.current = state.balls.map((ball, i) => {
      const trail = trails.current[i] ?? [];
      trail.unshift({ x: ball.x, y: ball.y });
      if (trail.length > 8) trail.pop();
      return trail;
    });
    for (const flash of flashes.current) flash.life -= 0.06;
    flashes.current = flashes.current.filter((flash) => flash.life > 0);
    if (banner.current) {
      banner.current.life -= 1;
      if (banner.current.life <= 0) banner.current = null;
    }
    for (const spark of sparks.current) {
      spark.x += spark.vx;
      spark.y += spark.vy;
      spark.vy += 0.12;
      spark.life -= 0.03;
    }
    sparks.current = sparks.current.filter((spark) => spark.life > 0);
    shake.current *= 0.85;
  }

  function drawBrick(ctx: CanvasRenderingContext2D, brick: Brick, now: number) {
    const rect = brickRect(brick);
    const x = rect.x + 1;
    const y = rect.y + 1;
    const w = rect.w - 2;
    const h = rect.h - 2;
    let colour = look.bricks[brick.colour];
    if (brick.kind === "tough") colour = brick.max >= 3 ? "#8a909c" : "#c7ccd6";
    if (brick.kind === "steel") colour = "#c9a227";
    if (brick.kind === "bomb") colour = Math.floor(now / 300) % 2 ? "#3a3a3a" : "#262626";
    if (look.glow) {
      ctx.shadowColor = brick.kind === "bomb" ? "#ff6a00" : colour;
      ctx.shadowBlur = 10;
    }
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
    ctx.shadowBlur = 0;
    // A lighter top edge and darker bottom edge so each brick looks solid.
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.fillRect(x, y, w, 2);
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.fillRect(x, y + h - 2, w, 2);
    if (brick.kind === "steel") {
      // Rivets and a diagonal shine.
      ctx.fillStyle = "rgba(255,240,180,0.9)";
      ctx.fillRect(x + 3, y + 4, 2, 2);
      ctx.fillRect(x + w - 5, y + 4, 2, 2);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      const shine = ((now / 12 + brick.col * 11) % (w * 3)) - w;
      ctx.fillRect(x + Math.max(0, shine), y + 2, Math.max(0, Math.min(5, w - shine)), h - 4);
    } else if (brick.kind === "tough") {
      // Cracks appear once it has been hit.
      const damage = brick.max - brick.hp;
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = 1;
      if (damage > 0) {
        ctx.beginPath();
        ctx.moveTo(x + w * 0.3, y);
        ctx.lineTo(x + w * 0.45, y + h * 0.5);
        ctx.lineTo(x + w * 0.38, y + h);
        if (damage > 1) {
          ctx.moveTo(x + w * 0.7, y);
          ctx.lineTo(x + w * 0.6, y + h * 0.6);
        }
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(x + 2, y + 3, w - 4, 1);
    } else if (brick.kind === "bomb") {
      ctx.fillStyle = "#ff5a1f";
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffd23f";
      ctx.fillRect(x + w / 2 + 2, y + 1, 2, 2);
    } else if (brick.kind === "prize") {
      // A sparkle moving across the brick.
      const t = ((now / 700 + brick.col * 0.13 + brick.row * 0.21) % 1) * (w + 8) - 4;
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillRect(x + Math.max(0, t), y + 2, Math.max(0, Math.min(3, w - t)), h - 4);
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }

  function draw(now: number) {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const scale = element.width / WIDTH;
    const state = game.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = look.background;
    ctx.fillRect(0, 0, element.width, element.height);
    const jolt = shake.current;
    ctx.setTransform(scale, 0, 0, scale, (Math.random() - 0.5) * jolt * scale, (Math.random() - 0.5) * jolt * scale);
    if (look.glow) {
      const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
      gradient.addColorStop(0, "#0d1440");
      gradient.addColorStop(1, "#05061a");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    // Side and top walls, as on the cabinet.
    ctx.fillStyle = look.walls;
    ctx.fillRect(0, 44, WIDTH, 4);

    // Score, balls and wall number in the arcade's blocky digits.
    drawText(ctx, String(state.score).padStart(3, "0"), 16, 10, look.text, 3);
    // Balls left, as little balls in the middle; the level on the right.
    for (let i = 0; i < Math.min(6, state.ballsLeft - (state.balls.length ? 1 : 0)); i += 1) {
      ctx.fillStyle = look.ball;
      ctx.fillRect(WIDTH / 2 - 30 + i * 12, 16, BALL_SIZE, BALL_SIZE);
    }
    drawText(ctx, `L${state.level}`, WIDTH - 16, 10, look.text, 3, "right");
    // Timed powers, as shrinking bars under the top wall.
    const timers: Array<[number, number, string]> = [
      [state.wideFor, 60 * 15, POWER_COLOURS.wide],
      [state.slowFor, 60 * 10, POWER_COLOURS.slow],
      [state.fireFor, 60 * 8, POWER_COLOURS.fire],
    ];
    timers.filter(([left]) => left > 0).forEach(([left, total, colour], i) => {
      ctx.fillStyle = colour;
      ctx.fillRect(16, 52 + i * 4, (WIDTH - 32) * (left / total), 2);
    });

    for (const brick of state.bricks) if (brick.alive) drawBrick(ctx, brick, now);

    for (const flash of flashes.current) {
      ctx.globalAlpha = Math.max(0, flash.life) * 0.8;
      ctx.fillStyle = flash.colour;
      const size = flash.big ? 60 * (1.4 - flash.life) : 18;
      ctx.beginPath();
      ctx.arc(flash.x, flash.y, size / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Falling capsules: a rounded pill with the power's letter.
    for (const capsule of state.capsules) {
      const colour = POWER_COLOURS[capsule.power];
      const pill = ctx.createLinearGradient(0, capsule.y - 6, 0, capsule.y + 6);
      pill.addColorStop(0, "#ffffff");
      pill.addColorStop(0.35, colour);
      pill.addColorStop(1, "#000000");
      ctx.fillStyle = pill;
      ctx.beginPath();
      ctx.roundRect(capsule.x - 14, capsule.y - 6, 28, 12, 6);
      ctx.fill();
      drawText(ctx, POWER_LETTERS[capsule.power], capsule.x, capsule.y - 3, "#ffffff", 1, "center");
    }

    for (const spark of sparks.current) {
      ctx.globalAlpha = Math.max(0, spark.life);
      ctx.fillStyle = spark.colour;
      ctx.fillRect(spark.x - 1.5, spark.y - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;

    // Paddle.
    if (look.glow) {
      ctx.shadowColor = look.paddle;
      ctx.shadowBlur = 16;
    }
    ctx.fillStyle = look.paddle;
    const w = state.paddleWidth;
    ctx.beginPath();
    ctx.roundRect(state.paddleX - w / 2, PADDLE_Y, w, PADDLE_HEIGHT, 3);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Balls and their streaks. A fireball burns orange.
    const fire = state.fireFor > 0;
    state.balls.forEach((ball, index) => {
      const trail = trails.current[index] ?? [];
      trail.forEach((point, i) => {
        ctx.globalAlpha = (fire ? 0.5 : 0.25) * (1 - i / trail.length);
        ctx.fillStyle = fire ? (i % 2 ? "#ff3b1a" : "#ffb340") : look.glow ? look.paddle : look.ball;
        const size = fire ? BALL_SIZE + 3 - i * 0.4 : BALL_SIZE;
        ctx.fillRect(point.x - size / 2, point.y - size / 2, size, size);
      });
      ctx.globalAlpha = 1;
      if (look.glow || fire) {
        ctx.shadowColor = fire ? "#ff7a1a" : "#ffffff";
        ctx.shadowBlur = 14;
      }
      ctx.fillStyle = fire ? "#fff1c4" : look.ball;
      ctx.fillRect(ball.x - BALL_SIZE / 2, ball.y - BALL_SIZE / 2, BALL_SIZE, BALL_SIZE);
      ctx.shadowBlur = 0;
    });

    // The level's name, and power names, fade in the middle of the screen.
    if (banner.current) {
      const fade = Math.min(1, banner.current.life / 30);
      ctx.globalAlpha = fade;
      drawText(ctx, banner.current.text, WIDTH / 2, 300, look.text, 3, "center");
      if (banner.current.sub) drawText(ctx, banner.current.sub.toUpperCase(), WIDTH / 2, 330, look.paddle, 2, "center");
      ctx.globalAlpha = 1;
    }
  }

  useAnimationLoop((elapsed) => {
    clock.current += elapsed;
    if (phase === "playing" && !paused) {
      spare.current += elapsed;
      let steps = 0;
      while (spare.current >= 1000 / 60 && steps < 5) {
        tick();
        spare.current -= 1000 / 60;
        steps += 1;
      }
      if (steps === 5) spare.current = 0;
    }
    draw(clock.current);
  });

  return (
    <div className="bricks" data-phase={paused ? "paused" : phase}>
      <div className="bricks__screen" onPointerMove={follow} onPointerDown={() => phase !== "playing" && begin()}>
        <canvas ref={canvas} className="bricks__canvas" aria-label="Brick Breaker" />
        {phase === "ready" && (
          <Overlay title="Brick Breaker" note={`${LEVELS} levels, each a different layout. Silver bricks need more hits, gold never breaks, bombs blow up their neighbours, and shining bricks drop power-ups.`}>
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Start <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
        {phase === "playing" && paused && (
          <Overlay title="Paused">
            <button type="button" className="gbtn gbtn--primary" onClick={() => setPaused(false)}>
              Resume <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
        {phase === "over" && final && (
          <Overlay
            title={final.best ? "New high score!" : "Game over"}
            stats={[
              { label: "Score", value: final.score, highlight: final.best },
              { label: final.champion ? "Champion" : "Level", value: final.champion ? `All ${LEVELS} + ${final.level - LEVELS - 1}` : final.level },
              { label: "Best", value: myBest("bricks", "score") ?? final.score },
            ]}
          >
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </div>
      <p className="bricks__hint">Move with the mouse or ← →. Space pauses. Catch the capsules: W wide, M multi-ball, S slow, F fireball, + extra ball.</p>
    </div>
  );
}
