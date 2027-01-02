import { useCallback, useEffect, useRef, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest, submitScore } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { nearby, useNearbyState } from "../../services/nearby";
import { NearbyBar, NearbyLobby, useLeaveNearbyOnExit, useLockstep } from "../nearby";
import { useKeys } from "../shared";
import { Predictor, computerMove, judge, winsNeeded, type Level, type MatchLength, type Move, type Result } from "./engine";
import "./rps.css";

/**
 * The Rock Paper Scissors screen: two hands facing each other, a
 * "rock, paper, scissors, shoot!" count with the hands shaking, then the
 * reveal. Against the computer, or two players on one keyboard with their
 * picks kept hidden until both have chosen.
 */

type Opponent = "computer" | "human" | "nearby";
type NearbyMove = { type: "pick"; move: Move } | { type: "reset" };
type Phase = "choosing" | "counting" | "shown" | "matchOver";

const HAND: Record<Move, string> = { rock: "✊", paper: "✋", scissors: "✌️" };
const NAME: Record<Move, string> = { rock: "Rock", paper: "Paper", scissors: "Scissors" };
const COUNT_WORDS = ["Rock…", "Paper…", "Scissors…", "Shoot!"];
const COUNT_MS = 330;

const OPPONENTS: Array<{ value: Opponent; label: string }> = [
  { value: "computer", label: "vs Computer" },
  { value: "human", label: "Two players" },
  { value: "nearby", label: "Nearby" },
];
const LEVELS: Array<{ value: Level; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "hard", label: "Hard" },
];
const LENGTHS: Array<{ value: string; label: string }> = [
  { value: "3", label: "Best of 3" },
  { value: "5", label: "Best of 5" },
  { value: "7", label: "Best of 7" },
  { value: "0", label: "Endless" },
];

const P1_KEYS: Record<string, Move> = { a: "rock", s: "paper", d: "scissors" };
const P2_KEYS: Record<string, Move> = { j: "rock", k: "paper", l: "scissors" };
const SOLO_KEYS: Record<string, Move> = { "1": "rock", "2": "paper", "3": "scissors", r: "rock", p: "paper", s: "scissors" };

