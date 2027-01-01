import { useCallback, useEffect, useRef, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest, submitScore } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { Chip, PlayingCard, chipsFor } from "../blackjack/PlayingCard";
import "../blackjack/blackjack.css";
import { Overlay, useEscape, useKeys } from "../shared";
import {
  HAND_NAMES,
  act,
  chooseAction,
  gameWinner,
  newPoker,
  potSize,
  raiseRange,
  rankHand,
  startHand,
  toCall,
  type Action,
  type PokerState,
} from "./engine";
import "./poker.css";

/**
 * Texas Hold'em against computer players round an oval felt table. Your
 * cards are at the bottom; the buttons under them fold, check or call, and
 * bet or raise (with a slider and quick sizes). Each computer player has its
 * own style: some play tight, some loose, some bluff.
 */

type Phase = "setup" | "playing" | "over";
const OPPONENT_CHOICES = [
  { value: "2", label: "3 players" },
  { value: "4", label: "5 players" },
  { value: "5", label: "6 players" },
];

/** Where each seat sits round the oval, as percentages of the table, starting with you at the bottom. */
const SEAT_SPOTS: Record<number, Array<[number, number]>> = {
  3: [[50, 92], [10, 32], [90, 32]],
  5: [[50, 92], [8, 60], [22, 10], [78, 10], [92, 60]],
  6: [[50, 92], [8, 66], [12, 18], [50, 4], [88, 18], [92, 66]],
};

