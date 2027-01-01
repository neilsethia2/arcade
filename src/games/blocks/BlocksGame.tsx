import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { Overlay, useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { BlocksEngine, COLS, HIDDEN_ROWS, SHAPES, VISIBLE_ROWS, type ClearInfo, type PieceType } from "./engine";
import "./blocks.css";

/**
 * The Blockfall screen: draws the field, reads the keyboard and keeps
 * score on screen. All the rules live in engine.ts.
 */

type Phase = "ready" | "playing" | "paused" | "over";

interface Palette {
  well: string;
  grid: string;
  pieces: Record<PieceType, string>;
  shine: number;
  ghost: number;
  flash: string;
}

// The colours are this game's own. Each look has one set.
const PALETTES: Record<string, Palette> = {
  night: {
    well: "#0c1130",
    grid: "rgba(255, 255, 255, 0.05)",
    pieces: { I: "#ff6b5e", O: "#3dd6a3", T: "#ffb547", S: "#4cb8ff", Z: "#ff7ab8", J: "#b6e04c", L: "#5b7cff" },
    shine: 0.3,
    ghost: 0.5,
    flash: "#ffffff",
  },
  daylight: {
    well: "#ffffff",
    grid: "rgba(25, 35, 70, 0.07)",
    pieces: { I: "#f0563f", O: "#1fb287", T: "#f09a2a", S: "#2b93e0", Z: "#ec5796", J: "#86b62a", L: "#4863e6" },
    shine: 0.34,
    ghost: 0.6,
    flash: "#1b2444",
  },
};

/** How long a key must be held before it repeats, and how fast it then repeats. */
const REPEAT_DELAY_MS = 165;
const REPEAT_EVERY_MS = 38;
const SOFT_DROP_EVERY_MS = 36;
const FLASH_MS = 220;
const TOAST_MS = 1400;

interface Hud {
  score: number;
  lines: number;
  level: number;
  held: PieceType | null;
  canHold: boolean;
  preview: string;
}

function readHud(engine: BlocksEngine): Hud {
  return {
    score: engine.score,
    lines: engine.lines,
    level: engine.level,
    held: engine.held,
    canHold: engine.canHold,
    preview: engine.preview.join(""),
  };
}

function sameHud(a: Hud, b: Hud): boolean {
  return (
    a.score === b.score &&
    a.lines === b.lines &&
    a.level === b.level &&
    a.held === b.held &&
    a.canHold === b.canHold &&
    a.preview === b.preview
  );
}

/** The words shown for a moment after a good clear. */
function describeClear(clear: ClearInfo): string[] {
  const names = ["", "Single", "Double", "Triple", "Quad"];
  const lines: string[] = [];
  let main = clear.tSpin ? `T-spin ${clear.lines > 0 ? names[clear.lines].toLowerCase() : ""}`.trim() : names[clear.lines];
  if (clear.backToBack) main = `Back-to-back ${main.toLowerCase()}`;
  if (clear.lines >= 2 || clear.tSpin) lines.push(main);
  if (clear.combo >= 1) lines.push(`${clear.combo + 1} in a row`);
  if (lines.length > 0) lines.push(`+${clear.points.toLocaleString("en-US")}`);
  return lines;
}

export function BlocksGame() {
  const skin = useSkin("blocks");
  const palette = PALETTES[skin] ?? PALETTES.night;

  const engineRef = useRef<BlocksEngine | null>(null);
  if (engineRef.current === null) engineRef.current = new BlocksEngine();
  const engine = engineRef.current;

  const [phase, setPhase] = useState<Phase>("ready");
  const phaseRef = useRef<Phase>("ready");
  const [hud, setHud] = useState<Hud>(() => readHud(engine));
  const [toast, setToast] = useState<{ id: number; lines: string[] } | null>(null);
  const [result, setResult] = useState<{ newBest: boolean } | null>(null);
  const [best, setBest] = useState<number>(() => myBest("blocks", "score") ?? 0);

  // Things the animation loop needs between frames, kept outside React state
  // because they change far too often to redraw the page for.
  const input = useRef({ left: false, right: false, down: false, direction: 0 as -1 | 0 | 1, repeatIn: 0, softIn: 0 });
  const seen = useRef({ lockCount: 0, level: 1 });
  const flash = useRef<{ rows: number[]; left: number } | null>(null);
  const toastTimer = useRef(0);

  const changePhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const cell = canvas.width / COLS;

    context.fillStyle = palette.well;
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.strokeStyle = palette.grid;
    context.lineWidth = Math.max(1, cell * 0.035);
    context.beginPath();
    for (let col = 1; col < COLS; col++) {
      context.moveTo(col * cell, 0);
      context.lineTo(col * cell, canvas.height);
    }
    for (let row = 1; row < VISIBLE_ROWS; row++) {
      context.moveTo(0, row * cell);
      context.lineTo(canvas.width, row * cell);
    }
    context.stroke();

    const block = (col: number, row: number, color: string) => {
      if (row < 0) return;
      const inset = cell * 0.045;
      const x = col * cell + inset;
      const y = row * cell + inset;
      const size = cell - inset * 2;
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(x, y, size, size, cell * 0.2);
      context.fill();
      // A soft highlight across the top gives each block a little depth.
      context.fillStyle = `rgba(255, 255, 255, ${palette.shine})`;
      context.beginPath();
      context.roundRect(x + size * 0.14, y + size * 0.1, size * 0.72, size * 0.22, size * 0.11);
      context.fill();
    };

    engine.visibleBoard.forEach((line, row) =>
      line.forEach((type, col) => {
        if (type) block(col, row, palette.pieces[type]);
      }),
    );

    const active = engine.active;
    const ghost = engine.ghost;
    if (active && ghost && phaseRef.current !== "ready") {
      context.strokeStyle = palette.pieces[active.type];
      context.globalAlpha = palette.ghost;
      context.lineWidth = Math.max(1.5, cell * 0.07);
      for (const [x, y] of engine.cellsFor(ghost)) {
        const row = y - HIDDEN_ROWS;
        if (row < 0) continue;
        const inset = cell * 0.12;
        context.beginPath();
        context.roundRect(x * cell + inset, row * cell + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
        context.stroke();
      }
      context.globalAlpha = 1;
      for (const [x, y] of engine.cellsFor(active)) block(x, y - HIDDEN_ROWS, palette.pieces[active.type]);
    }

    // A quick flash where rows were just cleared.
    if (flash.current) {
      context.fillStyle = palette.flash;
      context.globalAlpha = 0.55 * (flash.current.left / FLASH_MS);
      for (const row of flash.current.rows) context.fillRect(0, row * cell, canvas.width, cell);
      context.globalAlpha = 1;
    }
  }, [engine, palette]);

  const canvasRef = useSharpCanvas(draw);

  const finish = useCallback(() => {
    const newBest = engine.score > 0 && submitScore("blocks", "score", engine.score);
    if (engine.lines > 0) submitScore("blocks", "lines", engine.lines);
    setBest(myBest("blocks", "score") ?? 0);
    setResult({ newBest });
    changePhase("over");
    playSound(newBest ? "win" : "lose");
  }, [changePhase, engine]);

  const start = useCallback(() => {
    if (phaseRef.current === "over" || phaseRef.current === "paused") engine.reset();
    input.current = { left: false, right: false, down: false, direction: 0, repeatIn: 0, softIn: 0 };
    seen.current = { lockCount: engine.lockCount, level: engine.level };
    flash.current = null;
    setToast(null);
    setResult(null);
    setHud(readHud(engine));
    countPlay("blocks");
    changePhase("playing");
    playSound("tap");
  }, [changePhase, engine]);

  const restart = useCallback(() => {
    engine.reset();
    phaseRef.current = "ready";
    start();
  }, [engine, start]);

  const togglePause = useCallback(() => {
    if (phaseRef.current === "playing") {
      input.current.left = input.current.right = input.current.down = false;
      input.current.direction = 0;
      changePhase("paused");
    } else if (phaseRef.current === "paused") {
      changePhase("playing");
    }
  }, [changePhase]);

  // After every piece: sounds, the flash and the pop-up words.
  const afterLock = useCallback(() => {
    const clear = engine.lastClear;
    if (clear && clear.lines > 0) {
      flash.current = { rows: clear.rows, left: FLASH_MS };
      playSound(clear.lines === 4 || clear.tSpin ? "bigClear" : "clear");
    }
    if (clear) {
      const words = describeClear(clear);
      if (words.length > 0) {
        setToast({ id: engine.lockCount, lines: words });
        window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(() => setToast(null), TOAST_MS);
      }
    }
    if (engine.level > seen.current.level) playSound("levelUp");
    seen.current = { lockCount: engine.lockCount, level: engine.level };
  }, [engine]);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useAnimationLoop((elapsed) => {
    if (phaseRef.current === "playing") {
      const keys = input.current;

      // Holding left or right: one step at once, a short wait, then a fast repeat.
      if (keys.direction !== 0) {
        keys.repeatIn -= elapsed;
        while (keys.repeatIn <= 0) {
          if (!engine.move(keys.direction)) {
            keys.repeatIn = 0;
            break;
          }
          keys.repeatIn += REPEAT_EVERY_MS;
        }
      }
      if (keys.down) {
        keys.softIn -= elapsed;
        while (keys.softIn <= 0) {
          engine.softDrop();
          keys.softIn += SOFT_DROP_EVERY_MS;
        }
      }

      engine.tick(elapsed);

      if (engine.lockCount !== seen.current.lockCount) afterLock();
      if (engine.status === "over") finish();

      const next = readHud(engine);
      setHud((current) => (sameHud(current, next) ? current : next));
    }

    if (flash.current) {
      flash.current.left -= elapsed;
      if (flash.current.left <= 0) flash.current = null;
    }
    draw();
  });

  useKeys(
    (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const current = phaseRef.current;

      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(key)) event.preventDefault();
      if (event.repeat) return;

      if (key === "r") {
        restart();
        return;
      }
      if (key === "p") {
        togglePause();
        return;
      }
      if (current !== "playing") {
        if (key === " " || key === "Enter") {
          if (current === "paused") togglePause();
          else start();
        }
        return;
      }

      const keys = input.current;
      switch (key) {
        case "ArrowLeft":
        case "ArrowRight": {
          const direction = key === "ArrowLeft" ? -1 : 1;
          if (direction === -1) keys.left = true;
          else keys.right = true;
          keys.direction = direction;
          keys.repeatIn = REPEAT_DELAY_MS;
          if (engine.move(direction)) playSound("move");
          break;
        }
        case "ArrowDown":
          keys.down = true;
          keys.softIn = 0;
          break;
        case "ArrowUp":
        case "x":
          if (engine.rotate(1)) playSound("rotate");
          break;
        case "z":
          if (engine.rotate(-1)) playSound("rotate");
          break;
        case " ":
          engine.hardDrop();
          playSound("drop");
          break;
        case "c":
        case "Shift":
          if (engine.hold()) playSound("hold");
          break;
      }
    },
    (event) => {
      const keys = input.current;
      if (event.key === "ArrowLeft") {
        keys.left = false;
        // If right is still held, carry on to the right.
        keys.direction = keys.right ? 1 : 0;
        keys.repeatIn = REPEAT_DELAY_MS;
      } else if (event.key === "ArrowRight") {
        keys.right = false;
        keys.direction = keys.left ? -1 : 0;
        keys.repeatIn = REPEAT_DELAY_MS;
      } else if (event.key === "ArrowDown") {
        keys.down = false;
      }
    },
  );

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

  const shownBest = Math.max(best, hud.score);

  return (
    <div className="blocks" data-phase={phase}>
      <aside className="blocks__side">
        <div className="blocks__box">
          <h2 className="blocks__label">Hold</h2>
          <div className={`blocks__slot${hud.canHold ? "" : " blocks__slot--used"}`}>
            {hud.held && <MiniPiece type={hud.held} color={palette.pieces[hud.held]} />}
          </div>
        </div>
        <dl className="blocks__stats">
          <div>
            <dt>Score</dt>
            <dd data-stat="score">{hud.score.toLocaleString("en-US")}</dd>
          </div>
          <div>
            <dt>Level</dt>
            <dd data-stat="level">{hud.level}</dd>
          </div>
          <div>
            <dt>Lines</dt>
            <dd data-stat="lines">{hud.lines}</dd>
          </div>
          <div>
            <dt>Best</dt>
            <dd>{shownBest.toLocaleString("en-US")}</dd>
          </div>
        </dl>
      </aside>

      <div className="blocks__well">
        <canvas ref={canvasRef} className="blocks__canvas" aria-label="Playing field" />
        {toast && (
          <div className="blocks__toast" key={toast.id} aria-live="polite">
            {toast.lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        )}
        {phase === "ready" && (
          <Overlay title="Blockfall" note="Fill rows to clear them. The stack must not reach the top.">
            <button type="button" className="gbtn gbtn--primary" onClick={start}>
              Start <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
        {phase === "paused" && (
          <Overlay title="Paused">
            <button type="button" className="gbtn gbtn--primary" onClick={togglePause}>
              Resume <kbd>P</kbd>
            </button>
            <button type="button" className="gbtn" onClick={restart}>
              Restart <kbd>R</kbd>
            </button>
          </Overlay>
        )}
        {phase === "over" && (
          <Overlay
            title={result?.newBest ? "New best!" : "Game over"}
            stats={[
              { label: "Score", value: hud.score.toLocaleString("en-US"), highlight: result?.newBest },
              { label: "Lines", value: hud.lines },
              { label: "Level", value: hud.level },
            ]}
          >
            <button type="button" className="gbtn gbtn--primary" onClick={restart}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </div>

      <aside className="blocks__side">
        <div className="blocks__box">
          <h2 className="blocks__label">Next</h2>
          <div className="blocks__queue">
            {[...hud.preview].map((type, index) => (
              <div className="blocks__slot blocks__slot--queue" key={index}>
                <MiniPiece type={type as PieceType} color={palette.pieces[type as PieceType]} />
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

/** A small picture of one piece, for the Hold and Next boxes. */
function MiniPiece({ type, color }: { type: PieceType; color: string }) {
  const cells = SHAPES[type][0];
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(...xs) - minX + 1;
  const height = Math.max(...ys) - minY + 1;
  const unit = 10;

  return (
    <svg
      className="blocks__mini"
      viewBox={`${-(4 - width) * unit * 0.5} ${-(2 - height) * unit * 0.5} ${4 * unit} ${2 * unit}`}
      aria-label={`${type} piece`}
      role="img"
    >
      {cells.map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={(x - minX) * unit + 0.5} y={(y - minY) * unit + 0.5} width={unit - 1} height={unit - 1} rx="2" fill={color} />
          <rect
            x={(x - minX) * unit + 1.800}
            y={(y - minY) * unit + 1.400}
            width={unit - 3.600}
            height="2"
            rx="1"
            fill="#ffffff"
            opacity="0.3"
          />
        </g>
      ))}
    </svg>
  );
}
