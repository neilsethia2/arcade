import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { nearby, useNearbyState } from "../../services/nearby";
import { NearbyBar, NearbyLobby, useLeaveNearbyOnExit, useLockstep } from "../nearby";
import { useKeys } from "../shared";
import { COLS, ROWS, chooseColumn, drop, isFull, landingRow, newGame, type C4State, type Disc, type Level } from "./engine";
import "./connect4.css";

/**
 * The Connect 4 screen: the upright frame with its grid of holes, discs
 * that fall down a column and bounce, and the winning four lit up. The
 * rules and the computer opponent live in engine.ts.
 */

type Opponent = "computer" | "human" | "nearby";

const OPPONENTS: Array<{ value: Opponent; label: string }> = [
  { value: "computer", label: "vs Computer" },
  { value: "human", label: "Two players" },
  { value: "nearby", label: "Nearby" },
];

type NearbyMove = { type: "drop"; col: number } | { type: "restart" };
const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

const CELL = 100;
const TOP = 100;
const WIDTH = COLS * CELL;
const HEIGHT = TOP + ROWS * CELL + 24;

/** Centre of a cell in the drawing. Row 0 is the bottom row. */
const centre = (row: number, col: number): [number, number] => [col * CELL + CELL / 2, TOP + (ROWS - 1 - row) * CELL + CELL / 2];

