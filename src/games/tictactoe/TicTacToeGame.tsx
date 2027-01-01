import { useCallback, useEffect, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { useKeys } from "../shared";
import { chooseMove, emptyBoard, other, outcomeOf, play, type AiLevel, type Board, type Mark, type Outcome } from "./engine";
import "./tictactoe.css";

/**
 * The Tic Tac Toe screen. The rules and the computer opponent live in
 * engine.ts. Against the computer, the player is always X.
 */

type Opponent = "computer" | "human";

const OPPONENT_OPTIONS: Array<{ value: Opponent; label: string }> = [
  { value: "computer", label: "vs Computer" },
  { value: "human", label: "Two players" },
];

const LEVEL_OPTIONS: Array<{ value: AiLevel; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

const THINKING_MS = 520;

/** Centre of each square on the 300 by 300 drawing. */
const CENTRE = (index: number): [number, number] => [50 + (index % 3) * 100, 50 + Math.floor(index / 3) * 100];

/** Small fixed offsets so no two marks are drawn exactly alike, as if by hand. */
const WOBBLE = [
  [2, -1, -3],
  [-2, 2, 4],
  [1, 3, -2],
  [-3, -2, 3],
  [0, 1, -4],
  [3, -3, 2],
  [-1, 2, -1],
  [2, 0, 5],
  [-2, -1, -3],
];

interface Tally {
  X: number;
  O: number;
  draws: number;
}

export function TicTacToeGame() {
  const profile = useCurrentProfile();
  const [opponent, setOpponent] = useState<Opponent>("computer");
  const [level, setLevel] = useState<AiLevel>("medium");
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [starter, setStarter] = useState<Mark>("X");
  const [turn, setTurn] = useState<Mark>("X");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [tally, setTally] = useState<Tally>({ X: 0, O: 0, draws: 0 });
  const [round, setRound] = useState(1);
  const [winsOnRecord, setWinsOnRecord] = useState(() => myBest("tictactoe", level) ?? 0);

  const computersTurn = opponent === "computer" && turn === "O" && outcome === null;

  const place = useCallback(
    (index: number, mark: Mark) => {
      if (board[index] !== null || outcome !== null) return;
      if (board.every((square) => square === null)) countPlay("tictactoe");

      const next = play(board, index, mark);
      const result = outcomeOf(next);
      setBoard(next);
      setOutcome(result);

      if (result === null) {
        setTurn(other(mark));
        playSound("place");
        return;
      }

      if (result.kind === "draw") {
        setTally((current) => ({ ...current, draws: current.draws + 1 }));
        playSound("draw");
        return;
      }

      setTally((current) => ({ ...current, [result.winner]: current[result.winner] + 1 }));
      if (opponent === "computer") {
        if (result.winner === "X") {
          addToTally("tictactoe", level);
          setWinsOnRecord(myBest("tictactoe", level) ?? 0);
          playSound("win");
        } else {
          playSound("lose");
        }
      } else {
        playSound("win");
      }
    },
    [board, level, opponent, outcome],
  );

  // The computer waits a moment before moving, so its reply can be followed.
  useEffect(() => {
    if (!computersTurn) return;
    const timer = window.setTimeout(() => place(chooseMove(board, "O", level), "O"), THINKING_MS);
    return () => window.clearTimeout(timer);
  }, [board, computersTurn, level, place]);

  /** Clears the board for another round. After a finished round the other side starts. */
  const rematch = useCallback(() => {
    const next = outcome !== null ? other(starter) : starter;
    setStarter(next);
    setTurn(next);
    setBoard(emptyBoard());
    setOutcome(null);
    setRound((value) => value + 1);
    playSound("tap");
  }, [outcome, starter]);

  /** Starts over from nothing, used when the opponent or difficulty changes. */
  const freshStart = (nextLevel: AiLevel) => {
    setStarter("X");
    setTurn("X");
    setBoard(emptyBoard());
    setOutcome(null);
    setTally({ X: 0, O: 0, draws: 0 });
    setRound((value) => value + 1);
    setWinsOnRecord(myBest("tictactoe", nextLevel) ?? 0);
  };

  const humanMove = (index: number) => {
    if (computersTurn) return;
    place(index, turn);
  };

  useKeys((event) => {
    if (event.repeat) return;
    if (event.key.toLowerCase() === "r") {
      rematch();
    } else if (/^[1-9]$/.test(event.key)) {
      humanMove(Number(event.key) - 1);
    }
  });

  const you = profile?.name ?? "You";
  const names: Record<Mark, string> = opponent === "computer" ? { X: you, O: "Computer" } : { X: "Player X", O: "Player O" };

  let status: string;
  if (outcome?.kind === "draw") {
    status = "It's a draw.";
  } else if (outcome?.kind === "win") {
    status =
      opponent === "computer" ? (outcome.winner === "X" ? "You win!" : "The computer wins.") : `${outcome.winner} wins!`;
  } else if (opponent === "computer") {
    status = turn === "X" ? "Your turn" : "Computer is thinking…";
  } else {
    status = `${turn} to play`;
  }

  const winningLine = outcome?.kind === "win" ? outcome.line : null;

  return (
    <div className="ttt" data-phase={outcome ? "over" : "playing"}>
      <div className="ttt__options">
        <Segmented
          label="Opponent"
          value={opponent}
          options={OPPONENT_OPTIONS}
          onChange={(value) => {
            setOpponent(value);
            freshStart(level);
          }}
        />
        {opponent === "computer" && (
          <Segmented
            label="Difficulty"
            value={level}
            options={LEVEL_OPTIONS}
            onChange={(value) => {
              setLevel(value);
              freshStart(value);
            }}
          />
        )}
      </div>

      <div className="ttt__sheet">
        <p className={`ttt__status${outcome ? " ttt__status--done" : ""}`} role="status" aria-live="polite">
          {outcome === null && <span className={`ttt__turn ttt__turn--${turn}`}>{turn}</span>}
          {status}
        </p>

        <div className="ttt__board">
          {/* The round number is the key, so a rematch redraws the grid from scratch. */}
          <svg key={round} viewBox="0 0 300 300" className="ttt__drawing" aria-hidden="true">
            <g className="ttt__grid">
              <path pathLength="1" d="M100 12c2 92-3 184 1 276" />
              <path pathLength="1" d="M200 10c-3 94 3 186-1 280" />
              <path pathLength="1" d="M12 100c92-3 184 3 276-1" />
              <path pathLength="1" d="M10 200c94 3 186-3 280 1" />
            </g>
            {board.map((mark, index) => {
              if (mark === null) return null;
              const [cx, cy] = CENTRE(index);
              const [dx, dy, tilt] = WOBBLE[index];
              return mark === "X" ? (
                <g key={index} className="ttt__mark ttt__mark--X" transform={`translate(${cx + dx} ${cy + dy}) rotate(${tilt})`}>
                  <path pathLength="1" d="M-27 -28c18 17 37 37 55 56" />
                  <path pathLength="1" d="M27 -27c-17 19-37 36-55 55" />
                </g>
              ) : (
                <g key={index} className="ttt__mark ttt__mark--O" transform={`translate(${cx + dx} ${cy + dy}) rotate(${tilt * 12})`}>
                  <path pathLength="1" d="M0 -29c17-1 30 12 30 29 0 16-13 30-30 30-16 0-30-13-30-30 0-16 13-28 33-28" />
                </g>
              );
            })}
            {winningLine && <WinStroke from={CENTRE(winningLine[0])} to={CENTRE(winningLine[2])} />}
          </svg>

          <div className="ttt__squares">
            {board.map((mark, index) => (
              <button
                key={index}
                type="button"
                className="ttt__square"
                aria-label={`Square ${index + 1}${mark ? `, ${mark}` : ", empty"}`}
                disabled={mark !== null || outcome !== null || computersTurn}
                onClick={() => humanMove(index)}
              >
                {mark === null && outcome === null && !computersTurn && (
                  <span className={`ttt__hint ttt__hint--${turn}`}>{turn}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className={`gbtn ttt__again${outcome ? " gbtn--primary" : ""}`} onClick={rematch}>
          {outcome ? "Rematch" : "Start over"} <kbd>R</kbd>
        </button>
      </div>

      <dl className="ttt__score">
        <div className="ttt__score-item ttt__score-item--X">
          <dt>
            <b>X</b> {names.X}
          </dt>
          <dd>{tally.X}</dd>
        </div>
        <div className="ttt__score-item">
          <dt>Draws</dt>
          <dd>{tally.draws}</dd>
        </div>
        <div className="ttt__score-item ttt__score-item--O">
          <dt>
            <b>O</b> {names.O}
          </dt>
          <dd>{tally.O}</dd>
        </div>
      </dl>
      {opponent === "computer" && (
        <p className="ttt__record">
          {winsOnRecord === 0
            ? `No wins against ${level} yet.`
            : `${winsOnRecord} ${winsOnRecord === 1 ? "win" : "wins"} against ${level} so far.`}
        </p>
      )}
    </div>
  );
}

/** The line struck through three in a row, running a little past both ends. */
function WinStroke({ from, to }: { from: [number, number]; to: [number, number] }) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy);
  const extra = 34 / length;
  return (
    <path
      className="ttt__win"
      pathLength="1"
      d={`M${from[0] - dx * extra} ${from[1] - dy * extra}L${to[0] + dx * extra} ${to[1] + dy * extra}`}
    />
  );
}
