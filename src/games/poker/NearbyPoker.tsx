import { useEffect, useRef, useState } from "react";
import { Segmented } from "../../components/Segmented";
import { countPlay } from "../../services/actions";
import { seededRandom, useNearbyState } from "../../services/nearby";
import { playSound } from "../../services/sound";
import { Chip, PlayingCard, chipsFor } from "../blackjack/PlayingCard";
import { NearbyBar, NearbyLobby, useLockstep } from "../nearby";
import { Overlay, useKeys } from "../shared";
import { act as pokerAct, chooseAction, gameWinner, newPoker, potSize, raiseRange, rankHand, startHand, toCall, type Action, type PokerState } from "./engine";

/**
 * Texas Hold'em at a nearby table: two to five people, each on their own Mac,
 * with computer players filling any empty seats. Your own cards show only on
 * your Mac. Every move, including the computer players' moves and the start
 * of each hand, goes through the host in one order, and every Mac runs the
 * same table from a shared seed, so the tables never drift apart.
 */

type Move = { type: "play"; action: Action } | { type: "bot" } | { type: "next" } | { type: "newTable" };

const TABLE_CHOICES = [
  { value: "3", label: "3 seats" },
  { value: "5", label: "5 seats" },
  { value: "6", label: "6 seats" },
];

/** Where each seat sits round the oval, starting with you at the bottom. */
const SEAT_SPOTS: Record<number, Array<[number, number]>> = {
  2: [[50, 92], [50, 6]],
  3: [[50, 92], [10, 32], [90, 32]],
  4: [[50, 92], [8, 45], [50, 6], [92, 45]],
  5: [[50, 92], [8, 60], [22, 10], [78, 10], [92, 60]],
  6: [[50, 92], [8, 66], [12, 18], [50, 4], [88, 18], [92, 66]],
};

