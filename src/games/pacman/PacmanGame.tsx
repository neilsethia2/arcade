import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound, startLoop, type LoopingSound } from "../../services/sound";
import { drawText } from "../pixel/font";
import { PixelScreen, useFixedSteps, type PixelScreenHandle } from "../pixel/PixelScreen";
import { drawSprite, sprite, type Palette } from "../pixel/sprite";
import { useEscape, useKeys, useLookAway, useSkin } from "../shared";
import {
  dyingProgress,
  flashing,
  fruitFor,
  newGame,
  step,
  type Chaser,
  type Dir,
  type PacState,
} from "./engine";
import { FRUIT_TILE } from "./maze";
import { MAZE_HEIGHT, MAZE_WIDTH, paintMaze } from "./mazeArt";
import {
  BEETLE_EYES,
  BEETLE_FRAMES,
  EYES_ONLY_PALETTE,
  FLASHING_PALETTE,
  FRIGHTENED_FACE,
  FRIGHTENED_PALETTE,
  HERO_CAUGHT,
  HERO_EYES,
  HERO_FRAMES,
  HERO_PALETTE,
  PUPIL_COLOR,
  beetlePalette,
} from "./sprites";
import "./pacman.css";

/**
 * The Pac-Man screen: the 224 by 288 arcade picture, with the score along
 * the top, the maze in the middle and lives and fruit along the bottom.
 * The rules live in engine.ts.
 */

const SCREEN_WIDTH = 224;
const SCREEN_HEIGHT = 288;
/** The maze starts three rows down, below the scores. */
const MAZE_TOP = 24;

interface Look {
  background: string;
  walls: string;
  door: string;
  dots: string;
  glow: boolean;
}

const LOOKS: Record<string, Look> = {
  arcade: { background: "#000000", walls: "#2121ff", door: "#ffb8de", dots: "#ffb8ae", glow: false },
  neon: { background: "#07031a", walls: "#ff4fd8", door: "#8af3ff", dots: "#ffe1f5", glow: true },
};

const PELLET = sprite([
  "..####..",
  ".######.",
  "########",
  "########",
  "########",
  "########",
  ".######.",
  "..####..",
]);

const KEY_DIRS: Record<string, Dir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  W: "up",
  s: "down",
  S: "down",
  a: "left",
  A: "left",
  d: "right",
  D: "right",
};

/** Pupil offsets inside an eye for each direction. */
const PUPIL_SHIFT: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

type Screen = "idle" | "playing" | "over";

