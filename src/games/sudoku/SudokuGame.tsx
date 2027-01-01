import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { formatScore, GAMES } from "../meta";
import { Overlay, useKeys, useLookAway } from "../shared";
import {
  PEERS,
  boxOf,
  candidates,
  colOf,
  conflicts,
  isSolved,
  makePuzzle,
  nextStep,
  rowOf,
  type Difficulty,
  type Grid,
  type Technique,
} from "./engine";
import "./sudoku.css";

/**
 * The Sudoku screen: a newspaper puzzle page (or a clean modern one), with
 * pencil notes, undo, hints and a timer. Puzzles are made fresh each time
 * by engine.ts, always with exactly one answer.
 */

const LEVELS: Array<{ value: Difficulty; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
  { value: "expert", label: "Expert" },
];

const STARS: Record<Difficulty, string> = { easy: "★☆☆☆", medium: "★★☆☆", hard: "★★★☆", expert: "★★★★" };

const HINT_TEXT: Record<Technique, string> = {
  nakedSingle: "Only one number fits this square.",
  hiddenSingle: "This is the only square in its row, column or box where this number fits.",
  nakedPair: "Two squares here can only hold the same two numbers, so no other square in their group can.",
  pointing: "In this box the number can only go in one line, so it is ruled out of the rest of that line.",
  boxLine: "In this line the number can only go in one box, so it is ruled out of the rest of that box.",
  hiddenPair: "Two numbers fit only these two squares, so nothing else can go in them.",
  nakedTriple: "Three squares share just three numbers between them, ruling those out elsewhere.",
  xWing: "This number fits only two squares in each of two lines, lining up in a square: it is ruled out of those columns elsewhere.",
};

interface Snapshot {
  entries: Grid;
  notes: number[];
}

interface Puzzle {
  givens: Grid;
  solution: Grid;
  difficulty: Difficulty;
}

