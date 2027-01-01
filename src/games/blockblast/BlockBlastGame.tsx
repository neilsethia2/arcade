import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { countPlay, myBest, mySuspendedGame, submitScore, suspendGame } from "../../services/actions";
import { playSound } from "../../services/sound";
import { Overlay, useKeys } from "../shared";
import {
  SIZE,
  fits,
  isValidSave,
  linesCompletedBy,
  newGame,
  place,
  praise,
  restoreSave,
  shapeSize,
  type BlastState,
  type Piece,
} from "./engine";
import "./blockblast.css";

/**
 * The Block Blast screen: the 8 by 8 board and a tray of three pieces.
 * Drag a piece onto the board; a shadow shows where it will land and the
 * lines it will clear light up. An unfinished game is kept, so it carries
 * on next time.
 */

interface Drag {
  slot: number;
  /** Where the pointer is, in window pixels. */
  x: number;
  y: number;
  /** Where on the piece it was grabbed, in board squares. */
  grabRow: number;
  grabCol: number;
}

interface Flash {
  id: number;
  cells: Array<{ row: number; col: number; color: number }>;
}

interface Popup {
  id: number;
  text: string[];
  points: number;
}

function startingState(): { state: BlastState; resumed: boolean } {
  const saved = mySuspendedGame("blockblast");
  if (isValidSave(saved)) {
    const state = restoreSave(saved);
    if (!state.over) return { state, resumed: true };
  }
  return { state: newGame(), resumed: false };
}