export function RpsGame() {
  const profile = useCurrentProfile();
  const [opponent, setOpponent] = useState<Opponent>("computer");
  const [level, setLevel] = useState<Level>("hard");
  const [length, setLength] = useState<MatchLength>(5);
  const [phase, setPhase] = useState<Phase>("choosing");
  const [count, setCount] = useState(0);
  const [picks, setPicks] = useState<{ a: Move | null; b: Move | null }>({ a: null, b: null });
  const [score, setScore] = useState({ a: 0, b: 0, draws: 0 });
  const [last, setLast] = useState<{ a: Move; b: Move; result: Result; guess: Move | null } | null>(null);
  const [streak, setStreak] = useState(0);
  const predictor = useRef(new Predictor());
  const started = useRef(false);

  const link = useNearbyState();
  useLeaveNearbyOnExit();
  const online = opponent === "nearby" && link.phase === "playing" && link.game === "rps";
  const mySide: "a" | "b" = link.mySeat === 0 ? "a" : "b";
  const seatName = (seat: number) => link.seats.find((x) => x.seat === seat)?.name ?? `Player ${seat + 1}`;
  /** Two people playing each other, on one keyboard or on two Macs. */
  const versus = opponent === "human" || online;
  const names =
    opponent === "computer"
      ? { a: profile?.name ?? "You", b: "Computer" }
      : online
        ? { a: `${seatName(0)}${mySide === "a" ? " (you)" : ""}`, b: `${seatName(1)}${mySide === "b" ? " (you)" : ""}` }
        : { a: "Player 1", b: "Player 2" };
  const needed = winsNeeded(length);

  const reset = useCallback(() => {
    setPhase("choosing");
    setPicks({ a: null, b: null });
    setScore({ a: 0, b: 0, draws: 0 });
    setLast(null);
    setStreak(0);
    predictor.current = new Predictor();
    started.current = false;
  }, []);

  /** Both moves are in: count down with the hands shaking, then reveal. */
  const play = useCallback(
    (a: Move, b: Move, guess: Move | null) => {
      if (!started.current) {
        started.current = true;
        countPlay("rps");
      }
      setPhase("counting");
      setCount(0);
      playSound("tap");
      COUNT_WORDS.forEach((_, index) => {
        if (index === 0) return;
        window.setTimeout(() => {
          setCount(index);
          playSound(index === COUNT_WORDS.length - 1 ? "place" : "tap");
        }, index * COUNT_MS);
      });
      window.setTimeout(() => {
        const result = judge(a, b);
        if (opponent === "computer") predictor.current.learn({ a, b, result });
        setLast({ a, b, result, guess });
        setPicks({ a: null, b: null });
        setScore((current) => {
          const next = {
            a: current.a + (result === "win" ? 1 : 0),
            b: current.b + (result === "lose" ? 1 : 0),
            draws: current.draws + (result === "draw" ? 1 : 0),
          };
          const over = next.a >= needed || next.b >= needed;
          setPhase(over ? "matchOver" : "shown");
          if (over) {
            const youWon = next.a >= needed;
            if (opponent === "computer" && youWon) addToTally("rps", level);
            playSound(opponent === "human" || (online ? youWon === (mySide === "a") : youWon) ? "win" : "lose");
          } else {
            playSound(result === "win" ? "claim" : result === "lose" ? "lose" : "draw");
          }
          return next;
        });
        if (opponent === "computer") {
          setStreak((current) => {
            const next = result === "win" ? current + 1 : result === "lose" ? 0 : current;
            if (level === "hard" && next > current) submitScore("rps", "streak", next);
            return next;
          });
        }
      }, COUNT_WORDS.length * COUNT_MS);
    },
    [level, needed, opponent, online, mySide],
  );

  const choose = useCallback(
    (side: "a" | "b", move: Move) => {
      if (phase === "counting") return;
      if (phase === "matchOver") return;
      if (opponent === "computer") {
        if (side !== "a") return;
        const { move: theirs, guess } = computerMove(level, predictor.current);
        play(move, theirs, guess);
        return;
      }
      setPicks((current) => {
        const next = { ...current, [side]: move };
        playSound("tap");
        if (next.a && next.b) window.setTimeout(() => play(next.a!, next.b!, null), 120);
        return next;
      });
      if (phase === "shown") setPhase("choosing");
    },
    [level, opponent, phase, play],
  );

  // Nearby: each Mac picks for its own player; picks go through the host and stay hidden until both are in.
  const act = useLockstep<NearbyMove>(online, (move, seat) => {
    if (move.type === "reset") reset();
    else choose(seat === 0 ? "a" : "b", move.move);
  });
  useEffect(() => {
    if (!online) return;
    const chosen = Number(link.options.length);
    if ([0, 3, 5, 7].includes(chosen)) setLength(chosen as MatchLength);
    reset();
  }, [online, link.seed, link.options.length, reset]);
  const pickMine = (move: Move) => {
    if (online) {
      if (phase !== "counting" && phase !== "matchOver" && !picks[mySide]) act({ type: "pick", move });
    } else choose("a", move);
  };
  const newMatch = () => (online ? act({ type: "reset" }) : reset());

  useKeys((event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (phase === "matchOver") {
      if (key === " " || key === "enter") newMatch();
      return;
    }
    if (online) {
      const move = SOLO_KEYS[key];
      if (move) pickMine(move);
      return;
    }
    if (opponent === "computer") {
      const move = SOLO_KEYS[key];
      if (move) choose("a", move);
      return;
    }
    if (P1_KEYS[key]) choose("a", P1_KEYS[key]);
    if (P2_KEYS[key]) choose("b", P2_KEYS[key]);
  });

  // Changing the opponent, level or match length starts a new match.
  useEffect(() => {
    reset();
  }, [opponent, level, length, reset]);

  const counting = phase === "counting";
  const shownA = counting ? "rock" : last?.a ?? "rock";
  const shownB = counting ? "rock" : last?.b ?? "rock";
  const revealed = !counting && last !== null;

  let headline: string;
  if (phase === "matchOver") {
    const aWon = score.a >= needed;
    headline =
      opponent === "computer"
        ? aWon
          ? "You win the match!"
          : "The computer wins the match."
        : online
          ? aWon === (mySide === "a")
            ? "You win the match!"
            : `${seatName(aWon ? 0 : 1)} wins the match.`
          : `${aWon ? names.a : names.b} wins the match!`;
  } else if (counting) {
    headline = COUNT_WORDS[count];
  } else if (last) {
    if (last.result === "draw") {
      headline = `Both ${NAME[last.a].toLowerCase()}. A draw.`;
    } else {
      const winning = last.result === "win" ? last.a : last.b;
      const losing = last.result === "win" ? last.b : last.a;
      const who =
        opponent === "computer"
          ? last.result === "win"
            ? "You win"
            : "The computer wins"
          : online
            ? (last.result === "win") === (mySide === "a")
              ? "You win"
              : `${seatName(last.result === "win" ? 0 : 1)} wins`
            : `${last.result === "win" ? names.a : names.b} wins`;
      headline = `${NAME[winning]} beats ${NAME[losing].toLowerCase()}. ${who} the round.`;
    }
  } else if (online) {
    headline = picks[mySide] ? `You picked ${NAME[picks[mySide]!].toLowerCase()}. Waiting…` : "Pick your move.";
  } else {
    headline = opponent === "computer" ? "Pick your move." : "Both players pick in secret.";
  }

  const bestStreak = myBest("rps", "streak") ?? 0;

  return (
    <div className="rps" data-phase={phase}>
      <div className="rps__options">
        <Segmented
          label="Opponent"
          value={opponent}
          options={OPPONENTS}
          onChange={(value) => {
            if (opponent === "nearby") nearby.leave();
            setOpponent(value);
          }}
        />
        {opponent === "computer" && <Segmented label="Difficulty" value={level} options={LEVELS} onChange={setLevel} />}
        {opponent !== "nearby" && (
          <Segmented label="Match" value={String(length)} options={LENGTHS} onChange={(value) => setLength(Number(value) as MatchLength)} />
        )}
      </div>

      {opponent === "nearby" && !online && (
        <NearbyLobby
          game="rps"
          max={2}
          settings={<Segmented label="Match" value={String(length)} options={LENGTHS} onChange={(value) => setLength(Number(value) as MatchLength)} />}
          options={() => ({ length })}
        />
      )}
      {online && <NearbyBar state={link} />}

      {(opponent !== "nearby" || online) && (
      <div className="rps__stage">
        <div className="rps__score">
          <div className="rps__side">
            <span className="rps__name">{names.a}</span>
            <span className="rps__points">{score.a}</span>
          </div>
          <div className="rps__middle">
            <span className="rps__target">{length === 0 ? "Endless" : `First to ${needed}`}</span>
            <span className="rps__draws">{score.draws} {score.draws === 1 ? "draw" : "draws"}</span>
          </div>
          <div className="rps__side rps__side--right">
            <span className="rps__points">{score.b}</span>
            <span className="rps__name">{names.b}</span>
          </div>
        </div>

        <div className="rps__hands">
          <div
            key={`a-${counting}-${score.a + score.b + score.draws}`}
            className={`rps__hand rps__hand--left${counting ? " rps__hand--shaking" : ""}${revealed && last?.result === "win" ? " rps__hand--winner" : ""}${revealed && last?.result === "lose" ? " rps__hand--loser" : ""}`}
          >
            <span className="rps__glyph">{HAND[shownA]}</span>
            {versus && picks.a && !counting && <span className="rps__ready">Ready</span>}
          </div>
          <div className={`rps__headline${counting ? " rps__headline--count" : ""}`} role="status" aria-live="polite" key={headline}>
            {headline}
          </div>
          <div
            key={`b-${counting}-${score.a + score.b + score.draws}`}
            className={`rps__hand rps__hand--right${counting ? " rps__hand--shaking" : ""}${revealed && last?.result === "lose" ? " rps__hand--winner" : ""}${revealed && last?.result === "win" ? " rps__hand--loser" : ""}`}
          >
            <span className="rps__glyph">{HAND[shownB]}</span>
            {versus && picks.b && !counting && <span className="rps__ready">Ready</span>}
          </div>
        </div>

        {opponent === "computer" && revealed && last?.guess && level === "hard" && (
          <p className="rps__guess">
            The computer guessed you'd play {NAME[last.guess].toLowerCase()}
            {last.guess === last.a ? ", and it was right." : ", and it was wrong."}
          </p>
        )}

        {phase === "matchOver" ? (
          <div className="rps__buttons">
            <button type="button" className="gbtn gbtn--primary" onClick={newMatch}>
              New match <kbd>Space</kbd>
            </button>
          </div>
        ) : opponent === "computer" || online ? (
          <div className="rps__buttons">
            {(["rock", "paper", "scissors"] as Move[]).map((move, index) => (
              <button key={move} type="button" className="rps__pick" disabled={counting || (online && !!picks[mySide])} onClick={() => pickMine(move)}>
                <span className="rps__pick-glyph">{HAND[move]}</span>
                <span className="rps__pick-name">
                  {NAME[move]} <kbd>{index + 1}</kbd>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="rps__two">
            <p className="rps__keys">
              <b>Player 1:</b> <kbd>A</kbd> rock · <kbd>S</kbd> paper · <kbd>D</kbd> scissors
            </p>
            <p className="rps__keys">
              <b>Player 2:</b> <kbd>J</kbd> rock · <kbd>K</kbd> paper · <kbd>L</kbd> scissors
            </p>
          </div>
        )}
      </div>
      )}

      {opponent === "computer" && (
        <p className="rps__record">
          {level === "hard"
            ? `Hard learns how you play. Best winning run against it: ${bestStreak} ${bestStreak === 1 ? "round" : "rounds"}${streak > 0 ? ` (now ${streak})` : ""}.`
            : "Easy picks completely at random."}
        </p>
      )}
    </div>
  );
}