export function PokerGame() {
  const profile = useCurrentProfile();
  const [opponents, setOpponents] = useState(4);
  const [phase, setPhase] = useState<Phase>("setup");
  const [, redraw] = useState(0);
  const [raiseTo, setRaiseTo] = useState(0);
  const [result, setResult] = useState<{ won: boolean; hands: number; best: boolean } | null>(null);
  const state = useRef<PokerState | null>(null);
  const timer = useRef(0);
  const refresh = () => redraw((n) => n + 1);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const nextHand = useCallback(() => {
    const game = state.current;
    if (!game) return;
    const winner = gameWinner(game);
    if (winner !== null) {
      const won = winner === 0;
      if (won) addToTally("poker", "wins");
      const best = won ? submitScore("poker", "fastest", game.handNumber) : false;
      playSound(won ? "win" : "lose");
      setResult({ won, hands: game.handNumber, best });
      setPhase("over");
      return;
    }
    startHand(game);
    playSound("card");
    refresh();
  }, []);

  const begin = useCallback(() => {
    state.current = newPoker(opponents, profile?.name ?? "You");
    setResult(null);
    setPhase("playing");
    countPlay("poker");
    nextHand();
  }, [opponents, profile, nextHand]);

  // The computer players take their turns one at a time, with a short pause so you can follow.
  useEffect(() => {
    const game = state.current;
    if (phase !== "playing" || !game) return;
    window.clearTimeout(timer.current);
    if (game.handOver) {
      if (game.winners.length) playSound(game.winners.some((w) => w.seat === 0) ? "claim" : "chip");
      timer.current = window.setTimeout(nextHand, game.shown ? 3600 : 1800);
      return;
    }
    const seat = game.seats[game.toAct];
    if (seat.human) {
      const range = raiseRange(game);
      if (range) setRaiseTo(Math.min(range.max, Math.max(range.min, range.min)));
      return;
    }
    timer.current = window.setTimeout(() => {
      const before = game.board.length;
      act(game, chooseAction(game));
      playSound(game.seats.some((s) => s.lastAction.startsWith("Raise") || s.lastAction.startsWith("Bet")) ? "chip" : "tap");
      if (game.board.length !== before) playSound("card");
      refresh();
    }, 650 + Math.random() * 450);
  });

  const yourTurn = phase === "playing" && state.current && !state.current.handOver && state.current.seats[state.current.toAct].human;

  const play = useCallback((action: Action) => {
    const game = state.current;
    if (!game || game.handOver || !game.seats[game.toAct].human) return;
    const before = game.board.length;
    act(game, action);
    playSound(action.kind === "fold" ? "tap" : action.kind === "check" ? "tap" : "chip");
    if (game.board.length !== before) playSound("card");
    refresh();
  }, []);

  useEscape(useCallback(() => false, []));
  useKeys((event) => {
    if (event.repeat) return;
    if (phase !== "playing") {
      if (event.key === "Enter" || event.key === " ") begin();
      return;
    }
    if (!yourTurn || !state.current) return;
    const key = event.key.toLowerCase();
    if (key === "f") play({ kind: "fold" });
    else if (key === "c" || key === " ") play({ kind: toCall(state.current) > 0 ? "call" : "check" });
    else if (key === "r") play({ kind: "raise", to: raiseTo });
    else if (key === "a") play({ kind: "allin" });
  });

  const game = state.current;

  if (phase === "setup" || !game) {
    return (
      <div className="poker poker--setup">
        <div className="poker__setup">
          <h2 className="poker__heading">Texas Hold'em</h2>
          <p className="poker__lead">No-limit Hold'em against computer players. Everyone starts with 1,000 chips; the blinds rise every eight hands. Win every chip at the table.</p>
          <Segmented label="Table size" value={String(opponents)} options={OPPONENT_CHOICES} onChange={(value) => setOpponents(Number(value))} />
          <button type="button" className="gbtn gbtn--primary poker__start" onClick={begin}>
            Sit down <kbd>Enter</kbd>
          </button>
          <p className="poker__note">Tables won: {myBest("poker", "wins") ?? 0}</p>
        </div>
        <HandChart />
      </div>
    );
  }

  const you = game.seats[0];
  const owed = toCall(game, 0);
  const range = yourTurn ? raiseRange(game) : null;
  const pot = potSize(game);
  const spots = SEAT_SPOTS[game.seats.length] ?? SEAT_SPOTS[5];
  const yourHand = you.cards.length === 2 && game.board.length >= 3 ? rankHand([...you.cards, ...game.board]).name : "";
  const winnerSeats = new Set(game.winners.map((w) => w.seat));
  const quick = (fraction: number) => (range ? Math.max(range.min, Math.min(range.max, game.currentBet + Math.round((pot * fraction) / 5) * 5)) : 0);

  return (
    <div className="poker">
      <div className="poker__table">
        <div className="poker__felt">
          <div className="poker__centre">
            <div className="poker__board">
              {[0, 1, 2, 3, 4].map((i) => (game.board[i] ? <PlayingCard key={game.board[i].id} card={game.board[i]} /> : <div key={`slot-${i}`} className="poker__slot" />))}
            </div>
            <div className="poker__pot">
              <span className="poker__pot-chips">
                {chipsFor(pot)
                  .slice(0, 6)
                  .map((value, i) => (
                    <Chip key={i} value={value} small />
                  ))}
              </span>
              Pot {pot.toLocaleString("en-US")}
            </div>
            <p className="poker__blinds">
              Hand {game.handNumber} · Blinds {game.smallBlind}/{game.bigBlind}
            </p>
          </div>
        </div>

        {game.seats.map((seat, index) => {
          const [left, top] = spots[index];
          const showCards = seat.human || (game.shown && !seat.folded);
          const dealer = index === game.dealer;
          const turn = !game.handOver && index === game.toAct;
          const winner = game.handOver && winnerSeats.has(index);
          return (
            <div
              key={seat.name}
              className={`poker__seat${seat.human ? " poker__seat--you" : ""}${seat.folded ? " poker__seat--folded" : ""}${seat.out ? " poker__seat--out" : ""}${turn ? " poker__seat--turn" : ""}${winner ? " poker__seat--winner" : ""}`}
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              {!seat.human && !seat.out && (
                <div className="poker__hole">
                  {seat.cards.map((card) => (
                    <PlayingCard key={card.id} card={card} faceDown={!showCards} />
                  ))}
                </div>
              )}
              <div className="poker__plate">
                <span className="poker__name">
                  {seat.name}
                  {dealer && <span className="poker__button">D</span>}
                </span>
                <span className="poker__chips">{seat.out ? "Out" : seat.chips.toLocaleString("en-US")}</span>
              </div>
              {seat.lastAction && !seat.out && <span className="poker__action">{seat.lastAction}</span>}
              {seat.bet > 0 && <span className="poker__bet">{seat.bet}</span>}
              {winner && (
                <span className="poker__won">
                  Wins {game.winners.find((w) => w.seat === index)!.amount.toLocaleString("en-US")}
                  {game.shown && game.winners.find((w) => w.seat === index)!.hand ? ` · ${game.winners.find((w) => w.seat === index)!.hand}` : ""}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="poker__you">
        <div className="poker__your-cards">
          {you.cards.map((card) => (
            <PlayingCard key={card.id} card={card} className="poker__big-card" />
          ))}
          {yourHand && <span className="poker__hand-name">{yourHand}</span>}
        </div>
        <div className="poker__controls">
          {yourTurn ? (
            <>
              <div className="poker__buttons">
                <button type="button" className="gbtn" onClick={() => play({ kind: "fold" })}>
                  Fold <kbd>F</kbd>
                </button>
                <button type="button" className="gbtn" onClick={() => play({ kind: owed > 0 ? "call" : "check" })}>
                  {owed > 0 ? `Call ${owed}` : "Check"} <kbd>C</kbd>
                </button>
                {range && (
                  <button type="button" className="gbtn gbtn--primary" onClick={() => play({ kind: "raise", to: raiseTo })}>
                    {raiseTo >= range.max ? "All in" : game.currentBet === 0 ? `Bet ${raiseTo}` : `Raise to ${raiseTo}`} <kbd>R</kbd>
                  </button>
                )}
              </div>
              {range && range.max > range.min && (
                <div className="poker__raise">
                  <input type="range" min={range.min} max={range.max} step={5} value={raiseTo} onChange={(event) => setRaiseTo(Number(event.target.value))} aria-label="Raise amount" />
                  <div className="poker__quick">
                    <button type="button" onClick={() => setRaiseTo(quick(0.5))}>½ pot</button>
                    <button type="button" onClick={() => setRaiseTo(quick(1))}>Pot</button>
                    <button type="button" onClick={() => setRaiseTo(range.max)}>All in</button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="poker__waiting">
              {game.handOver ? (game.winners.some((w) => w.seat === 0) ? "You win the pot!" : "Next hand coming up…") : you.folded ? "You folded. Watching the hand…" : `${game.seats[game.toAct].name} is thinking…`}
            </p>
          )}
        </div>
      </div>

      {phase === "over" && result && (
        <Overlay
          title={result.won ? "You won the table!" : "You're out of chips"}
          note={result.won ? `Every chip is yours after ${result.hands} hands.` : `You lasted ${result.hands} hands.`}
        >
          <button type="button" className="gbtn gbtn--primary" onClick={() => setPhase("setup")}>
            New table <kbd>Enter</kbd>
          </button>
        </Overlay>
      )}
    </div>
  );
}

/** The hand rankings, strongest first, for reference. */
function HandChart() {
  return (
    <div className="poker__chart">
      <p className="poker__chart-title">Hands, best first</p>
      <ol>
        {HAND_NAMES.slice()
          .reverse()
          .map((name) => (
            <li key={name}>{name}</li>
          ))}
      </ol>
    </div>
  );
}
