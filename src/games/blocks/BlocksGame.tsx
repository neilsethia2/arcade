import { useCallback, useEffect, useRef, useState } from "react";
import { countPlay, myBest, submitScore, mySuspendedGame, suspendGame } from "../../services/actions";
import { playSound } from "../../services/sound";
import { Overlay, useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { BlocksEngine, COLS, HIDDEN_ROWS, SHAPES, VISIBLE_ROWS, type ClearInfo, type PieceType } from "./engine";
import { PIECE_COLORS, bevelPolygons, bevelShades, drawBlock, drawRetroBlock, retroBlockRects, retroColors, svgPoints } from "./look";
import "./blocks.css";

/**
 * The Tetris screen: draws the field, reads the keyboard and keeps score
 * on screen. All the rules live in engine.ts, and the look of a block in
 * look.ts.
 */

type Phase = "ready" | "playing" | "paused" | "over";

interface Palette {
  well: string;
  grid: string;
  ghost: number;
  flash: string;
}

// The field behind the blocks for each look. The blocks themselves always
// use the standard piece colours from look.ts.
const PALETTES: Record<string, Palette> = {
  classic: {
    well: "#000000",
    grid: "rgba(0, 0, 0, 0)",
    ghost: 0.22,
    flash: "#ffffff",
  },
  night: {
    well: "#0b0d16",
    grid: "rgba(255, 255, 255, 0.055)",
    ghost: 0.3,
    flash: "#ffffff",
  },
  daylight: {
    well: "#eef0f4",
    grid: "rgba(25, 35, 70, 0.08)",
    ghost: 0.35,
    flash: "#ffffff",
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
  const names = ["", "Single", "Double", "Triple", "Tetris"];
  const lines: string[] = [];
  const spin = clear.mini ? "Mini T-spin" : "T-spin";
  let main = clear.tSpin ? `${spin} ${clear.lines > 0 ? names[clear.lines].toLowerCase() : ""}`.trim() : names[clear.lines];
  if (clear.backToBack) main = `Back-to-back ${clear.lines === 4 && !clear.tSpin ? "Tetris" : main.charAt(0).toLowerCase() + main.slice(1)}`;
  if (clear.lines >= 2 || clear.tSpin) lines.push(main);
  if (clear.perfectClear) lines.push("Perfect clear!");
  if (clear.combo >= 1) lines.push(`${clear.combo + 1} in a row`);
  if (lines.length > 0) lines.push(`+${clear.points.toLocaleString("en-US")}`);
  return lines;
}

export function BlocksGame() {
  const skin = useSkin("blocks");
  const palette = PALETTES[skin] ?? PALETTES.night;
  const classic = skin === "classic";

  // A game left part-way through comes back exactly as it was, waiting on the pause screen.
  const resumedRef = useRef<boolean | null>(null);
  const engineRef = useRef<BlocksEngine | null>(null);
  if (engineRef.current === null) {
    engineRef.current = new BlocksEngine();
    const saved = mySuspendedGame("blocks");
    resumedRef.current = saved !== undefined && engineRef.current.restore(saved);
  }
  const engine = engineRef.current;

  const [phase, setPhase] = useState<Phase>(() => (resumedRef.current ? "paused" : "ready"));
  const phaseRef = useRef<Phase>(resumedRef.current ? "paused" : "ready");
  const [resumed, setResumed] = useState(() => resumedRef.current === true);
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

    const block = (col: number, row: number, type: PieceType) => {
      if (row < 0) return;
      if (classic) {
        drawRetroBlock(context, col * cell, row * cell, cell, type, engine.level);
        return;
      }
      // A one-pixel gap between blocks keeps each one distinct.
      const gap = Math.max(1, Math.round(cell * 0.03));
      drawBlock(context, col * cell + gap, row * cell + gap, cell - gap * 2, PIECE_COLORS[type]);
    };

    engine.visibleBoard.forEach((line, row) =>
      line.forEach((type, col) => {
        if (type) block(col, row, type);
      }),
    );

    const active = engine.active;
    const ghost = engine.ghost;
    if (active && ghost && phaseRef.current !== "ready") {
      // The ghost: a faint square where the piece will land.
      const color = classic ? retroColors(engine.level)[1] : PIECE_COLORS[active.type];
      const inset = cell * 0.06;
      for (const [x, y] of engine.cellsFor(ghost)) {
        const row = y - HIDDEN_ROWS;
        if (row < 0) continue;
        context.globalAlpha = palette.ghost * 0.55;
        context.fillStyle = color;
        context.fillRect(x * cell + inset, row * cell + inset, cell - inset * 2, cell - inset * 2);
        context.globalAlpha = palette.ghost * 2;
        context.strokeStyle = color;
        context.lineWidth = Math.max(1, cell * 0.06);
        context.strokeRect(x * cell + inset * 1.5, row * cell + inset * 1.5, cell - inset * 3, cell - inset * 3);
      }
      context.globalAlpha = 1;
      for (const [x, y] of engine.cellsFor(active)) block(x, y - HIDDEN_ROWS, active.type);
    }

    // A quick flash where rows were just cleared.
    if (flash.current) {
      context.fillStyle = palette.flash;
      context.globalAlpha = 0.55 * (flash.current.left / FLASH_MS);
      for (const row of flash.current.rows) context.fillRect(0, row * cell, canvas.width, cell);
      context.globalAlpha = 1;
    }
  }, [classic, engine, palette]);

  const canvasRef = useSharpCanvas(draw);

  /** Keeps the game in progress, so leaving the screen or quitting does not lose it. */
  const keepForLater = useCallback(() => {
    if ((phaseRef.current === "playing" || phaseRef.current === "paused") && engine.status === "playing") {
      suspendGame("blocks", engine.snapshot());
    }
  }, [engine]);

  // Leaving the screen mid-game saves it.
  useEffect(() => () => keepForLater(), [keepForLater]);

  const finish = useCallback(() => {
    suspendGame("blocks", null);
    const newBest = engine.score > 0 && submitScore("blocks", "score", engine.score);
    if (engine.lines > 0) submitScore("blocks", "lines", engine.lines);
    setBest(myBest("blocks", "score") ?? 0);
    setResult({ newBest });
    changePhase("over");
    playSound(newBest ? "win" : "lose");
  }, [changePhase, engine]);

  const start = useCallback(() => {
    if (phaseRef.current === "over" || phaseRef.current === "paused") engine.reset();
    suspendGame("blocks", null);
    setResumed(false);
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
      keepForLater();
    } else if (phaseRef.current === "paused") {
      if (resumed) {
        // Carrying on a saved game: start the clock without resetting anything.
        input.current = { left: false, right: false, down: false, direction: 0, repeatIn: 0, softIn: 0 };
        seen.current = { lockCount: engine.lockCount, level: engine.level };
        setHud(readHud(engine));
        setResumed(false);
      }
      changePhase("playing");
    }
  }, [changePhase, engine, keepForLater, resumed]);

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
    // Save after every piece, so even quitting the app mid-game keeps it.
    if (engine.status === "playing") suspendGame("blocks", engine.snapshot());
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
            {hud.held && <MiniPiece type={hud.held} classic={classic} level={hud.level} />}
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
          <Overlay title="Tetris" note="Fill rows to clear them. The stack must not reach the top.">
            <button type="button" className="gbtn gbtn--primary" onClick={start}>
              Start <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
        {phase === "paused" && (
          <Overlay
            title={resumed ? "Welcome back" : "Paused"}
            note={resumed ? "Your game is just as you left it." : "Your game is saved if you leave."}
            stats={resumed ? [{ label: "Score", value: hud.score.toLocaleString("en-US") }, { label: "Level", value: hud.level }] : undefined}
          >
            <button type="button" className="gbtn gbtn--primary" onClick={togglePause}>
              {resumed ? "Carry on" : "Resume"} <kbd>P</kbd>
            </button>
            <button type="button" className="gbtn" onClick={restart}>
              {resumed ? "New game" : "Restart"} <kbd>R</kbd>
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
                <MiniPiece type={type as PieceType} classic={classic} level={hud.level} />
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

/** A small picture of one piece, for the Hold and Next boxes. */
function MiniPiece({ type, classic, level }: { type: PieceType; classic: boolean; level: number }) {
  const cells = SHAPES[type][0];
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(...xs) - minX + 1;
  const height = Math.max(...ys) - minY + 1;
  const unit = 10;
  const color = PIECE_COLORS[type];
  const shades = bevelShades(color);

  return (
    <svg
      className="blocks__mini"
      viewBox={`${-(4 - width) * unit * 0.5} ${-(2 - height) * unit * 0.5} ${4 * unit} ${2 * unit}`}
      aria-label={`${type} piece`}
      role="img"
    >
      {classic &&
        cells.map(([x, y]) => (
          <g key={`${x}-${y}`} transform={`translate(${(x - minX) * unit} ${(y - minY) * unit}) scale(${unit / 8})`} shapeRendering="crispEdges">
            {retroBlockRects(type, level).map((part, index) => (
              <rect key={index} x={part.x} y={part.y} width={part.w} height={part.h} fill={part.fill} />
            ))}
          </g>
        ))}
      {!classic && cells.map(([x, y]) => {
        const shapes = bevelPolygons((x - minX) * unit + 0.3, (y - minY) * unit + 0.3, unit - 0.6, 1.4);
        return (
          <g key={`${x}-${y}`}>
            <polygon points={svgPoints(shapes.top)} fill={shades.top} />
            <polygon points={svgPoints(shapes.left)} fill={shades.left} />
            <polygon points={svgPoints(shapes.right)} fill={shades.right} />
            <polygon points={svgPoints(shapes.bottom)} fill={shades.bottom} />
            <polygon points={svgPoints(shapes.face)} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}
