import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "../../components/Icon";
import { Segmented } from "../../components/Segmented";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { GAMES, formatScore } from "../meta";
import { useKeys } from "../shared";
import { DIFFICULTIES, MinesweeperEngine, type Cell, type Difficulty } from "./engine";
import "./minesweeper.css";

/**
 * The Minesweeper screen: draws the squares, reads the mouse and runs the
 * clock. All the rules live in engine.ts.
 */

const DIFFICULTY_OPTIONS = (Object.keys(DIFFICULTIES) as Difficulty[]).map((value) => ({
  value,
  label: DIFFICULTIES[value].label,
}));

const TIME_BOARD = GAMES.minesweeper.boards[0];
const clock = (seconds: number) => formatScore(TIME_BOARD, seconds);

/** The largest a square is drawn at each difficulty, in pixels. Smaller windows shrink them. */
const CELL_SIZE: Record<Difficulty, number> = { beginner: 48, intermediate: 34, expert: 28 };

export function MinesweeperGame() {
  const [difficulty, setDifficulty] = useState<Difficulty>("beginner");
  const engineRef = useRef<MinesweeperEngine | null>(null);
  if (engineRef.current === null) engineRef.current = new MinesweeperEngine(DIFFICULTIES[difficulty]);
  const engine = engineRef.current;

  // The engine changes its own data in place, so this counter is what tells React to redraw.
  const [, setVersion] = useState(0);
  const redraw = useCallback(() => setVersion((value) => value + 1), []);

  const [seconds, setSeconds] = useState(0);
  const [best, setBest] = useState(() => myBest("minesweeper", difficulty));
  const [newBest, setNewBest] = useState(false);
  const startedAt = useRef<number | null>(null);
  const hovered = useRef<[number, number] | null>(null);

  // The clock runs from the first click until the game ends.
  const running = engine.status === "playing";
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      if (startedAt.current !== null) setSeconds((performance.now() - startedAt.current) / 1000);
    }, 200);
    return () => window.clearInterval(timer);
  }, [running]);

  const newGame = useCallback(
    (level: Difficulty) => {
      engineRef.current = new MinesweeperEngine(DIFFICULTIES[level]);
      startedAt.current = null;
      setSeconds(0);
      setNewBest(false);
      setBest(myBest("minesweeper", level));
      redraw();
    },
    [redraw],
  );

  /** Runs after any click that may have changed the board. */
  const afterMove = useCallback(
    (statusBefore: string, uncovered: number) => {
      const current = engineRef.current as MinesweeperEngine;
      if (statusBefore === "ready" && current.status !== "ready") {
        startedAt.current = performance.now();
        countPlay("minesweeper");
      }
      if (current.status === "won" && statusBefore !== "won") {
        const elapsed = startedAt.current === null ? 0 : (performance.now() - startedAt.current) / 1000;
        const whole = Math.max(1, Math.round(elapsed));
        setSeconds(whole);
        setNewBest(submitScore("minesweeper", difficulty, whole));
        setBest(myBest("minesweeper", difficulty));
        playSound("win");
      } else if (current.status === "lost" && statusBefore !== "lost") {
        if (startedAt.current !== null) setSeconds((performance.now() - startedAt.current) / 1000);
        playSound("boom");
      } else if (uncovered > 0) {
        playSound("reveal");
      }
      redraw();
    },
    [difficulty, redraw],
  );

  const reveal = (x: number, y: number) => {
    const before = engine.status;
    const target = engine.cell(x, y);
    const uncovered = target.state === "revealed" ? engine.chord(x, y) : engine.reveal(x, y);
    afterMove(before, uncovered.length);
  };

  const flag = (x: number, y: number) => {
    if (engine.toggleFlag(x, y)) {
      playSound("flag");
      redraw();
    }
  };

  useKeys((event) => {
    const key = event.key.toLowerCase();
    if (key === "r") {
      newGame(difficulty);
    } else if (key === "f" && hovered.current) {
      flag(...hovered.current);
    }
  });

  const boardStyle = {
    "--ms-cols": engine.cols,
    "--ms-rows": engine.rows,
    "--ms-max-cell": `${CELL_SIZE[difficulty]}px`,
  } as CSSProperties;

  let message: string;
  if (engine.status === "won") {
    message = newBest ? `Cleared in ${clock(seconds)}. That's a new best!` : `Cleared in ${clock(seconds)}.`;
  } else if (engine.status === "lost") {
    message = "You hit a mine. Press R or New game to try again.";
  } else if (engine.status === "ready") {
    message = "Click any square to begin. The first click is always safe.";
  } else {
    message = "Right-click, or press F over a square, to flag a mine.";
  }

  return (
    <div className={`mines mines--${engine.status}`} data-phase={engine.status}>
      <div className="mines__top">
        <Segmented
          label="Difficulty"
          value={difficulty}
          options={DIFFICULTY_OPTIONS}
          onChange={(value) => {
            setDifficulty(value);
            newGame(value);
          }}
        />
        <span className="mines__best">Best {best === undefined ? "–" : clock(best)}</span>
      </div>

      <div className="mines__panel">
        <div className="mines__hud">
          <span className="mines__counter" aria-label={`${engine.minesLeft} mines left`}>
            <Icon name="flag" size={18} />
            {engine.minesLeft}
          </span>
          <button type="button" className="gbtn gbtn--primary mines__new" onClick={() => newGame(difficulty)}>
            New game
          </button>
          <span className="mines__counter mines__counter--time" aria-label={`${Math.floor(seconds)} seconds`}>
            <Icon name="clock" size={18} />
            {clock(Math.floor(seconds))}
          </span>
        </div>

        <div
          className="mines__board"
          style={boardStyle}
          onContextMenu={(event) => event.preventDefault()}
          onMouseLeave={() => {
            hovered.current = null;
          }}
        >
          {engine.cells.map((cell, index) => {
            const x = index % engine.cols;
            const y = Math.floor(index / engine.cols);
            return (
              <button
                key={index}
                type="button"
                className={cellClass(cell)}
                data-n={cell.state === "revealed" && !cell.mine ? cell.adjacent : undefined}
                aria-label={cellLabel(cell, x, y)}
                tabIndex={-1}
                onMouseEnter={() => {
                  hovered.current = [x, y];
                }}
                onClick={(event) => {
                  // Control-click is how a one-button mouse right-clicks on a Mac.
                  if (event.ctrlKey) return;
                  reveal(x, y);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  flag(x, y);
                }}
              >
                {cellContent(cell)}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mines__message" role="status">
        {message}
      </p>
    </div>
  );
}

function cellClass(cell: Cell): string {
  const names = ["mines__cell"];
  if (cell.state === "revealed") names.push("mines__cell--open");
  if (cell.state === "flagged") names.push("mines__cell--flagged");
  if (cell.exploded) names.push("mines__cell--exploded");
  if (cell.wrongFlag) names.push("mines__cell--wrong");
  return names.join(" ");
}

function cellLabel(cell: Cell, x: number, y: number): string {
  const where = `Row ${y + 1}, column ${x + 1}`;
  if (cell.state === "flagged") return `${where}, flagged`;
  if (cell.state === "hidden") return `${where}, covered`;
  if (cell.mine) return `${where}, mine`;
  return cell.adjacent === 0 ? `${where}, empty` : `${where}, ${cell.adjacent}`;
}

function cellContent(cell: Cell) {
  if (cell.state === "flagged") {
    return (
      <svg viewBox="0 0 24 24" className="mines__icon" aria-hidden="true">
        <path d="M8 20V4.500" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" fill="none" />
        <path d="M8 5h10.500l-3 3.700 3 3.800H8z" className="mines__flag" />
        {cell.wrongFlag && (
          <path d="M4 4l16 16M20 4 4 20" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" fill="none" />
        )}
      </svg>
    );
  }
  if (cell.state !== "revealed") return null;
  if (cell.mine) {
    return (
      <svg viewBox="0 0 24 24" className="mines__icon" aria-hidden="true">
        <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 3.500v17M3.500 12h17M6 6l12 12M18 6 6 18" />
        </g>
        <circle cx="12" cy="12" r="5.500" fill="currentColor" />
        <circle cx="10.200" cy="10.200" r="1.500" fill="#ffffff" opacity="0.7" />
      </svg>
    );
  }
  return cell.adjacent > 0 ? cell.adjacent : null;
}
