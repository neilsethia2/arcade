import { useCallback, useEffect, useRef, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { addToTally, countPlay, myBest, submitScore } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { Chip, PlayingCard, chipsFor } from "../blackjack/PlayingCard";
import "../blackjack/blackjack.css";
import { nearby } from "../../services/nearby";
import { useLeaveNearbyOnExit } from "../nearby";
import { Overlay, useEscape, useKeys } from "../shared";
import { NearbyPoker } from "./NearbyPoker";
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
 *
 * Two people can share one Mac. When the turn passes from one to the other,
 * a cover hides the table's bottom cards and says "Pass to …"; the next
 * player presses Enter to see their own cards. Nobody's cards show while
 * the other person is looking, except at a showdown.
 */

type Phase = "setup" | "playing" | "over";
const TABLE_CHOICES = [
  { value: "3", label: "3 seats" },
  { value: "5", label: "5 seats" },
  { value: "6", label: "6 seats" },
];
const PEOPLE_CHOICES = [
  { value: "1", label: "Just me" },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "4", label: "4" },
  { value: "5", label: "5" },
];

/** Where each seat sits round the oval, as percentages of the table, starting with you at the bottom. */
const SEAT_SPOTS: Record<number, Array<[number, number]>> = {
  3: [[50, 92], [10, 32], [90, 32]],
  5: [[50, 92], [8, 60], [22, 10], [78, 10], [92, 60]],
  6: [[50, 92], [8, 66], [12, 18], [50, 4], [88, 18], [92, 66]],
};

type Where = "here" | "nearby";
const WHERE: Array<{ value: Where; label: string }> = [
  { value: "here", label: "At this Mac" },
  { value: "nearby", label: "Nearby table" },
];

export function PokerGame() {
  const [where, setWhere] = useState<Where>("here");
  useLeaveNearbyOnExit();
  const picker = (
    <div className="poker__where">
      <Segmented
        label="Where everyone plays"
        value={where}
        options={WHERE}
        onChange={(value) => {
          if (where === "nearby") nearby.leave();
          setWhere(value);
        }}
      />
    </div>
  );
  return (
    <div className="poker-wrap">
      {picker}
      {where === "nearby" ? <NearbyPoker /> : <LocalPoker />}
    </div>
  );
}

