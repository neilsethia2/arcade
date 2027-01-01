import { useCallback, useRef, useState } from "react";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { drawText, textWidth } from "../pixel/font";
import { PixelScreen, useFixedSteps, type PixelScreenHandle } from "../pixel/PixelScreen";
import { drawSprite, type Palette } from "../pixel/sprite";
import { useEscape, useKeys, useLookAway, useSkin } from "../shared";
import {
  GROUND_Y,
  RUNNER_GROUND_Y,
  RUNNER_X,
  SPRITE_SCALE,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  newRun,
  nightAmount,
  score,
  start,
  step,
  type DinoState,
} from "./engine";
import { BIRD, CACTUS_LARGE, CACTUS_SMALL, CLOUD, DINO_CRASH, DINO_DUCK, DINO_RUN, DINO_STAND, MOON, STAR } from "./sprites";
import "./dino.css";

/**
 * The Dino screen: one grey on white, a runner, cacti and birds. The rules
 * live in engine.ts; this file draws them and listens to the keyboard.
 */

interface Colours {
  ink: string;
  ground: string;
  background: string;
  cloud: string;
}

const LOOKS: Record<string, { day: Colours; night: Colours }> = {
  classic: {
    day: { ink: "#535353", ground: "#535353", background: "#ffffff", cloud: "#dadada" },
    night: { ink: "#d6d6d6", ground: "#d6d6d6", background: "#1a1a1a", cloud: "#4a4a4a" },
  },
  dusk: {
    day: { ink: "#7a3b1c", ground: "#8d4a24", background: "#f8d9a8", cloud: "#f2b988" },
    night: { ink: "#f4c98f", ground: "#f4c98f", background: "#2b1a3a", cloud: "#5a3a62" },
  },
};

function mix(a: string, b: string, amount: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const out = pa.map((value, i) => Math.round(value + (pb[i] - value) * amount));
  return `rgb(${out[0]},${out[1]},${out[2]})`;
}

/** Little bumps and pebbles along the ground, repeating every 1200 pixels. */
const GROUND_BITS: Array<[number, number, number]> = (() => {
  const bits: Array<[number, number, number]> = [];
  let seed = 7;
  const next = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let x = 0; x < 1200; x += 6 + Math.floor(next() * 30)) {
    const kind = next();
    bits.push([x, kind < 0.2 ? -1 : 2 + Math.floor(next() * 6), kind < 0.2 ? 4 + Math.floor(next() * 6) : 1 + Math.floor(next() * 3)]);
  }
  return bits;
})();

interface Cloud {
  x: number;
  y: number;
}

interface Star {
  x: number;
  y: number;
}

