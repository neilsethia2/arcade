import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { drawText } from "../pixel/font";
import { Overlay, useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import {
  BALL_SIZE,
  BALLS,
  HEIGHT,
  PADDLE_HEIGHT,
  PADDLE_Y,
  ROW_COLOURS,
  WIDTH,
  brickRect,
  newGame,
  step,
  type BricksState,
  type Colour,
} from "./engine";
import "./bricks.css";

/**
 * The Brick Breaker screen. Move the paddle with the mouse or the arrow
 * keys; bricks burst into sparks, a fast ball leaves a streak, and the
 * walls keep coming.
 */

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
  const [final, setFinal] = useState<{ score: number; wall: number; best: boolean } | null>(null);
  const game = useRef<BricksState>(newGame());
  const paddle = useRef(WIDTH / 2);
  const keys = useRef({ left: false, right: false });
  const sparks = useRef<Spark[]>([]);
  const trail = useRef<Array<{ x: number; y: number }>>([]);
  const shake = useRef(0);
  const spare = useRef(0);
  const clock = useRef(0);
  const canvas = useSharpCanvas();

  const begin = useCallback(() => {
    game.current = newGame();
    sparks.current = [];
    trail.current = [];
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
    if (keys.current.left) paddle.current -= 7;
    if (keys.current.right) paddle.current += 7;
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
          playSound("bkBrick");
          const rect = brickRect({ row: event.row, col: event.col, alive: false });
          burst(rect.x + rect.w / 2, rect.y + rect.h / 2, look.bricks[event.colour]);
          shake.current = Math.max(shake.current, 2);
          break;
        }
        case "faster":
          playSound("milestone");
          break;
        case "shrink":
          playSound("pbWarning");
          break;
        case "lost":
          playSound("crash");
          shake.current = 6;
          trail.current = [];
          break;
        case "cleared":
          playSound("bigClear");
          break;
        case "over": {
          const best = submitScore("bricks", "score", state.score);
          window.setTimeout(() => playSound(best ? "win" : "lose"), 300);
          setFinal({ score: state.score, wall: state.wall, best });
          setPhase("over");
          break;
        }
        default:
      }
    }
    if (state.ball) {
      trail.current.unshift({ x: state.ball.x, y: state.ball.y });
      if (trail.current.length > 8) trail.current.pop();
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

  function draw() {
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
    drawText(ctx, String(phase === "playing" ? Math.min(BALLS, BALLS - state.ballsLeft + 1) : 1), WIDTH / 2, 10, look.text, 3, "center");
    drawText(ctx, String(state.wall), WIDTH - 16, 10, look.text, 3, "right");

    for (const brick of state.bricks) {
      if (!brick.alive) continue;
      const rect = brickRect(brick);
      const colour = look.bricks[ROW_COLOURS[brick.row]];
      if (look.glow) {
        ctx.shadowColor = colour;
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = colour;
      ctx.fillRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
      ctx.shadowBlur = 0;
      // A lighter top edge and darker bottom edge so each brick looks solid.
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(rect.x + 1, rect.y + 1, rect.w - 2, 2);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(rect.x + 1, rect.y + rect.h - 3, rect.w - 2, 2);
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

    // Ball and its streak.
    if (state.ball) {
      trail.current.forEach((point, i) => {
        ctx.globalAlpha = 0.25 * (1 - i / trail.current.length);
        ctx.fillStyle = look.glow ? look.paddle : look.ball;
        ctx.fillRect(point.x - BALL_SIZE / 2, point.y - BALL_SIZE / 2, BALL_SIZE, BALL_SIZE);
      });
      ctx.globalAlpha = 1;
      if (look.glow) {
        ctx.shadowColor = "#ffffff";
        ctx.shadowBlur = 14;
      }
      ctx.fillStyle = look.ball;
      ctx.fillRect(state.ball.x - BALL_SIZE / 2, state.ball.y - BALL_SIZE / 2, BALL_SIZE, BALL_SIZE);
      ctx.shadowBlur = 0;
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
    draw();
  });

  return (
    <div className="bricks" data-phase={paused ? "paused" : phase}>
      <div className="bricks__screen" onPointerMove={follow} onPointerDown={() => phase !== "playing" && begin()}>
        <canvas ref={canvas} className="bricks__canvas" aria-label="Brick Breaker" />
        {phase === "ready" && (
          <Overlay title="Brick Breaker" note="Eight rows of bricks. Yellow 1, green 3, orange 5, red 7. Reach the top wall and your paddle shrinks.">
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
              { label: "Walls", value: final.wall },
              { label: "Best", value: myBest("bricks", "score") ?? final.score },
            ]}
          >
            <button type="button" className="gbtn gbtn--primary" onClick={begin}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </div>
      <p className="bricks__hint">Move with the mouse or ← →. Space pauses.</p>
    </div>
  );
}