export function SudokuGame() {
  const [level, setLevel] = useState<Difficulty>("easy");
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [entries, setEntries] = useState<Grid>(() => new Array(81).fill(0));
  const [notes, setNotes] = useState<number[]>(() => new Array(81).fill(0));
  const [selected, setSelected] = useState<number>(40);
  const [noting, setNoting] = useState(false);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [solved, setSolved] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [hintCells, setHintCells] = useState<number[]>([]);
  const [best, setBest] = useState<number | undefined>(() => myBest("sudoku", "easy"));
  const [newRecord, setNewRecord] = useState(false);
  const making = useRef(false);

  const startPuzzle = useCallback((difficulty: Difficulty) => {
    if (making.current) return;
    making.current = true;
    setPuzzle(null);
    // Let the "making" message show before the work starts.
    window.setTimeout(() => {
      const made = makePuzzle(difficulty);
      setPuzzle({ givens: made.puzzle, solution: made.solution, difficulty });
      setEntries(made.puzzle.slice());
      setNotes(new Array(81).fill(0));
      setHistory([]);
      setSeconds(0);
      setSolved(false);
      setPaused(false);
      setHintsUsed(0);
      setMessage(null);
      setHintCells([]);
      setNewRecord(false);
      setSelected(made.puzzle.findIndex((value) => value === 0));
      setBest(myBest("sudoku", difficulty));
      countPlay("sudoku");
      making.current = false;
    }, 30);
  }, []);

  useEffect(() => {
    startPuzzle("easy");
  }, [startPuzzle]);

  // The timer runs while a puzzle is open, unsolved and not paused.
  useEffect(() => {
    if (!puzzle || solved || paused) return;
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [paused, puzzle, solved]);

  useLookAway(
    useCallback(() => {
      if (puzzle && !solved) setPaused(true);
    }, [puzzle, solved]),
  );

  const clashes = useMemo(() => conflicts(entries), [entries]);
  const counts = useMemo(() => {
    const result = new Array(10).fill(0);
    for (const value of entries) if (value) result[value] += 1;
    return result;
  }, [entries]);

  const remember = () => setHistory((current) => [...current.slice(-199), { entries, notes }]);

  const finishIfSolved = (next: Grid, hints = hintsUsed) => {
    if (!puzzle || !isSolved(next)) return;
    setSolved(true);
    playSound("win");
    // Hints make it a practice round: the time does not go on the score table.
    if (hints === 0) {
      const before = myBest("sudoku", puzzle.difficulty);
      submitScore("sudoku", puzzle.difficulty, seconds);
      if (before === undefined || seconds < before) setNewRecord(true);
      setBest(myBest("sudoku", puzzle.difficulty));
    }
  };

  const write = (digit: number) => {
    if (!puzzle || solved || paused || puzzle.givens[selected] !== 0) return;
    setMessage(null);
    setHintCells([]);
    if (noting && digit !== 0) {
      if (entries[selected] !== 0) return;
      remember();
      setNotes((current) => current.map((mask, cell) => (cell === selected ? mask ^ (1 << digit) : mask)));
      playSound("pen");
      return;
    }
    if (entries[selected] === digit) return;
    remember();
    const next = entries.map((value, cell) => (cell === selected ? digit : value));
    setEntries(next);
    if (digit !== 0) {
      // Writing a number rubs it out of the pencil notes around it.
      setNotes((current) =>
        current.map((mask, cell) => (cell === selected ? 0 : PEERS[selected].includes(cell) ? mask & ~(1 << digit) : mask)),
      );
      playSound("place");
    } else playSound("tap");
    finishIfSolved(next);
  };

  const undo = () => {
    const last = history.at(-1);
    if (!last || solved) return;
    setHistory((current) => current.slice(0, -1));
    setEntries(last.entries);
    setNotes(last.notes);
    playSound("tap");
  };

  const hint = () => {
    if (!puzzle || solved || paused) return;
    // A wrong number anywhere comes first: point it out.
    const wrong = entries.findIndex((value, cell) => value !== 0 && puzzle.givens[cell] === 0 && value !== puzzle.solution[cell]);
    if (wrong >= 0) {
      setSelected(wrong);
      setHintCells([wrong]);
      setMessage("This number is not right. Rub it out and think again.");
      setHintsUsed((value) => value + 1);
      return;
    }
    const step = nextStep(entries, candidates(entries));
    setHintsUsed((value) => value + 1);
    if (step?.cell !== undefined && step.value !== undefined) {
      setSelected(step.cell);
      setHintCells(step.because);
      setMessage(`${HINT_TEXT[step.technique]} It's a ${step.value}.`);
      remember();
      const next = entries.map((value, cell) => (cell === step.cell ? step.value! : value));
      setEntries(next);
      finishIfSolved(next, hintsUsed + 1);
      return;
    }
    if (step) {
      setHintCells(step.because);
      setMessage(HINT_TEXT[step.technique]);
      return;
    }
    // Beyond the techniques the hint knows: fill in the selected square from the answer.
    const target = entries[selected] === 0 ? selected : entries.findIndex((value) => value === 0);
    if (target < 0) return;
    setSelected(target);
    setMessage(`This one takes some trial and error. It's a ${puzzle.solution[target]}.`);
    remember();
    const next = entries.map((value, cell) => (cell === target ? puzzle.solution[target] : value));
    setEntries(next);
    finishIfSolved(next, hintsUsed + 1);
  };

  const move = (dx: number, dy: number) => {
    const row = (rowOf(selected) + dy + 9) % 9;
    const col = (colOf(selected) + dx + 9) % 9;
    setSelected(row * 9 + col);
  };

  useKeys((event) => {
    if (paused && puzzle && !solved) {
      setPaused(false);
      return;
    }
    const key = event.key;
    if (/^[1-9]$/.test(key)) write(Number(key));
    else if (key === "Backspace" || key === "Delete" || key === "0") write(0);
    else if (key === "ArrowUp") move(0, -1);
    else if (key === "ArrowDown") move(0, 1);
    else if (key === "ArrowLeft") move(-1, 0);
    else if (key === "ArrowRight") move(1, 0);
    else if (event.repeat) return;
    else if (key === "n" || key === "N") setNoting((value) => !value);
    else if (key === "u" || key === "U" || (key === "z" && event.metaKey)) undo();
    else if (key === "h" || key === "H") hint();
  });

  const selectedValue = entries[selected];
  const board = GAMES.sudoku.boards.find((candidate) => candidate.key === (puzzle?.difficulty ?? level))!;

  return (
    <div className="sudoku">
      <div className="sudoku__options">
        <Segmented
          label="Difficulty"
          value={level}
          options={LEVELS}
          onChange={(value) => {
            setLevel(value);
            startPuzzle(value);
          }}
        />
        <button type="button" className="gbtn" onClick={() => startPuzzle(level)}>
          New puzzle
        </button>
      </div>

      <div className="sudoku__page">
        <header className="sudoku__masthead">
          <h2 className="sudoku__title">Sudoku</h2>
          <p className="sudoku__subtitle">
            <span className="sudoku__stars" aria-label={`Difficulty: ${level}`}>
              {STARS[puzzle?.difficulty ?? level]}
            </span>
            <span className="sudoku__timer" aria-label="Time">
              {formatScore(board, seconds)}
            </span>
            <span className="sudoku__best">Best {best === undefined ? "–" : formatScore(board, best)}</span>
          </p>
        </header>

        <div className="sudoku__grid-wrap">
          <div className="sudoku__grid" role="grid" aria-label="Sudoku grid" data-paused={paused || undefined}>
            {Array.from({ length: 81 }, (_, cell) => {
              const given = puzzle ? puzzle.givens[cell] !== 0 : false;
              const value = entries[cell];
              const related =
                rowOf(cell) === rowOf(selected) || colOf(cell) === colOf(selected) || boxOf(cell) === boxOf(selected);
              const classes = ["sudoku__cell"];
              if (given) classes.push("sudoku__cell--given");
              if (cell === selected) classes.push("sudoku__cell--selected");
              else if (related) classes.push("sudoku__cell--related");
              if (value !== 0 && value === selectedValue && cell !== selected) classes.push("sudoku__cell--same");
              if (clashes.has(cell) && !given) classes.push("sudoku__cell--clash");
              if (hintCells.includes(cell)) classes.push("sudoku__cell--hint");
              if (colOf(cell) % 3 === 2 && colOf(cell) !== 8) classes.push("sudoku__cell--edge-right");
              if (rowOf(cell) % 3 === 2 && rowOf(cell) !== 8) classes.push("sudoku__cell--edge-bottom");
              return (
                <button
                  key={cell}
                  type="button"
                  role="gridcell"
                  className={classes.join(" ")}
                  aria-label={`Row ${rowOf(cell) + 1}, column ${colOf(cell) + 1}${value ? `, ${value}` : ", empty"}`}
                  onClick={() => setSelected(cell)}
                >
                  {paused ? null : value !== 0 ? (
                    <span className="sudoku__value">{value}</span>
                  ) : notes[cell] !== 0 ? (
                    <span className="sudoku__notes">
                      {Array.from({ length: 9 }, (_, i) => (
                        <span key={i}>{notes[cell] & (1 << (i + 1)) ? i + 1 : ""}</span>
                      ))}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {!puzzle && <div className="sudoku__making">Setting a new puzzle…</div>}
          {paused && puzzle && !solved && (
            <Overlay title="Paused" note="The clock stops while you're away.">
              <button type="button" className="gbtn gbtn--primary" onClick={() => setPaused(false)}>
                Carry on
              </button>
            </Overlay>
          )}
          {solved && puzzle && (
            <Overlay
              title="Solved!"
              note={hintsUsed > 0 ? `With ${hintsUsed} ${hintsUsed === 1 ? "hint" : "hints"}, so the time is not recorded.` : newRecord ? "A new best time." : undefined}
              stats={[
                { label: "Time", value: formatScore(board, seconds), highlight: newRecord },
                { label: "Best", value: best === undefined ? "–" : formatScore(board, best) },
              ]}
            >
              <button type="button" className="gbtn gbtn--primary" onClick={() => startPuzzle(level)}>
                Next puzzle
              </button>
            </Overlay>
          )}
        </div>

        <div className="sudoku__side">
        <p className="sudoku__message" role="status" aria-live="polite">
          {message ?? (noting ? "Pencil notes are on: numbers go in small." : "Fill every row, column and box with 1 to 9.")}
        </p>

        <div className="sudoku__pad">
          {Array.from({ length: 9 }, (_, i) => i + 1).map((digit) => (
            <button
              key={digit}
              type="button"
              className="sudoku__key"
              disabled={counts[digit] >= 9 && !noting}
              onClick={() => write(digit)}
            >
              {digit}
            </button>
          ))}
        </div>

        <div className="sudoku__tools">
          <button type="button" className={`gbtn${noting ? " gbtn--primary" : ""}`} aria-pressed={noting} onClick={() => setNoting((value) => !value)}>
            Notes <kbd>N</kbd>
          </button>
          <button type="button" className="gbtn" onClick={() => write(0)}>
            Rub out <kbd>⌫</kbd>
          </button>
          <button type="button" className="gbtn" disabled={history.length === 0} onClick={undo}>
            Undo <kbd>U</kbd>
          </button>
          <button type="button" className="gbtn" onClick={hint}>
            Hint <kbd>H</kbd>
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}