export function Connect4Game() {
  const profile = useCurrentProfile();
  const [opponent, setOpponent] = useState<Opponent>("computer");
  const [level, setLevel] = useState<Level>("medium");
  const [first, setFirst] = useState<Disc>(1);
  const [game, setGame] = useState<C4State>(() => newGame(1));
  const [hover, setHover] = useState<number | null>(null);
  const [tally, setTally] = useState({ 1: 0, 2: 0, draws: 0 });
  const [round, setRound] = useState(0);
  const [recorded, setRecorded] = useState(false);
  const [thinking, setThinking] = useState(false);

  const link = useNearbyState();
  useLeaveNearbyOnExit();
  const online = opponent === "nearby" && link.phase === "playing" && link.game === "connect4";
  const myDisc: Disc = link.mySeat === 0 ? 1 : 2;
  const seatName = (seat: number) => link.seats.find((x) => x.seat === seat)?.name ?? `Player ${seat + 1}`;
  const over = game.winner !== null || isFull(game);
  const computersTurn = opponent === "computer" && game.turn === 2 && !over;
  const theirTurn = online && game.turn !== myDisc && !over;
  const names: Record<Disc, string> =
    opponent === "computer" ? { 1: profile?.name ?? "You", 2: "Computer" } : online ? { 1: seatName(0), 2: seatName(1) } : { 1: "Red", 2: "Yellow" };

  const place = useCallback((col: number, as?: Disc) => {
    setGame((current) => {
      if (as !== undefined && current.turn !== as) return current;
      const next = drop(current, col);
      if (next === current) return current;
      if (current.moves === 0) countPlay("connect4");
      playSound("place");
      return next;
    });
  }, []);

  // The computer thinks off the main moment so the page can draw "thinking…", then moves after the disc has had time to fall.
  useEffect(() => {
    if (!computersTurn) return;
    setThinking(true);
    const timer = window.setTimeout(() => {
      const col = chooseColumn(game, level);
      setThinking(false);
      place(col);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [computersTurn, game, level, place]);

  // Record the result once.
  useEffect(() => {
    if (!over || recorded) return;
    setRecorded(true);
    if (game.winner) {
      setTally((current) => ({ ...current, [game.winner as Disc]: current[game.winner as Disc] + 1 }));
      if (opponent === "computer") {
        if (game.winner === 1) {
          addToTally("connect4", level);
          playSound("win");
        } else playSound("lose");
      } else if (opponent === "nearby") playSound(game.winner === myDisc ? "win" : "lose");
      else playSound("win");
    } else {
      setTally((current) => ({ ...current, draws: current.draws + 1 }));
      playSound("draw");
    }
  }, [game.winner, level, opponent, over, recorded, myDisc]);

  const restart = useCallback(
    (fresh = false) => {
      // Take turns going first.
      const starter: Disc = fresh ? 1 : first === 1 ? 2 : 1;
      setFirst(starter);
      setGame(newGame(starter));
      setRecorded(false);
      setRound((value) => value + 1);
      setThinking(false);
      if (fresh) setTally({ 1: 0, 2: 0, draws: 0 });
    },
    [first],
  );

  // Nearby: moves go through the host so both Macs drop the same discs.
  const act = useLockstep<NearbyMove>(online, (move, seat) => {
    if (move.type === "restart") restart();
    else place(move.col, seat === 0 ? 1 : 2);
  });
  useEffect(() => {
    if (!online) return;
    setFirst(1);
    setGame(newGame(1));
    setRecorded(false);
    setTally({ 1: 0, 2: 0, draws: 0 });
  }, [online, link.seed]);

  const playColumn = (col: number) => {
    if (computersTurn || theirTurn || over) return;
    if (online) act({ type: "drop", col });
    else place(col);
  };
  const again = () => (online ? act({ type: "restart" }) : restart());

  useKeys((event) => {
    if (event.repeat) return;
    if (/^[1-7]$/.test(event.key)) playColumn(Number(event.key) - 1);
    else if (event.key.toLowerCase() === "r" || ((event.key === " " || event.key === "Enter") && over)) again();
  });

  let status: string;
  if (game.winner)
    status =
      opponent === "computer"
        ? game.winner === 1
          ? "You win!"
          : "The computer wins."
        : online && game.winner === myDisc
          ? "You win!"
          : `${names[game.winner]} wins!`;
  else if (over) status = "It's a draw.";
  else if (computersTurn) status = thinking ? "Computer is thinking…" : "Computer's turn";
  else if (online) status = theirTurn ? `${names[game.turn]}'s turn` : "Your turn";
  else status = opponent === "computer" ? "Your turn" : `${names[game.turn]} to play`;

  const winning = new Set(game.line.map(([r, c]) => `${r},${c}`));
  const canPlay = !computersTurn && !theirTurn && !over;
  const previewRow = hover !== null && canPlay ? landingRow(game, hover) : -1;

  return (
    <div className="c4" data-phase={over ? "over" : "playing"}>
      <div className="c4__options">
        <Segmented
          label="Opponent"
          value={opponent}
          options={OPPONENTS}
          onChange={(value) => {
            if (opponent === "nearby") nearby.leave();
            setOpponent(value);
            setFirst(1);
            setGame(newGame(1));
            setRecorded(false);
            setTally({ 1: 0, 2: 0, draws: 0 });
          }}
        />
        {opponent === "computer" && (
          <Segmented
            label="Difficulty"
            value={level}
            options={LEVELS}
            onChange={(value) => {
              setLevel(value);
              setFirst(1);
              setGame(newGame(1));
              setRecorded(false);
              setTally({ 1: 0, 2: 0, draws: 0 });
            }}
          />
        )}
      </div>

      {opponent === "nearby" && !online && <NearbyLobby game="connect4" max={2} seatNames={["Red", "Yellow"]} />}
      {online && <NearbyBar state={link} seatNames={["Red", "Yellow"]} />}

      {(opponent !== "nearby" || online) && (
      <div className="c4__table">
        <div className={`c4__player c4__player--1${game.turn === 1 && !over ? " c4__player--turn" : ""}`}>
          <span className="c4__swatch c4__swatch--1" />
          <span className="c4__player-name">{names[1]}</span>
          <span className="c4__player-score">{tally[1]}</span>
        </div>

        <div className="c4__board-wrap">
          <p className={`c4__status${over ? " c4__status--done" : ""}`} role="status" aria-live="polite">
            {status}
          </p>
          <svg key={round} className="c4__board" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} onPointerLeave={() => setHover(null)}>
            <defs>
              <mask id="c4-holes">
                <rect x="0" y={TOP} width={WIDTH} height={ROWS * CELL} fill="white" />
                {Array.from({ length: ROWS * COLS }, (_, i) => {
                  const [cx, cy] = centre(Math.floor(i / COLS), i % COLS);
                  return <circle key={i} cx={cx} cy={cy} r={38} fill="black" />;
                })}
              </mask>
              <radialGradient id="c4-disc-1" cx="40%" cy="35%" r="70%">
                <stop offset="0" stopColor="var(--c4-1-light)" />
                <stop offset="1" stopColor="var(--c4-1)" />
              </radialGradient>
              <radialGradient id="c4-disc-2" cx="40%" cy="35%" r="70%">
                <stop offset="0" stopColor="var(--c4-2-light)" />
                <stop offset="1" stopColor="var(--c4-2)" />
              </radialGradient>
              <linearGradient id="c4-frame" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--c4-frame-light)" />
                <stop offset="1" stopColor="var(--c4-frame)" />
              </linearGradient>
            </defs>

            {/* The preview disc above the column under the pointer. */}
            {hover !== null && canPlay && previewRow >= 0 && (
              <g transform={`translate(${hover * CELL + CELL / 2} ${TOP / 2})`}>
                <g className="c4__preview">
                  <circle r={38} fill={`url(#c4-disc-${game.turn})`} />
                </g>
              </g>
            )}

            {/* Discs sit behind the frame, as in the real thing. */}
            {game.cells.map((line, row) =>
              line.map((cell, col) => {
                if (cell === 0) return null;
                const [cx, cy] = centre(row, col);
                const fallFrom = -(cy - TOP / 2);
                const isLast = game.last?.[0] === row && game.last?.[1] === col;
                return (
                  <g
                    key={`${row}-${col}`}
                    className={`c4__disc${isLast ? " c4__disc--last" : ""}${winning.has(`${row},${col}`) ? " c4__disc--win" : ""}`}
                    style={{ "--fall": `${fallFrom}px`, "--fall-time": `${0.25 + (ROWS - row) * 0.045}s` } as CSSProperties}
                  >
                    <g transform={`translate(${cx} ${cy})`}>
                      <circle r={39} fill={`url(#c4-disc-${cell})`} />
                      <circle r={29} fill="none" className={`c4__disc-ring c4__disc-ring--${cell}`} />
                      {winning.has(`${row},${col}`) && <circle r={44} className="c4__win-ring" />}
                    </g>
                  </g>
                );
              }),
            )}

            {/* The frame with holes, and its feet. */}
            <rect x="0" y={TOP} width={WIDTH} height={ROWS * CELL} rx="18" fill="url(#c4-frame)" mask="url(#c4-holes)" className="c4__frame" />
            {Array.from({ length: ROWS * COLS }, (_, i) => {
              const [cx, cy] = centre(Math.floor(i / COLS), i % COLS);
              return <circle key={`rim-${i}`} cx={cx} cy={cy} r={38} className="c4__rim" />;
            })}
            <path d={`M-10 ${HEIGHT}L30 ${TOP + ROWS * CELL - 10}L70 ${HEIGHT}Z`} className="c4__foot" />
            <path d={`M${WIDTH - 70} ${HEIGHT}L${WIDTH - 30} ${TOP + ROWS * CELL - 10}L${WIDTH + 10} ${HEIGHT}Z`} className="c4__foot" />

            {/* Columns to click. */}
            {canPlay &&
              Array.from({ length: COLS }, (_, col) => (
                <rect
                  key={`col-${col}`}
                  className="c4__column"
                  x={col * CELL}
                  y="0"
                  width={CELL}
                  height={TOP + ROWS * CELL}
                  onPointerEnter={() => setHover(col)}
                  onClick={() => playColumn(col)}
                  role="button"
                  aria-label={`Drop in column ${col + 1}`}
                />
              ))}
          </svg>
          <button type="button" className={`gbtn c4__again${over ? " gbtn--primary" : ""}`} onClick={again}>
            {over ? "Play again" : "Start over"} <kbd>R</kbd>
          </button>
        </div>

        <div className={`c4__player c4__player--2${game.turn === 2 && !over ? " c4__player--turn" : ""}`}>
          <span className="c4__swatch c4__swatch--2" />
          <span className="c4__player-name">{names[2]}</span>
          <span className="c4__player-score">{tally[2]}</span>
        </div>
      </div>
      )}

      <p className="c4__record">
        {tally.draws > 0 ? `${tally.draws} ${tally.draws === 1 ? "draw" : "draws"}. ` : ""}
        {opponent === "computer" ? `${myBest("connect4", level) ?? 0} wins against ${level} so far. ` : ""}
        Press 1 to 7 to drop in a column.
      </p>
    </div>
  );
}