export function BlockBlastGame() {
  const [start] = useState(startingState);
  const [game, setGame] = useState<BlastState>(start.state);
  const [resumed, setResumed] = useState(start.resumed);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [popup, setPopup] = useState<Popup | null>(null);
  const [best, setBest] = useState(() => myBest("blockblast", "score") ?? 0);
  const [newBest, setNewBest] = useState(false);
  const board = useRef<HTMLDivElement | null>(null);
  const counted = useRef(start.resumed);
  const [cellSize, setCellSize] = useState(56);

  // Measure a board square, for turning pointer positions into squares.
  useEffect(() => {
    const element = board.current;
    if (!element) return;
    const measure = () => setCellSize(element.getBoundingClientRect().width / SIZE);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /** Where the dragged piece would land (top-left square), or null if it is off the board. */
  const target = (() => {
    if (!drag || !board.current) return null;
    const piece = game.tray[drag.slot];
    if (!piece) return null;
    const rect = board.current.getBoundingClientRect();
    const row = Math.round((drag.y - rect.top) / cellSize - drag.grabRow - 0.5);
    const col = Math.round((drag.x - rect.left) / cellSize - drag.grabCol - 0.5);
    return { row, col, ok: fits(game.board, piece.cells, row, col) };
  })();

  const lit = (() => {
    if (!drag || !target?.ok) return new Set<string>();
    const piece = game.tray[drag.slot]!;
    const { rows, cols } = linesCompletedBy(game.board, piece.cells, target.row, target.col);
    const cells = new Set<string>();
    for (const r of rows) for (let c = 0; c < SIZE; c += 1) cells.add(`${r},${c}`);
    for (const c of cols) for (let r = 0; r < SIZE; r += 1) cells.add(`${r},${c}`);
    return cells;
  })();

  const finishGame = useCallback((state: BlastState) => {
    suspendGame("blockblast", null);
    const previous = myBest("blockblast", "score") ?? 0;
    submitScore("blockblast", "score", state.score);
    if (state.score > previous) setNewBest(true);
    setBest(Math.max(previous, state.score));
    window.setTimeout(() => playSound("lose"), 300);
  }, []);

  const drop = () => {
    if (!drag) return;
    const current = drag;
    setDrag(null);
    if (!target || !target.ok) {
      playSound("flag");
      return;
    }
    const before = game;
    const result = place(game, current.slot, target.row, target.col);
    if (!result) return;
    if (!counted.current) {
      counted.current = true;
      countPlay("blockblast");
    }
    setResumed(false);
    const lines = result.cleared.rows.length + result.cleared.cols.length;
    if (lines > 0) {
      // Remember the cleared squares' colours to show them bursting.
      const cells: Flash["cells"] = [];
      const after = before.board.map((line) => line.slice());
      const piece = before.tray[current.slot]!;
      for (const [r, c] of piece.cells) after[target.row + r][target.col + c] = piece.color;
      const seen = new Set<string>();
      const add = (row: number, col: number) => {
        if (seen.has(`${row},${col}`)) return;
        seen.add(`${row},${col}`);
        cells.push({ row, col, color: after[row][col] });
      };
      for (const r of result.cleared.rows) for (let c = 0; c < SIZE; c += 1) add(r, c);
      for (const c of result.cleared.cols) for (let r = 0; r < SIZE; r += 1) add(r, c);
      const id = Date.now();
      setFlash({ id, cells });
      window.setTimeout(() => setFlash((currentFlash) => (currentFlash?.id === id ? null : currentFlash)), 450);
      const words = [praise(lines), result.state.combo >= 2 ? `Combo ×${result.state.combo}` : null, result.allClear ? "Board clear!" : null].filter(Boolean) as string[];
      setPopup({ id, text: words, points: result.points });
      window.setTimeout(() => setPopup((currentPopup) => (currentPopup?.id === id ? null : currentPopup)), 1100);
      playSound(lines >= 3 || result.allClear ? "bigClear" : lines === 2 ? "clear" : "claim");
    } else {
      playSound("place");
    }
    setGame(result.state);
    if (result.state.over) finishGame(result.state);
    else suspendGame("blockblast", result.state);
  };

  const restart = useCallback(() => {
    const fresh = newGame();
    setGame(fresh);
    setResumed(false);
    setNewBest(false);
    setFlash(null);
    setPopup(null);
    counted.current = false;
    suspendGame("blockblast", null);
    playSound("tap");
  }, []);

  useKeys((event) => {
    if (event.repeat) return;
    if (event.key.toLowerCase() === "r" || ((event.key === " " || event.key === "Enter") && game.over)) restart();
  });

  // Follow the pointer anywhere in the window while dragging, and drop wherever it is let go.
  const dropRef = useRef(drop);
  dropRef.current = drop;
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const move = (event: PointerEvent) => setDrag((current) => (current ? { ...current, x: event.clientX, y: event.clientY } : current));
    const up = () => dropRef.current();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [dragging]);

  const pickUp = (event: ReactPointerEvent, slot: number, piece: Piece) => {
    if (game.over) return;
    event.preventDefault();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const { rows, cols } = shapeSize(piece.cells);
    // Where on the piece it was grabbed, scaled up to full-size squares.
    const grabCol = Math.min(cols - 1, Math.max(0, ((event.clientX - rect.left) / rect.width) * cols));
    const grabRow = Math.min(rows - 1, Math.max(0, ((event.clientY - rect.top) / rect.height) * rows));
    setDrag({ slot, x: event.clientX, y: event.clientY, grabRow: grabRow - 0.5 + 1.2, grabCol: grabCol - 0.5 });
    playSound("tap");
  };

  const shownBest = Math.max(best, game.score);
  const flashCells = new Map((flash?.cells ?? []).map((cell) => [`${cell.row},${cell.col}`, cell.color]));

  return (
    <div className="bb" data-over={game.over || undefined}>
      <div className="bb__scores">
        <div className="bb__score">
          <span className="bb__score-label">Score</span>
          <span className="bb__score-value" data-stat="score">
            {game.score.toLocaleString("en-US")}
          </span>
        </div>
        <div className="bb__score">
          <span className="bb__score-label">Best</span>
          <span className="bb__score-value">{shownBest.toLocaleString("en-US")}</span>
        </div>
      </div>

      <div className="bb__board-wrap">
        <div className="bb__board" ref={board}>
          {game.board.map((line, row) =>
            line.map((color, col) => {
              const key = `${row},${col}`;
              const piece = drag ? game.tray[drag.slot] : null;
              const ghost =
                piece && target?.ok && piece.cells.some(([r, c]) => target.row + r === row && target.col + c === col) ? piece.color : 0;
              const bursting = flashCells.get(key);
              return (
                <div key={key} className={`bb__cell${lit.has(key) ? " bb__cell--lit" : ""}`}>
                  {color !== 0 && <span className={`bb__block bb__block--${color}`} />}
                  {ghost !== 0 && color === 0 && <span className={`bb__block bb__block--${ghost} bb__block--ghost`} />}
                  {bursting !== undefined && bursting !== 0 && (
                    <span key={flash?.id} className={`bb__block bb__block--${bursting} bb__block--burst`} />
                  )}
                </div>
              );
            }),
          )}
        </div>
        {popup && (
          <div className="bb__popup" key={popup.id}>
            {popup.text.map((line) => (
              <span key={line} className="bb__popup-word">
                {line}
              </span>
            ))}
            <span className="bb__popup-points">+{popup.points.toLocaleString("en-US")}</span>
          </div>
        )}
        {game.over && (
          <Overlay
            title={newBest ? "New best!" : "No more room"}
            stats={[
              { label: "Score", value: game.score.toLocaleString("en-US"), highlight: newBest },
              { label: "Lines", value: game.lines },
            ]}
          >
            <button type="button" className="gbtn gbtn--primary" onClick={restart}>
              Play again <kbd>Space</kbd>
            </button>
          </Overlay>
        )}
      </div>

      <div className="bb__tray">
        {game.tray.map((piece, slot) => {
          if (!piece) return <div key={slot} className="bb__slot" />;
          const { rows, cols } = shapeSize(piece.cells);
          const fitsSomewhere = !game.over;
          const lifted = drag?.slot === slot;
          return (
            <div key={`${slot}-${piece.id}-${piece.color}`} className="bb__slot">
              <div
                className={`bb__piece${lifted ? " bb__piece--lifted" : ""}${fitsSomewhere ? "" : " bb__piece--dead"}`}
                style={{ "--rows": rows, "--cols": cols } as CSSProperties}
                onPointerDown={(event) => pickUp(event, slot, piece)}
              >
                {piece.cells.map(([r, c]) => (
                  <span key={`${r}-${c}`} className={`bb__block bb__block--${piece.color}`} style={{ gridRow: r + 1, gridColumn: c + 1 }} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <p className="bb__hint">
        {resumed ? "Carried on from where you left off. " : ""}Drag pieces onto the board. Fill a row or column to clear it. <kbd>R</kbd> new game.
      </p>

      {drag && game.tray[drag.slot] && (
        <div
          className="bb__dragging"
          style={
            {
              left: drag.x - (drag.grabCol + 0.5) * cellSize,
              top: drag.y - (drag.grabRow + 0.5) * cellSize,
              "--rows": shapeSize(game.tray[drag.slot]!.cells).rows,
              "--cols": shapeSize(game.tray[drag.slot]!.cells).cols,
              "--size": `${cellSize}px`,
            } as CSSProperties
          }
        >
          {game.tray[drag.slot]!.cells.map(([r, c]) => (
            <span key={`${r}-${c}`} className={`bb__block bb__block--${game.tray[drag.slot]!.color}`} style={{ gridRow: r + 1, gridColumn: c + 1 }} />
          ))}
        </div>
      )}
    </div>
  );
}
