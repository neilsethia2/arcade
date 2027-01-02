import { useCallback, useEffect, useMemo, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { nearby, useNearbyState } from "../../services/nearby";
import { NearbyBar, NearbyLobby, useLeaveNearbyOnExit, useLockstep } from "../nearby";
import { useKeys } from "../shared";
import {
  chooseLine,
  freeLines,
  lineGeometry,
  newGame,
  outcomeOf,
  play,
  type DotsState,
  type Level,
  type Player,
} from "./engine";
import "./dots.css";

/**
 * The Dots and Boxes screen: a page of squared paper, dots in pen, lines
 * drawn as you play and initials written in the boxes you win. The rules
 * and the computer opponent live in engine.ts. Against the computer, the
 * player is always player 1 (blue) and the computer player 2 (red).
 */

type Opponent = "computer" | "human" | "nearby";
type NearbyMove = { type: "line"; line: number } | { type: "restart" };

const SIZES = [
  { value: "3", label: "3 × 3" },
  { value: "5", label: "5 × 5" },
  { value: "7", label: "7 × 7" },
];

const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

const OPPONENTS: Array<{ value: Opponent; label: string }> = [
  { value: "computer", label: "vs Computer" },
  { value: "human", label: "Two players" },
  { value: "nearby", label: "Nearby" },
];

/** Space between dots in the drawing. */
const GAP = 60;
const MARGIN = 22;

/** Tiny fixed wobbles so the pen lines look hand drawn. */
function wobble(line: number): number {
  return ((line * 37) % 7) - 3;
}

export function DotsGame() {
  const profile = useCurrentProfile();
  const [opponent, setOpponent] = useState<Opponent>("computer");
  const [level, setLevel] = useState<Level>("medium");
  const [size, setSize] = useState(5);
  const [first, setFirst] = useState<Player>(1);
  const [game, setGame] = useState<DotsState>(() => newGame(5, 5, 1));
  const [round, setRound] = useState(1);
  const [hover, setHover] = useState<number | null>(null);
  const [tallied, setTallied] = useState(false);
  const [winsOnRecord, setWinsOnRecord] = useState(() => myBest("dots", "medium") ?? 0);

  const link = useNearbyState();
  useLeaveNearbyOnExit();
  const online = opponent === "nearby" && link.phase === "playing" && link.game === "dots";
  const me: Player = link.mySeat === 0 ? 1 : 2;
  const outcome = outcomeOf(game);
  const computersTurn = opponent === "computer" && game.turn === 2 && outcome === null;
  const theirTurn = online && game.turn !== me && outcome === null;

  const seatNames = link.seats.map((x) => x.name).join("|");
  const names = useMemo<Record<Player, string>>(() => {
    if (opponent === "computer") return { 1: profile?.name ?? "You", 2: "Computer" };
    if (online) {
      const [a = "Blue", b = "Red"] = seatNames.split("|");
      return { 1: a, 2: b };
    }
    return { 1: "Blue", 2: "Red" };
  }, [opponent, profile?.name, online, seatNames]);
  const initials: Record<Player, string> = {
    1: (names[1][0] ?? "B").toUpperCase(),
    2: opponent === "computer" ? "C" : names[2][0].toUpperCase(),
  };

  const draw = useCallback(
    (line: number, as?: Player) => {
      setGame((current) => {
        if (current.lines[line] !== 0 || outcomeOf(current)) return current;
        if (as !== undefined && current.turn !== as) return current;
        if (current.lines.every((owner) => owner === 0)) countPlay("dots");
        const next = play(current, line);
        const claimed = next.scores[0] + next.scores[1] - current.scores[0] - current.scores[1];
        playSound(claimed > 0 ? "claim" : "pen");
        return next;
      });
    },
    [],
  );

  // The computer takes its turn after a short pause, quicker when it is taking boxes in a row.
  useEffect(() => {
    if (!computersTurn) return;
    const chaining = game.last !== null && game.lines[game.last] === 2;
    const timer = window.setTimeout(() => draw(chooseLine(game, level)), chaining ? 320 : 560);
    return () => window.clearTimeout(timer);
  }, [computersTurn, draw, game, level]);

  // Record a win against the computer once, and play the ending sound.
  useEffect(() => {
    if (!outcome || tallied) return;
    setTallied(true);
    if (opponent === "computer") {
      if (outcome.kind === "win" && outcome.winner === 1) {
        addToTally("dots", level);
        setWinsOnRecord(myBest("dots", level) ?? 0);
        playSound("win");
      } else if (outcome.kind === "win") playSound("lose");
      else playSound("draw");
    } else if (opponent === "nearby") {
      playSound(outcome.kind === "draw" ? "draw" : outcome.winner === me ? "win" : "lose");
    } else {
      playSound(outcome.kind === "draw" ? "draw" : "win");
    }
  }, [level, opponent, outcome, tallied, me]);

  const restart = useCallback(
    (nextSize = size, nextLevel = level, alternate = true) => {
      // Take turns going first from one game to the next.
      const starter: Player = alternate && outcome ? (first === 1 ? 2 : 1) : 1;
      setFirst(starter);
      setGame(newGame(nextSize, nextSize, starter));
      setRound((value) => value + 1);
      setTallied(false);
      setHover(null);
      setWinsOnRecord(myBest("dots", nextLevel) ?? 0);
      playSound("tap");
    },
    [first, level, outcome, size],
  );

  // Nearby: every line goes through the host so both Macs draw the same ones. The host's board size is used.
  const act = useLockstep<NearbyMove>(online, (move, seat) => {
    if (move.type === "restart") restart();
    else draw(move.line, seat === 0 ? 1 : 2);
  });
  useEffect(() => {
    if (!online) return;
    const chosen = Number(link.options.size) || 5;
    setSize(chosen);
    restart(chosen, level, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, link.seed]);
  const drawLine = (line: number) => {
    if (theirTurn) return;
    if (online) act({ type: "line", line });
    else draw(line);
  };
  const again = () => (online ? act({ type: "restart" }) : restart());

  useKeys((event) => {
    if (!event.repeat && event.key.toLowerCase() === "r") again();
  });

  const width = game.cols * GAP + MARGIN * 2;
  const height = game.rows * GAP + MARGIN * 2;
  const point = (col: number, row: number): [number, number] => [MARGIN + col * GAP, MARGIN + row * GAP];

  const lineEnds = (line: number): [number, number, number, number] => {
    const g = lineGeometry(game, line);
    const [x1, y1] = point(g.col, g.row);
    const [x2, y2] = g.horizontal ? point(g.col + 1, g.row) : point(g.col, g.row + 1);
    return [x1, y1, x2, y2];
  };

  /** A slightly curved pen stroke between two dots. */
  const strokePath = (line: number): string => {
    const [x1, y1, x2, y2] = lineEnds(line);
    const bend = wobble(line) * 0.7;
    const mx = (x1 + x2) / 2 + (y1 === y2 ? 0 : bend);
    const my = (y1 + y2) / 2 + (y1 === y2 ? bend : 0);
    const inset = 4;
    const sx = x1 + (x2 > x1 ? inset : 0);
    const sy = y1 + (y2 > y1 ? inset : 0);
    const ex = x2 - (x2 > x1 ? inset : 0);
    const ey = y2 - (y2 > y1 ? inset : 0);
    return `M${sx} ${sy}Q${mx} ${my} ${ex} ${ey}`;
  };

  let status: string;
  if (outcome?.kind === "draw") status = "It's a draw.";
  else if (outcome?.kind === "win") {
    status =
      opponent === "computer" ? (outcome.winner === 1 ? "You win!" : "The computer wins.") : `${names[outcome.winner]} wins!`;
    if (online) status = outcome.winner === me ? "You win!" : `${names[outcome.winner]} wins.`;
  } else if (opponent === "computer") status = game.turn === 1 ? "Your turn" : "Computer is thinking…";
  else if (online) status = theirTurn ? `${names[game.turn]}'s turn` : "Your turn";
  else status = `${names[game.turn]} to play`;

  const canPlay = !computersTurn && !theirTurn && outcome === null;
  const free = new Set(freeLines(game));

  return (
    <div className="dots" data-phase={outcome ? "over" : "playing"}>
      <div className="dots__options">
        <Segmented
          label="Opponent"
          value={opponent}
          options={OPPONENTS}
          onChange={(value) => {
            if (opponent === "nearby") nearby.leave();
            setOpponent(value);
            restart(size, level, false);
          }}
        />
        {opponent === "computer" && (
          <Segmented
            label="Difficulty"
            value={level}
            options={LEVELS}
            onChange={(value) => {
              setLevel(value);
              restart(size, value, false);
            }}
          />
        )}
        {opponent !== "nearby" && (
        <Segmented
          label="Board size"
          value={String(size)}
          options={SIZES}
          onChange={(value) => {
            setSize(Number(value));
            restart(Number(value), level, false);
          }}
        />
        )}
      </div>

      {opponent === "nearby" && !online && (
        <NearbyLobby
          game="dots"
          max={2}
          seatNames={["Blue", "Red"]}
          settings={<Segmented label="Board size" value={String(size)} options={SIZES} onChange={(value) => setSize(Number(value))} />}
          options={() => ({ size })}
        />
      )}
      {online && <NearbyBar state={link} seatNames={["Blue", "Red"]} />}

      {(opponent !== "nearby" || online) && (
      <div className="dots__sheet">
        <div className="dots__header">
          <span className={`dots__player dots__player--1${game.turn === 1 && !outcome ? " dots__player--turn" : ""}`}>
            {names[1]} <b>{game.scores[0]}</b>
          </span>
          <span className={`dots__status${outcome ? " dots__status--done" : ""}`} role="status" aria-live="polite">
            {status}
          </span>
          <span className={`dots__player dots__player--2${game.turn === 2 && !outcome ? " dots__player--turn" : ""}`}>
            <b>{game.scores[1]}</b> {names[2]}
          </span>
        </div>

        <svg
          key={round}
          className="dots__board"
          viewBox={`0 0 ${width} ${height}`}
          style={{ aspectRatio: `${width} / ${height}` }}
          onPointerLeave={() => setHover(null)}
        >
          {/* Claimed boxes: a light wash and the owner's initial. */}
          {game.boxes.map((owner, box) => {
            if (owner === 0) return null;
            const col = box % game.cols;
            const row = Math.floor(box / game.cols);
            const [x, y] = point(col, row);
            return (
              <g key={`box-${box}`} className={`dots__box dots__box--${owner}`}>
                <rect x={x + 5} y={y + 5} width={GAP - 10} height={GAP - 10} rx={4} />
                <text x={x + GAP / 2} y={y + GAP / 2 + 2} transform={`rotate(${wobble(box)} ${x + GAP / 2} ${y + GAP / 2})`}>
                  {initials[owner]}
                </text>
              </g>
            );
          })}

          {/* Drawn lines. */}
          {game.lines.map((owner, line) =>
            owner === 0 ? null : (
              <path
                key={`line-${line}`}
                className={`dots__line dots__line--${owner}${game.last === line ? " dots__line--last" : ""}`}
                pathLength={1}
                d={strokePath(line)}
              />
            ),
          )}

          {/* A faint preview of the line under the pointer. */}
          {hover !== null && canPlay && free.has(hover) && (
            <path className={`dots__line dots__line--preview dots__line--${game.turn}`} d={strokePath(hover)} />
          )}

          {/* Dots. */}
          {Array.from({ length: (game.rows + 1) * (game.cols + 1) }, (_, index) => {
            const col = index % (game.cols + 1);
            const row = Math.floor(index / (game.cols + 1));
            const [x, y] = point(col, row);
            return <circle key={`dot-${index}`} className="dots__dot" cx={x} cy={y} r={4.2} />;
          })}

          {/* Wide invisible targets so lines are easy to click. */}
          {canPlay &&
            [...free].map((line) => {
              const [x1, y1, , y2] = lineEnds(line);
              const horizontal = y1 === y2;
              const thick = GAP * 0.5;
              return (
                <rect
                  key={`hit-${line}`}
                  className="dots__hit"
                  x={horizontal ? x1 + 6 : x1 - thick / 2}
                  y={horizontal ? y1 - thick / 2 : y1 + 6}
                  width={horizontal ? GAP - 12 : thick}
                  height={horizontal ? thick : GAP - 12}
                  role="button"
                  aria-label={`Draw the ${horizontal ? "line across" : "line down"} at dot ${lineGeometry(game, line).col + 1}, ${lineGeometry(game, line).row + 1}`}
                  onPointerEnter={() => setHover(line)}
                  onClick={() => drawLine(line)}
                />
              );
            })}
        </svg>

        <button type="button" className={`gbtn dots__again${outcome ? " gbtn--primary" : ""}`} onClick={again}>
          {outcome ? "Play again" : "Start over"} <kbd>R</kbd>
        </button>
      </div>
      )}

      {opponent === "computer" && (
        <p className="dots__record">
          {winsOnRecord === 0
            ? `No wins against ${level} yet.`
            : `${winsOnRecord} ${winsOnRecord === 1 ? "win" : "wins"} against ${level} so far.`}
        </p>
      )}
    </div>
  );
}