export function NearbyPoker() {
  const link = useNearbyState();
  const online = link.phase === "playing" && link.game === "poker";
  const [tableSize, setTableSize] = useState(5);
  const game = useRef<PokerState | null>(null);
  const random = useRef<() => number>(Math.random);
  const [, redraw] = useState(0);
  const refresh = () => redraw((n) => n + 1);
  const [raiseTo, setRaiseTo] = useState(0);
  const people = [...link.seats].sort((a, b) => a.seat - b.seat);

  /** Poker seat index for each person (by their nearby seat). */
  const seatOf = (nearbySeat: number): number => {
    const g = game.current;
    if (!g) return -1;
    let k = 0;
    for (let i = 0; i < g.seats.length; i += 1) {
      if (g.seats[i].human) {
        if (people[k]?.seat === nearbySeat) return i;
        k += 1;
      }
    }
    return -1;
  };

  const newTable = () => {
    const size = Math.max(people.length, Number(link.options.seats) || 5);
    game.current = newPoker(size - people.length, people.map((p) => p.name), random.current);
    startHand(game.current, random.current);
    countPlay("poker");
  };

  useEffect(() => {
    if (!online) return;
    random.current = seededRandom(link.seed);
    newTable();
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, link.seed]);

  const act = useLockstep<Move>(online, (move, nearbySeat) => {
    const g = game.current;
    if (!g) return;
    const before = g.board.length;
    if (move.type === "newTable") {
      if (gameWinner(g) === null && nearbySeat !== 0) return;
      newTable();
    } else if (move.type === "next") {
      if (!g.handOver || gameWinner(g) !== null) return;
      startHand(g, random.current);
      playSound("card");
    } else if (move.type === "bot") {
      if (g.handOver || g.seats[g.toAct].human) return;
      const bot = g.seats[g.toAct];
      pokerAct(g, chooseAction(g, random.current), random.current);
      playSound(/^(Raise|Bet|Call|All)/.test(bot.lastAction) ? "chip" : "tap");
    } else {
      if (g.handOver || g.toAct !== seatOf(nearbySeat)) return;
      pokerAct(g, move.action, random.current);
      playSound(move.action.kind === "fold" || move.action.kind === "check" ? "tap" : "chip");
    }
    if (g.board.length !== before) playSound("card");
    if (g.handOver && g.winners.length) playSound(g.winners.some((w) => w.seat === seatOf(link.mySeat)) ? "claim" : "chip");
    refresh();
  });

  // The host keeps the table moving: computer players' turns and the next hand, sent to everyone in order.
  const g = game.current;
  const stepKey = g ? `${g.handNumber}-${g.toAct}-${g.handOver}-${g.board.length}-${g.seats.map((s) => s.lastAction).join(",")}` : "";
  useEffect(() => {
    if (!online || !link.isHost || !g) return undefined;
    if (g.handOver) {
      if (gameWinner(g) !== null) return undefined;
      const timer = window.setTimeout(() => act({ type: "next" }), g.shown ? 3600 : 1800);
      return () => window.clearTimeout(timer);
    }
    if (!g.seats[g.toAct].human) {
      const timer = window.setTimeout(() => act({ type: "bot" }), 650 + Math.random() * 450);
      return () => window.clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, link.isHost, stepKey]);

  const mine = seatOf(link.mySeat);
  const yourTurn = !!g && !g.handOver && g.toAct === mine;
  const range = yourTurn && g ? raiseRange(g) : null;
  useEffect(() => {
    if (range) setRaiseTo(range.min);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yourTurn, g?.currentBet]);

  const play = (action: Action) => {
    if (yourTurn) act({ type: "play", action });
  };

  useKeys((event) => {
    if (event.repeat || !g || !yourTurn) return;
    const key = event.key.toLowerCase();
    if (key === "f") play({ kind: "fold" });
    else if (key === "c" || key === " ") play({ kind: toCall(g) > 0 ? "call" : "check" });
    else if (key === "r") play({ kind: "raise", to: raiseTo });
    else if (key === "a") play({ kind: "allin" });
  });

  if (!online)
    return (
      <NearbyLobby
        game="poker"
        max={5}
        settings={<Segmented label="Table size" value={String(tableSize)} options={TABLE_CHOICES} onChange={(value) => setTableSize(Number(value))} />}
        options={() => ({ seats: tableSize })}
      />
    );
  if (!g) return null;

  const you = mine >= 0 ? g.seats[mine] : null;
  const owed = mine >= 0 ? toCall(g, mine) : 0;
  const pot = potSize(g);
  const spots = SEAT_SPOTS[g.seats.length] ?? SEAT_SPOTS[5];
  const yourHand = you && you.cards.length === 2 && g.board.length >= 3 ? rankHand([...you.cards, ...g.board]).name : "";
  const winnerSeats = new Set(g.winners.map((w) => w.seat));
  const quick = (fraction: number) => (range ? Math.max(range.min, Math.min(range.max, g.currentBet + Math.round((pot * fraction) / 5) * 5)) : 0);
  const winner = gameWinner(g);

  return (
    <>
      <NearbyBar state={link} />
      <div className="poker">
        <div className="poker__table">
          <div className="poker__felt">
            <div className="poker__centre">
              <div className="poker__board">
                {[0, 1, 2, 3, 4].map((i) => (g.board[i] ? <PlayingCard key={g.board[i].id} card={g.board[i]} /> : <div key={`slot-${i}`} className="poker__slot" />))}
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
                Hand {g.handNumber} · Blinds {g.smallBlind}/{g.bigBlind}
              </p>
            </div>
          </div>

          {g.seats.map((seat, index) => {
            // Each Mac sees its own seat at the bottom.
            const place = (index - Math.max(0, mine) + g.seats.length) % g.seats.length;
            const [left, top] = spots[place];
            const showCards = index === mine || (g.shown && !seat.folded);
            const turn = !g.handOver && index === g.toAct;
            const won = g.handOver && winnerSeats.has(index);
            return (
              <div
                key={seat.name}
                className={`poker__seat${index === mine ? " poker__seat--you" : ""}${seat.human ? " poker__seat--person" : ""}${seat.folded ? " poker__seat--folded" : ""}${seat.out ? " poker__seat--out" : ""}${turn ? " poker__seat--turn" : ""}${won ? " poker__seat--winner" : ""}`}
                style={{ left: `${left}%`, top: `${top}%` }}
              >
                {index !== mine && !seat.out && (
                  <div className="poker__hole">
                    {seat.cards.map((card) => (
                      <PlayingCard key={card.id} card={card} faceDown={!showCards} />
                    ))}
                  </div>
                )}
                <div className="poker__plate">
                  <span className="poker__name">
                    {seat.name}
                    {index === g.dealer && <span className="poker__button">D</span>}
                  </span>
                  <span className="poker__chips">{seat.out ? "Out" : seat.chips.toLocaleString("en-US")}</span>
                </div>
                {seat.lastAction && !seat.out && <span className="poker__action">{seat.lastAction}</span>}
                {seat.bet > 0 && <span className="poker__bet">{seat.bet}</span>}
                {won && (
                  <span className="poker__won">
                    Wins {g.winners.find((w) => w.seat === index)!.amount.toLocaleString("en-US")}
                    {g.shown && g.winners.find((w) => w.seat === index)!.hand ? ` · ${g.winners.find((w) => w.seat === index)!.hand}` : ""}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="poker__you">
          <div className="poker__your-cards">
            {you && !you.out
              ? you.cards.map((card) => <PlayingCard key={card.id} card={card} className="poker__big-card" />)
              : [0, 1].map((i) => <div key={i} className="poker__hidden-card" />)}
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
                      {raiseTo >= range.max ? "All in" : g.currentBet === 0 ? `Bet ${raiseTo}` : `Raise to ${raiseTo}`} <kbd>R</kbd>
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
                {g.handOver
                  ? g.winners.some((w) => w.seat === mine)
                    ? "You win the pot!"
                    : "Next hand coming up…"
                  : you?.out
                    ? "You're out of chips. Watching the table…"
                    : you?.folded
                      ? "You folded. Watching the hand…"
                      : g.seats[g.toAct].human
                        ? `${g.seats[g.toAct].name}'s turn`
                        : `${g.seats[g.toAct].name} is thinking…`}
              </p>
            )}
          </div>
        </div>

        {winner !== null && (
          <Overlay
            title={winner >= 0 && winner === mine ? "You won the table!" : winner >= 0 ? `${g.seats[winner].name} won the table` : "The table is over"}
            note={`After ${g.handNumber} hands.`}
          >
            {link.isHost ? (
              <button type="button" className="gbtn gbtn--primary" onClick={() => act({ type: "newTable" })}>
                New table
              </button>
            ) : (
              <p className="poker__waiting">Waiting for the host to start a new table.</p>
            )}
          </Overlay>
        )}
      </div>
    </>
  );
}