export function DinoGame() {
  const skin = useSkin("dino");
  const screen = useRef<PixelScreenHandle | null>(null);
  const game = useRef<DinoState>(newRun());
  const keys = useRef({ jump: false, duck: false });
  const clouds = useRef<Cloud[]>([
    { x: 160, y: 30 },
    { x: 420, y: 55 },
  ]);
  const stars = useRef<Star[]>([
    { x: 120, y: 30 },
    { x: 330, y: 18 },
    { x: 510, y: 46 },
  ]);
  const [phase, setPhase] = useState(game.current.phase);
  const [paused, setPaused] = useState(false);
  const best = useRef(myBest("dino", "score") ?? 0);
  const newBest = useRef(false);

  const begin = useCallback(() => {
    const before = game.current.phase;
    game.current = start(game.current);
    if (before !== "running") {
      if (before === "over") {
        clouds.current = [
          { x: 160, y: 30 },
          { x: 420, y: 55 },
        ];
      }
      countPlay("dino");
      newBest.current = false;
      playSound("jump");
      setPhase("running");
      setPaused(false);
    }
  }, []);

  const finish = useCallback(() => {
    const points = score(game.current);
    playSound("crash");
    if (points > best.current) {
      best.current = points;
      newBest.current = true;
    }
    submitScore("dino", "score", points);
    setPhase("over");
  }, []);

  const tick = () => {
    const before = game.current;
    if (before.phase !== "running") return;
    const input = keys.current;
    const next = step(before, input);
    if (next.jumping && !before.jumping) playSound("jump");
    if (next.flashSteps > 0 && before.flashSteps === 0) playSound("milestone");
    game.current = next;

    // Clouds drift slowly; new ones appear off the right edge now and then.
    clouds.current = clouds.current.map((cloud) => ({ ...cloud, x: cloud.x - next.speed * 0.2 })).filter((cloud) => cloud.x > -60);
    const lastCloud = clouds.current.at(-1);
    if (!lastCloud || (lastCloud.x < STAGE_WIDTH - 140 && Math.random() < 0.01)) {
      clouds.current.push({ x: STAGE_WIDTH + 10, y: 20 + Math.random() * 50 });
    }
    if (next.phase === "over") finish();
  };

  const draw = (clock: number) => {
    const ctx = screen.current?.context();
    if (!ctx) return;
    const state = game.current;
    const look = LOOKS[skin] ?? LOOKS.classic;
    const night = nightAmount(state);
    const colours: Colours = {
      ink: mix(look.day.ink, look.night.ink, night),
      ground: mix(look.day.ground, look.night.ground, night),
      background: mix(look.day.background, look.night.background, night),
      cloud: mix(look.day.cloud, look.night.cloud, night),
    };
    const palette: Palette = { G: colours.ink, W: colours.background };

    ctx.fillStyle = colours.background;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    if (night > 0) {
      ctx.globalAlpha = night;
      drawSprite(ctx, MOON, { M: look.night.ink }, 470, 18, 2);
      for (const star of stars.current) drawSprite(ctx, STAR, { S: look.night.ink }, star.x, star.y);
      ctx.globalAlpha = 1;
    }
    for (const cloud of clouds.current) drawSprite(ctx, CLOUD, { C: colours.cloud }, Math.round(cloud.x), Math.round(cloud.y), 2);

    // Ground line with bumps, scrolling.
    ctx.fillStyle = colours.ground;
    ctx.fillRect(0, GROUND_Y, STAGE_WIDTH, 1);
    const offset = state.groundOffset;
    for (const [bx, dy, length] of GROUND_BITS) {
      let x = bx - offset;
      if (x < -20) x += 1200;
      if (x > STAGE_WIDTH) continue;
      if (dy < 0) ctx.fillRect(Math.round(x), GROUND_Y - 1, length, 1);
      else ctx.fillRect(Math.round(x), GROUND_Y + dy, length, 1);
    }

    // Obstacles.
    for (const obstacle of state.obstacles) {
      if (obstacle.kind === "bird") {
        const frame = BIRD[Math.floor(state.steps / 10) % 2];
        drawSprite(ctx, frame, palette, Math.round(obstacle.x), Math.round(obstacle.y), SPRITE_SCALE);
      } else {
        const drawing = obstacle.kind === "small" ? CACTUS_SMALL : CACTUS_LARGE;
        for (let i = 0; i < obstacle.count; i += 1) {
          drawSprite(ctx, drawing, palette, Math.round(obstacle.x + i * drawing.width * SPRITE_SCALE), Math.round(obstacle.y), SPRITE_SCALE);
        }
      }
    }

    // The runner.
    if (state.phase === "over") {
      drawSprite(ctx, DINO_CRASH, palette, RUNNER_X, Math.round(state.runnerY), SPRITE_SCALE);
    } else if (state.phase === "ready" || state.jumping) {
      drawSprite(ctx, DINO_STAND, palette, RUNNER_X, Math.round(state.runnerY), SPRITE_SCALE);
    } else if (state.ducking) {
      const frame = DINO_DUCK[Math.floor(state.steps / 6) % 2];
      drawSprite(ctx, frame, palette, RUNNER_X, GROUND_Y - frame.height * SPRITE_SCALE + 2, SPRITE_SCALE);
    } else {
      const frame = DINO_RUN[Math.floor(state.steps / 6) % 2];
      drawSprite(ctx, frame, palette, RUNNER_X, RUNNER_GROUND_Y, SPRITE_SCALE);
    }

    // Score: HI and the current score, five digits each. It blinks for a moment at each hundred.
    const points = score(state);
    const shown = state.flashSteps > 0 ? Math.floor(points / 100) * 100 : points;
    const hidden = state.flashSteps > 0 && Math.floor(state.flashSteps / 15) % 2 === 0;
    const scoreText = String(shown).padStart(5, "0");
    const right = STAGE_WIDTH - 10;
    if (!hidden) drawText(ctx, scoreText, right, 8, colours.ink, 1, "right");
    if (best.current > 0 || state.phase !== "ready") {
      const hi = `HI ${String(Math.max(best.current, state.phase === "over" ? points : 0)).padStart(5, "0")}`;
      ctx.globalAlpha = 0.7;
      drawText(ctx, hi, right - textWidth(scoreText) - 14, 8, colours.ink, 1, "right");
      ctx.globalAlpha = 1;
    }

    if (state.phase === "over") {
      drawText(ctx, "G A M E   O V E R", STAGE_WIDTH / 2, 44, colours.ink, 1, "center");
      drawRestart(ctx, STAGE_WIDTH / 2 - 18, 62, colours.ink);
    }
    if (paused && state.phase === "running" && Math.floor(clock / 500) % 2 === 0) {
      drawText(ctx, "P A U S E D", STAGE_WIDTH / 2, 50, colours.ink, 1, "center");
    }
  };

  useFixedSteps(phase === "running" && !paused, tick, draw);

  const pause = useCallback(() => {
    if (game.current.phase === "running") setPaused(true);
  }, []);
  useLookAway(pause);
  useEscape(
    useCallback(() => {
      if (game.current.phase === "running" && !paused) {
        setPaused(true);
        return true;
      }
      return false;
    }, [paused]),
  );

  const isJump = (key: string) => key === " " || key === "ArrowUp" || key === "w" || key === "W";
  const isDuck = (key: string) => key === "ArrowDown" || key === "s" || key === "S";

  useKeys(
    (event) => {
      if (isJump(event.key)) {
        keys.current.jump = true;
        if (event.repeat) return;
        if (game.current.phase !== "running") {
          begin();
        } else if (paused) {
          setPaused(false);
        }
      } else if (isDuck(event.key)) {
        keys.current.duck = true;
      } else if (event.key === "p" || event.key === "P") {
        if (game.current.phase === "running") setPaused((value) => !value);
      }
    },
    (event) => {
      if (isJump(event.key)) keys.current.jump = false;
      if (isDuck(event.key)) keys.current.duck = false;
    },
  );

  return (
    <div className="dino" data-phase={phase}>
      <PixelScreen
        ref={screen}
        width={STAGE_WIDTH}
        height={STAGE_HEIGHT}
        step={0.5}
        reserveHeight={70}
        className="dino__screen"
      >
        <button
          type="button"
          className="dino__tap"
          aria-label={phase === "running" ? "Jump" : "Start"}
          onPointerDown={(event) => {
            event.preventDefault();
            keys.current.jump = true;
            if (game.current.phase !== "running") begin();
            else if (paused) setPaused(false);
          }}
          onPointerUp={() => {
            keys.current.jump = false;
          }}
          onPointerLeave={() => {
            keys.current.jump = false;
          }}
        />
      </PixelScreen>
      <p className="dino__hint" role="status">
        {phase === "ready" && "Press Space to start. Space or ↑ to jump, ↓ to duck."}
        {phase === "running" && (paused ? "Paused. Press Space or P to carry on." : "Hold Space for a higher jump.")}
        {phase === "over" && (newBest.current ? "New best! Press Space to run again." : "Press Space to run again.")}
      </p>
    </div>
  );
}

/** The round "try again" arrow under GAME OVER, drawn in pixels. */
function drawRestart(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  const rows = [
    "......######......",
    "....##......##.#..",
    "...#..........###.",
    "..#..........####.",
    ".#................",
    ".#................",
    "#.................",
    "#.................",
    "#................#",
    "#................#",
    ".#..............#.",
    ".#..............#.",
    "..#............#..",
    "...#..........#...",
    "....##......##....",
    "......######......",
  ];
  ctx.fillStyle = color;
  rows.forEach((row, r) => {
    [...row].forEach((pixel, c) => {
      if (pixel === "#") ctx.fillRect(x + c * 2, y + r * 2, 2, 2);
    });
  });
}
