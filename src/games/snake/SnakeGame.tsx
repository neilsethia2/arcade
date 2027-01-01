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

    // The resting dots of the screen: every square faintly visible.
    context.fillStyle = neon ? "rgba(57, 255, 136, 0.045)" : "rgba(31, 42, 28, 0.06)";
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        context.beginPath();
        context.roundRect(...square(x, y), cell * 0.12);
        context.fill();
      }
    }

    const dead = engine.status === "over";
    // When the snake has just died it blinks a few times.
    const hidden = dead && Math.floor(clock.current / 140) % 2 === 1 && clock.current < 1100;

    if (!hidden) {
      const length = engine.snake.length;
      engine.snake.forEach((part, index) => {
        if (neon) {
          const fade = 1 - (index / length) * 0.55;
          context.shadowColor = "#39ff88";
          context.shadowBlur = index === 0 ? cell * 0.9 : cell * 0.45;
          context.fillStyle = `rgba(57, 255, 136, ${fade})`;
        } else {
          context.fillStyle = "#1f2a1c";
          context.globalAlpha = index === 0 ? 1 : 0.88;
        }
        context.beginPath();
        context.roundRect(...square(part.x, part.y, index === 0 ? Math.max(1, gap - 1) : gap), cell * (neon ? 0.3 : 0.14));
        context.fill();
      });
      context.shadowBlur = 0;
      context.globalAlpha = 1;
    }

    // Food. On the LCD it is a small plus; in neon it is a glowing dot that pulses.
    const { x: foodX, y: foodY } = engine.food;
    if (neon) {
      const pulse = 0.82 + Math.sin(clock.current / 180) * 0.12;
      context.shadowColor = "#ff4f9a";
      context.shadowBlur = cell * 0.9;
      context.fillStyle = "#ff4f9a";
      context.beginPath();
      context.arc(left + (foodX + 0.5) * cell, top + (foodY + 0.5) * cell, cell * 0.3 * pulse, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
    } else {
      const third = cell / 3;
      const originX = left + foodX * cell;
      const originY = top + foodY * cell;
      context.fillStyle = "#1f2a1c";
      context.fillRect(originX + third, originY + gap, third, cell - gap * 2);
      context.fillRect(originX + gap, originY + third, cell - gap * 2, third);
    }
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
            <Overlay title="Snake" note="Press an arrow key to set off.">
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