export function PacmanGame() {
  const skin = useSkin("pacman");
  const look = LOOKS[skin] ?? LOOKS.arcade;
  const screen = useRef<PixelScreenHandle | null>(null);
  const game = useRef<PacState>(newGame());
  const pressed = useRef<Dir | null>(null);
  const [mode, setMode] = useState<Screen>("idle");
  const [paused, setPaused] = useState(false);
  const best = useRef(myBest("pacman", "score") ?? 0);
  const chompToggle = useRef(false);
  const loop = useRef<{ sound: LoopingSound; kind: string } | null>(null);
  const [newBest, setNewBest] = useState(false);

  // The maze walls are drawn once per look into a small picture.
  const mazeImages = useRef<Record<string, HTMLCanvasElement[]>>({});
  const mazeFor = (flashWhite: boolean): HTMLCanvasElement => {
    const key = skin;
    if (!mazeImages.current[key]) {
      const normal = document.createElement("canvas");
      paintMaze(normal, look.walls, look.door);
      const white = document.createElement("canvas");
      paintMaze(white, "#ffffff", look.background);
      mazeImages.current[key] = [normal, white];
    }
    return mazeImages.current[key][flashWhite ? 1 : 0];
  };

  const stopLoop = () => {
    loop.current?.sound.stop();
    loop.current = null;
  };

  /** Keeps the right background sound going: the siren, the fright warble, or nothing. */
  const updateLoop = (state: PacState, active: boolean) => {
    let kind = "none";
    if (active && state.phase === "playing") {
      if (state.chasers.some((chaser) => chaser.state === "eyes")) kind = "eyes";
      else if (state.frightSteps > 0) kind = "fright";
      else kind = "siren";
    }
    if (loop.current?.kind === kind) {
      if (kind === "siren") {
        // The siren climbs as the maze empties.
        const eaten = state.dotsEaten / Math.max(1, state.dotsEaten + state.dots.size);
        loop.current.sound.setPitch(1 + eaten * 0.45);
        loop.current.sound.setWobble(0.42 - eaten * 0.18);
      }
      return;
    }
    stopLoop();
    if (kind === "siren") loop.current = { kind, sound: startLoop(420, 760, 0.42, 0.028) };
    else if (kind === "fright") loop.current = { kind, sound: startLoop(180, 260, 0.14, 0.03, "square") };
    else if (kind === "eyes") loop.current = { kind, sound: startLoop(900, 1500, 0.09, 0.02, "square") };
  };

  useEffect(() => () => stopLoop(), []);

  const begin = useCallback(() => {
    game.current = newGame();
    pressed.current = null;
    countPlay("pacman");
    playSound("arcadeStart");
    setNewBest(false);
    setPaused(false);
    setMode("playing");
  }, []);

  const tick = () => {
    const before = game.current;
    const next = step(before, { dir: pressed.current });
    game.current = next;
    for (const event of next.events) {
      if (event === "dot") {
        chompToggle.current = !chompToggle.current;
        playSound(chompToggle.current ? "chompA" : "chompB");
      } else if (event === "power") playSound("power");
      else if (event === "eatChaser") playSound("eatChaser");
      else if (event === "fruit") playSound("fruit");
      else if (event === "extraLife") playSound("extraLife");
      else if (event === "caught") playSound("caught");
      else if (event === "cleared") playSound("levelUp");
    }
    if (next.phase === "over" && before.phase !== "over") {
      if (next.score > best.current) {
        best.current = next.score;
        setNewBest(true);
      }
      submitScore("pacman", "score", next.score);
      setMode("over");
    }
    updateLoop(next, true);
  };

  const drawChaser = (ctx: CanvasRenderingContext2D, chaser: Chaser, state: PacState, clock: number) => {
    const x = Math.round(chaser.x - 7);
    const y = Math.round(chaser.y - 7) + MAZE_TOP;
    const frame = BEETLE_FRAMES[Math.floor(clock / 130) % 2];
    let palette: Palette;
    let face = false;
    let pupils = true;
    if (chaser.state === "eyes" || chaser.state === "entering") {
      palette = EYES_ONLY_PALETTE;
    } else if (chaser.state === "frightened") {
      palette = flashing(state) ? FLASHING_PALETTE : FRIGHTENED_PALETTE;
      face = true;
      pupils = false;
    } else {
      palette = beetlePalette(chaser.id);
    }
    drawSprite(ctx, frame, palette, x, y);
    if (face) drawSprite(ctx, FRIGHTENED_FACE, { F: flashing(state) ? "#ff2a2a" : "#ffd0b8" }, x, y);
    if (pupils) {
      const [dx, dy] = PUPIL_SHIFT[chaser.dir];
      ctx.fillStyle = PUPIL_COLOR;
      for (const eye of BEETLE_EYES) ctx.fillRect(x + eye.x + dx, y + eye.y + dy, 2, 2);
    }
  };

  const draw = (clock: number) => {
    const ctx = screen.current?.context();
    if (!ctx) return;
    const state = game.current;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = look.background;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

    // ---- Maze ----
    const clearing = state.phase === "cleared" && state.phaseSteps > 40;
    const maze = mazeFor(clearing && Math.floor(state.phaseSteps / 12) % 2 === 0);
    if (look.glow) {
      ctx.save();
      ctx.filter = "blur(1.5px)";
      ctx.globalAlpha = 0.9;
      ctx.drawImage(maze, 0, MAZE_TOP);
      ctx.restore();
    }
    ctx.drawImage(maze, 0, MAZE_TOP, MAZE_WIDTH, MAZE_HEIGHT);

    // ---- Dots ----
    const pelletOn = state.phase !== "playing" || Math.floor(clock / 170) % 2 === 0;
    ctx.fillStyle = look.dots;
    for (const [key, kind] of state.dots) {
      const comma = key.indexOf(",");
      const tx = Number(key.slice(0, comma));
      const ty = Number(key.slice(comma + 1));
      if (kind === "dot") ctx.fillRect(tx * 8 + 3, MAZE_TOP + ty * 8 + 3, 2, 2);
      else if (pelletOn) drawSprite(ctx, PELLET, { "#": look.dots }, tx * 8, MAZE_TOP + ty * 8);
    }

    // ---- Fruit ----
    if (state.fruitSteps > 0) {
      const fruit = fruitFor(state.level);
      drawSprite(ctx, fruit.sprite, fruit.palette, Math.round(FRUIT_TILE.x * 8 + 4 - 6), MAZE_TOP + FRUIT_TILE.y * 8 + 4 - 6);
    }

    // ---- Chasers ----
    const showChasers = mode !== "idle" && state.phase !== "cleared" && !(state.phase === "dying" && dyingProgress(state) !== null);
    if (showChasers || mode === "idle") {
      for (const chaser of state.chasers) {
        if (state.phase === "caught" && chaser.id === state.justEaten) continue;
        drawChaser(ctx, chaser, state, clock);
      }
    }

    // ---- Hero ----
    const hx = Math.round(state.hero.x - 7);
    const hy = Math.round(state.hero.y - 7) + MAZE_TOP;
    const progress = dyingProgress(state);
    if (progress !== null) {
      if (progress < 0.95) drawSprite(ctx, HERO_CAUGHT[Math.min(2, Math.floor(progress * 3))], HERO_PALETTE, hx, hy);
    } else if (!(state.phase === "caught")) {
      const cycle = [0, 1, 2, 1];
      const frame = state.hero.moving && state.phase === "playing" ? cycle[Math.floor(state.hero.chew / 3) % 4] : 1;
      drawSprite(ctx, HERO_FRAMES[frame], HERO_PALETTE, hx, hy);
      const [dx, dy] = PUPIL_SHIFT[state.hero.dir];
      ctx.fillStyle = PUPIL_COLOR;
      for (const eye of HERO_EYES) ctx.fillRect(hx + eye.x + 1 + dx, hy + eye.y + 1 + dy, 2, 2);
    }

    // ---- Points popups ----
    if (state.popup) {
      drawText(ctx, String(state.popup.points), Math.round(state.popup.x), MAZE_TOP + Math.round(state.popup.y) - 3, "#7fe8ff", 1, "center");
    }

    // ---- Scores along the top ----
    const blinkOn = Math.floor(clock / 270) % 2 === 0;
    if (mode !== "playing" || blinkOn || state.phase !== "playing") drawText(ctx, "1UP", 24, 1, "#ffffff");
    drawText(ctx, "HIGH SCORE", 112, 1, "#ffffff", 1, "center");
    drawText(ctx, state.score > 0 ? String(state.score).padStart(2, "0") : "00", 54, 10, "#ffffff", 1, "right");
    const high = Math.max(best.current, state.score);
    if (high > 0) drawText(ctx, String(high), 136, 10, "#ffffff", 1, "right");

    // ---- Messages in the middle ----
    const messageY = MAZE_TOP + FRUIT_TILE.y * 8 + 1;
    if (mode === "idle") {
      if (blinkOn) drawText(ctx, "PRESS SPACE", 112, messageY, "#ffe600", 1, "center");
    } else if (state.phase === "ready") {
      drawText(ctx, "READY!", 112, messageY, "#ffe600", 1, "center");
    } else if (state.phase === "over") {
      drawText(ctx, "GAME  OVER", 112, messageY, "#ff2a2a", 1, "center");
    } else if (paused && blinkOn) {
      drawText(ctx, "PAUSED", 112, messageY, "#ffe600", 1, "center");
    }

    // ---- Lives and fruit along the bottom ----
    const spare = mode === "idle" ? 2 : Math.max(0, state.lives - 1);
    for (let i = 0; i < Math.min(spare, 5); i += 1) drawSprite(ctx, HERO_FRAMES[1], HERO_PALETTE, 16 + i * 16, 273);
    const levels = Math.min(state.level, 7);
    for (let i = 0; i < levels; i += 1) {
      const fruit = fruitFor(state.level - i);
      drawSprite(ctx, fruit.sprite, fruit.palette, 196 - i * 16, 274);
    }
  };

  useFixedSteps(mode === "playing" && !paused, tick, draw);

  // Silence the background sound when paused or finished.
  useEffect(() => {
    if (paused || mode !== "playing") stopLoop();
  }, [paused, mode]);

  const pause = useCallback(() => {
    if (mode === "playing" && game.current.phase !== "over") setPaused(true);
  }, [mode]);
  useLookAway(pause);
  useEscape(
    useCallback(() => {
      if (mode === "playing" && !paused) {
        setPaused(true);
        return true;
      }
      return false;
    }, [mode, paused]),
  );

  useKeys((event) => {
    const dir = KEY_DIRS[event.key];
    if (dir) {
      pressed.current = dir;
      if (mode === "idle") begin();
      else if (paused) setPaused(false);
      return;
    }
    if (event.repeat) return;
    if (event.key === " " || event.key === "Enter") {
      if (mode !== "playing") begin();
      else if (paused) setPaused(false);
    } else if (event.key === "p" || event.key === "P") {
      if (mode === "playing") setPaused((value) => !value);
    } else if (event.key === "r" || event.key === "R") {
      begin();
    }
  });

  return (
    <div className="pacman" data-mode={mode}>
      <PixelScreen ref={screen} width={SCREEN_WIDTH} height={SCREEN_HEIGHT} reserveHeight={34} className="pacman__screen" />
      <p className="pacman__hint" role="status">
        {mode === "idle" && "Press Space or an arrow key to start."}
        {mode === "playing" && (paused ? "Paused. Press P or an arrow key to carry on." : "Arrow keys to steer. P to pause.")}
        {mode === "over" && (newBest ? "New high score! Press Space to play again." : "Press Space to play again.")}
      </p>
    </div>
  );
}

