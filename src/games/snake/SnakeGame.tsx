import { useCallback, useRef, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { Overlay, useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { COLS, ROWS, SnakeEngine, type Direction, type Mode } from "./engine";
import "./snake.css";

/**
 * The Snake screen: draws the field, reads the keyboard and shows the
 * score. All the rules live in engine.ts.
 */

type Phase = "ready" | "playing" | "paused" | "over";

const MODE_OPTIONS: Array<{ value: Mode; label: string }> = [
  { value: "classic", label: "Classic" },
  { value: "fast", label: "Fast" },
];

const KEY_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};

/** The apple, drawn on a 16 by 16 grid and scaled to fit one square. */
const APPLE_BODY = new Path2D(
  "M8 4.500c-1.400-1.200-5.500-1.300-5.900 3-.300 3.300 2 6.700 3.600 6.800 1 .100 1.500-.500 2.300-.500s1.300.600 2.300.500c1.600-.100 3.900-3.500 3.600-6.800-.400-4.300-4.500-4.200-5.900-3z",
);
const APPLE_STEM = new Path2D("M7.600 4.300c.100-1.300.500-2.300 1.300-3");
const APPLE_LEAF = new Path2D("M9 2.300c1.300-1 2.800-1 3.600-.500-.700 1.100-2.200 1.500-3.600.500z");

/** Score as four digits with leading zeros, like a small LCD counter. */
const digits = (value: number) => String(value).padStart(4, "0");

export function SnakeGame() {
  const skin = useSkin("snake");
  const [mode, setMode] = useState<Mode>("classic");

  const engineRef = useRef<SnakeEngine | null>(null);
  if (engineRef.current === null) engineRef.current = new SnakeEngine(mode);

  const [phase, setPhase] = useState<Phase>("ready");
  const phaseRef = useRef<Phase>("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => myBest("snake", mode) ?? 0);
  const [newBest, setNewBest] = useState(false);
  const clock = useRef(0);

  const changePhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const engine = engineRef.current;
    if (!canvas || !context || !engine) return;

    // Fit the grid inside the canvas and centre it.
    const cell = Math.floor(Math.min(canvas.width / COLS, canvas.height / ROWS));
    const left = Math.floor((canvas.width - cell * COLS) / 2);
    const top = Math.floor((canvas.height - cell * ROWS) / 2);
    const neon = skin === "neon";

    context.fillStyle = neon ? "#05090b" : "#a9b89a";
    context.fillRect(0, 0, canvas.width, canvas.height);

    const gap = Math.max(1, Math.round(cell * 0.09));
    const square = (x: number, y: number, inset = gap) =>
      [left + x * cell + inset, top + y * cell + inset, cell - inset * 2, cell - inset * 2] as const;

    if (neon) {
      // The resting dots of the screen: every square faintly visible.
      context.fillStyle = "rgba(57, 255, 136, 0.045)";
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          context.beginPath();
          context.roundRect(...square(x, y), cell * 0.12);
          context.fill();
        }
      }
    } else {
      // A phone screen's fine lines, barely there.
      context.fillStyle = "rgba(31, 42, 28, 0.035)";
      const line = Math.max(1, Math.round(cell / 8));
      for (let y = top; y < top + cell * ROWS; y += line * 2) context.fillRect(left, y, cell * COLS, line);
    }

    const dead = engine.status === "over";
    // When the snake has just died it blinks a few times.
    const hidden = dead && Math.floor(clock.current / 140) % 2 === 1 && clock.current < 1100;

    if (!hidden) {
      const length = engine.snake.length;
      if (!neon) {
        // The phone look: square blocks joined into one body, each with two light pixels, and an eye on the head.
        const unit = cell / 8;
        const ink = "#1f2a1c";
        engine.snake.forEach((part, index) => {
          const x = left + part.x * cell;
          const y = top + part.y * cell;
          context.fillStyle = ink;
          context.fillRect(x + unit, y + unit, cell - unit * 2, cell - unit * 2);
          const next = engine.snake[index + 1];
          if (next && Math.abs(next.x - part.x) + Math.abs(next.y - part.y) === 1) {
            // Fill the gap towards the next block so the body reads as one line.
            const bx = Math.min(part.x, next.x);
            const by = Math.min(part.y, next.y);
            if (next.x !== part.x) context.fillRect(left + bx * cell + cell - unit, y + unit * 2, unit * 2, cell - unit * 4);
            else context.fillRect(x + unit * 2, top + by * cell + cell - unit, cell - unit * 4, unit * 2);
          }
          context.fillStyle = "#a9b89a";
          if (index === 0) {
            const dir = engine.direction;
            const ex = dir === "left" ? 2 : dir === "right" ? 5 : 3;
            const ey = dir === "up" ? 2 : dir === "down" ? 5 : 3;
            context.fillRect(x + ex * unit, y + ey * unit, unit, unit);
          } else {
            context.fillRect(x + unit * 3, y + unit * 3, unit, unit);
            context.fillRect(x + unit * 5, y + unit * 5, unit, unit);
          }
        });
      }
      if (neon) {
        engine.snake.forEach((part, index) => {
          const fade = 1 - (index / length) * 0.55;
          context.shadowColor = "#39ff88";
          context.shadowBlur = index === 0 ? cell * 0.9 : cell * 0.45;
          context.fillStyle = `rgba(57, 255, 136, ${fade})`;
          context.beginPath();
          context.roundRect(...square(part.x, part.y, index === 0 ? Math.max(1, gap - 1) : gap), cell * 0.3);
          context.fill();
        });
      }
      context.shadowBlur = 0;
      context.globalAlpha = 1;
    }

    // Food: an apple. On the phone screen it is a little pixel apple; in
    // neon it is red with a green leaf, glowing and gently pulsing.
    const { x: foodX, y: foodY } = engine.food;
    if (!neon) {
      const unit = cell / 8;
      const apple = ["....#...", "...#....", ".##.##..", "#######.", "#######.", "#######.", ".#####..", "..#.#..."];
      context.fillStyle = "#1f2a1c";
      apple.forEach((row, r) =>
        [...row].forEach((pixel, c) => {
          if (pixel === "#") context.fillRect(left + foodX * cell + (c + 0.5) * unit, top + foodY * cell + (r + 0.5) * unit, unit, unit);
        }),
      );
      return;
    }
    const pulse = neon ? 1 + Math.sin(clock.current / 180) * 0.06 : 1;
    context.save();
    context.translate(left + (foodX + 0.5) * cell, top + (foodY + 0.5) * cell);
    context.scale((cell / 16) * pulse, (cell / 16) * pulse);
    context.translate(-8, -8);
    if (neon) {
      context.shadowColor = "#ff4d5e";
      context.shadowBlur = cell * 0.8;
    }
    context.fillStyle = neon ? "#ff4d5e" : "#1f2a1c";
    context.fill(APPLE_BODY);
    context.shadowBlur = 0;
    context.strokeStyle = neon ? "#c9a27a" : "#1f2a1c";
    context.lineWidth = 1.2;
    context.lineCap = "round";
    context.stroke(APPLE_STEM);
    context.fillStyle = neon ? "#39ff88" : "#1f2a1c";
    context.fill(APPLE_LEAF);
    context.restore();
  }, [skin]);

  const canvasRef = useSharpCanvas(draw);

  const reset = useCallback(
    (nextMode: Mode) => {
      engineRef.current = new SnakeEngine(nextMode);
      clock.current = 0;
      setScore(0);
      setNewBest(false);
      setBest(myBest("snake", nextMode) ?? 0);
      changePhase("ready");
    },
    [changePhase],
  );

  const begin = useCallback(() => {
    countPlay("snake");
    changePhase("playing");
  }, [changePhase]);

  const togglePause = useCallback(() => {
    if (phaseRef.current === "playing") changePhase("paused");
    else if (phaseRef.current === "paused") changePhase("playing");
  }, [changePhase]);

  useAnimationLoop((elapsed) => {
    const engine = engineRef.current as SnakeEngine;
    clock.current += elapsed;

    if (phaseRef.current === "playing") {
      const before = engine.eaten;
      engine.tick(elapsed);
      if (engine.eaten !== before) {
        playSound("eat");
        setScore(engine.score);
      }
      if (engine.status === "over" || engine.status === "won") {
        const isBest = engine.score > 0 && submitScore("snake", engine.mode, engine.score);
        setNewBest(isBest);
        setBest(myBest("snake", engine.mode) ?? 0);
        clock.current = 0;
        changePhase("over");
        playSound(engine.status === "won" || isBest ? "win" : "lose");
      }
    }
    draw();
  });

  useKeys((event) => {
    const engine = engineRef.current as SnakeEngine;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const direction = KEY_DIRECTIONS[key];
    if (direction || key === " ") event.preventDefault();
    if (event.repeat) return;

    if (key === "r") {
      reset(engine.mode);
      return;
    }
    if (key === "p") {
      togglePause();
      return;
    }

    switch (phaseRef.current) {
      case "ready":
        if (direction) {
          engine.turn(direction);
          if (engine.status === "playing") begin();
        } else if (key === " " || key === "Enter") {
          engine.start();
          begin();
        }
        break;
      case "playing":
        if (direction) engine.turn(direction);
        break;
      case "paused":
        if (key === " " || key === "Enter") togglePause();
        break;
      case "over":
        if (key === " " || key === "Enter") reset(engine.mode);
        break;
    }
  });

  useLookAway(() => {
    if (phaseRef.current === "playing") togglePause();
  });

  useEscape(
    useCallback(() => {
      if (phaseRef.current === "playing") {
        togglePause();
        return true;
      }
      return false;
    }, [togglePause]),
  );

  const engine = engineRef.current;

  return (
    <div className="snake" data-phase={phase}>
      <div className="snake__device">
        <div className="snake__readout">
          <span data-stat="score">
            <small>Score</small> {digits(score)}
          </span>
          <Segmented
            label="Speed"
            value={mode}
            options={MODE_OPTIONS}
            onChange={(value) => {
              setMode(value);
              reset(value);
            }}
          />
          <span>
            <small>Best</small> {digits(Math.max(best, score))}
          </span>
        </div>
        <div className="snake__screen">
          <canvas ref={canvasRef} className="snake__canvas" aria-label="Playing field" />
          {phase === "ready" && (
            <Overlay title="Snake" note="Press an arrow key to set off. Eat the apples to grow.">
              <button
                type="button"
                className="gbtn gbtn--primary"
                onClick={() => {
                  engine.start();
                  begin();
                }}
              >
                Start <kbd>Space</kbd>
              </button>
            </Overlay>
          )}
          {phase === "paused" && (
            <Overlay title="Paused">
              <button type="button" className="gbtn gbtn--primary" onClick={togglePause}>
                Resume <kbd>P</kbd>
              </button>
              <button type="button" className="gbtn" onClick={() => reset(engine.mode)}>
                Restart <kbd>R</kbd>
              </button>
            </Overlay>
          )}
          {phase === "over" && (
            <Overlay
              title={engine.status === "won" ? "You filled the screen!" : newBest ? "New best!" : "Game over"}
              note={
                engine.status === "won"
                  ? undefined
                  : engine.causeOfDeath === "self"
                    ? "You ran into yourself."
                    : "You hit the wall."
              }
              stats={[
                { label: "Score", value: score, highlight: newBest },
                { label: "Length", value: engine.snake.length },
              ]}
            >
              <button type="button" className="gbtn gbtn--primary" onClick={() => reset(engine.mode)}>
                Play again <kbd>Space</kbd>
              </button>
            </Overlay>
          )}
        </div>
      </div>
    </div>
  );
}