function LocalPoker() {
  const profile = useCurrentProfile();
  const [tableSize, setTableSize] = useState(5);
  const [people, setPeople] = useState(1);
  /** Names for players 2 to 5. */
  const [otherNames, setOtherNames] = useState(["Player 2", "Player 3", "Player 4", "Player 5"]);
  /** The seat whose cards are shown at the bottom, or null while they are hidden. */
  const [viewer, setViewer] = useState<number | null>(0);
  /** A person whose turn it is but who hasn't yet said they're at the keyboard. */
  const [cover, setCover] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("setup");
  const [, redraw] = useState(0);
  const [raiseTo, setRaiseTo] = useState(0);
  const [result, setResult] = useState<{ won: boolean; winner: string | null; hands: number; best: boolean } | null>(null);
  const state = useRef<PokerState | null>(null);
  const timer = useRef(0);
  const refresh = () => redraw((n) => n + 1);
  const shared = () => (state.current?.seats.filter((seat) => seat.human && !seat.out).length ?? 0) > 1;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const nextHand = useCallback(() => {
    const game = state.current;
    if (!game) return;
    const winner = gameWinner(game);
    if (winner !== null) {
      const solo = game.seats.filter((seat) => seat.human).length === 1;
      const won = winner >= 0 && game.seats[winner].human;
      if (winner === 0) addToTally("poker", "wins");
      const best = solo && won ? submitScore("poker", "fastest", game.handNumber) : false;
      playSound(won ? "win" : "lose");
      setResult({ won, winner: winner >= 0 ? game.seats[winner].name : null, hands: game.handNumber, best });
      setPhase("over");
      return;
    }
    startHand(game);
    // With two people still playing, nobody's cards show until it's their turn.
    const alive = game.seats.filter((seat) => seat.human && !seat.out);
    setViewer(alive.length > 1 ? null : game.seats.indexOf(alive[0]));
    setCover(null);
    playSound("card");
    refresh();
  }, []);

  const begin = useCallback(() => {
    const first = profile?.name ?? "You";
    // Every name must be different, so a repeat gets a number added.
    const names = [first];
    otherNames.slice(0, people - 1).forEach((raw, i) => {
      let name = raw.trim() || `Player ${i + 2}`;
      while (names.some((taken) => taken.toLowerCase() === name.toLowerCase())) name = `${name} ${i + 2}`;
      names.push(name);
    });
    const seats = Math.max(tableSize, people);
    state.current = newPoker(seats - people, people > 1 ? names : first);
    setViewer(0);
    setCover(null);
    setResult(null);
    setPhase("playing");
    countPlay("poker");
    nextHand();
  }, [tableSize, people, otherNames, profile, nextHand]);

  // The computer players take their turns one at a time, with a short pause so you can follow.
  useEffect(() => {
    const game = state.current;
    if (phase !== "playing" || !game) return;
    window.clearTimeout(timer.current);
    if (game.handOver) {
      if (game.winners.length) playSound(game.winners.some((w) => game.seats[w.seat].human) ? "claim" : "chip");
      // Folded cards stay private: with two people, hide the last player's hand unless it was shown.
      if (shared() && viewer !== null && !game.shown) setViewer(null);
      timer.current = window.setTimeout(nextHand, game.shown ? 3600 : 1800);
      return;
    }
    const seat = game.seats[game.toAct];
    if (seat.human) {
      if (viewer !== game.toAct) {
        if (shared()) {
          if (cover !== game.toAct) {
            setViewer(null);
            setCover(game.toAct);
            playSound("tap");
          }
          return;
        }
        setViewer(game.toAct);
        return;
      }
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

  const yourTurn =
    phase === "playing" && state.current && !state.current.handOver && state.current.seats[state.current.toAct].human && viewer === state.current.toAct && cover === null;

  const reveal = useCallback(() => {
    if (cover === null) return;
    setViewer(cover);
    setCover(null);
    playSound("card");
  }, [cover]);

  const play = useCallback((action: Action) => {
    const game = state.current;
    if (!game || game.handOver || !game.seats[game.toAct].human || viewer !== game.toAct) return;
    const before = game.board.length;
    act(game, action);
    playSound(action.kind === "fold" ? "tap" : action.kind === "check" ? "tap" : "chip");
    if (game.board.length !== before) playSound("card");
    refresh();
  }, [viewer]);

  useEscape(useCallback(() => false, []));
  useKeys((event) => {
    if (event.repeat) return;
    if (phase !== "playing") {
      if ((event.key === "Enter" || event.key === " ") && !(event.target instanceof HTMLInputElement)) begin();
      return;
    }
    if (cover !== null) {
      if (event.key === "Enter" || event.key === " ") reveal();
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
          <Segmented
            label="People"
            value={String(people)}
            options={PEOPLE_CHOICES}
            onChange={(value) => {
              const count = Number(value);
              setPeople(count);
              // A table needs a seat for everyone.
              if (tableSize < count) setTableSize(count <= 3 ? 3 : count <= 5 ? 5 : 6);
            }}
          />
          {people > 1 && (
            <div className="poker__names">
              {otherNames.slice(0, people - 1).map((name, i) => (
                <label key={i} className="poker__name-field">
                  <span>Player {i + 2}</span>
                  <input type="text" value={name} maxLength={14} onChange={(event) => setOtherNames((all) => all.map((old, j) => (j === i ? event.target.value : old)))} />
                </label>
              ))}
            </div>
          )}
          <Segmented label="Table size" value={String(tableSize)} options={TABLE_CHOICES.filter((choice) => Number(choice.value) >= people)} onChange={(value) => setTableSize(Number(value))} />
          <p className="poker__note">
            {people > 1
              ? `${people} people${tableSize - people > 0 ? ` and ${tableSize - people} computer player${tableSize - people === 1 ? "" : "s"}` : ", no computer players"}. Take turns at the keyboard; a cover hides everyone's cards until the right person presses Enter.`
              : `You against ${tableSize - 1} computer players.`}
          </p>
          <button type="button" className="gbtn gbtn--primary poker__start" onClick={begin}>
            Sit down <kbd>Enter</kbd>
          </button>
          <p className="poker__note">Tables won: {myBest("poker", "wins") ?? 0}</p>
        </div>
        <HandChart />
      </div>
    );
  }

  const you = viewer !== null ? game.seats[viewer] : null;
  const owed = viewer !== null ? toCall(game, viewer) : 0;
  const range = yourTurn ? raiseRange(game) : null;
  const pot = potSize(game);
  const spots = SEAT_SPOTS[game.seats.length] ?? SEAT_SPOTS[5];
  const yourHand = you && you.cards.length === 2 && game.board.length >= 3 ? rankHand([...you.cards, ...game.board]).name : "";
  const humanWinner = game.winners.find((w) => game.seats[w.seat].human);
  const duo = game.seats.filter((seat) => seat.human).length > 1;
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
          const showCards = index === viewer || (game.shown && !seat.folded);
          const dealer = index === game.dealer;
          const turn = !game.handOver && index === game.toAct;
          const winner = game.handOver && winnerSeats.has(index);
          return (
            <div
              key={seat.name}
              className={`poker__seat${index === 0 ? " poker__seat--you" : ""}${seat.human && duo ? " poker__seat--person" : ""}${index === viewer && duo ? " poker__seat--viewing" : ""}${seat.folded ? " poker__seat--folded" : ""}${seat.out ? " poker__seat--out" : ""}${turn ? " poker__seat--turn" : ""}${winner ? " poker__seat--winner" : ""}`}
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              {index !== viewer && !seat.out && (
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
          {you
            ? you.cards.map((card) => <PlayingCard key={card.id} card={card} className="poker__big-card" />)
            : [0, 1].map((i) => <div key={i} className="poker__hidden-card" />)}
          {duo && you ? (
            <span className="poker__hand-name">{yourHand ? `${you.name}: ${yourHand}` : `${you.name}'s cards`}</span>
          ) : (
            yourHand && <span className="poker__hand-name">{yourHand}</span>
          )}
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
              {game.handOver
                ? humanWinner
                  ? duo
                    ? `${game.seats[humanWinner.seat].name} wins the pot!`
                    : "You win the pot!"
                  : "Next hand coming up…"
                : cover !== null
                  ? `Over to ${game.seats[cover].name}`
                  : you?.folded && !duo
                    ? "You folded. Watching the hand…"
                    : game.seats[game.toAct].human
                      ? `${game.seats[game.toAct].name}'s turn`
                      : `${game.seats[game.toAct].name} is thinking…`}
            </p>
          )}
        </div>
      </div>

      {phase === "playing" && cover !== null && (
        <div className="poker__cover" role="dialog" aria-label={`Pass to ${game.seats[cover].name}`}>
          <div className="poker__cover-card">
            <p className="poker__cover-small">Pass the Mac to</p>
            <p className="poker__cover-name">{game.seats[cover].name}</p>
            <p className="poker__cover-small">
              {toCall(game, cover) > 0 ? `${toCall(game, cover)} to call` : "You can check"} · Pot {pot.toLocaleString("en-US")}
            </p>
            <button type="button" className="gbtn gbtn--primary" onClick={reveal}>
              Show my cards <kbd>Enter</kbd>
            </button>
          </div>
        </div>
      )}

      {phase === "over" && result && (
        <Overlay
          title={duo ? (result.winner && result.won ? `${result.winner} won the table!` : "The computer players won") : result.won ? "You won the table!" : "You're out of chips"}
          note={
            duo
              ? result.won
                ? `Every chip went to ${result.winner} after ${result.hands} hands.`
                : `Both of you were knocked out after ${result.hands} hands.`
              : result.won
                ? `Every chip is yours after ${result.hands} hands.`
                : `You lasted ${result.hands} hands.`
          }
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
