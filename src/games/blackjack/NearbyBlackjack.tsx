import { useEffect, useRef, useState } from "react";
import { seededRandom, useNearbyState } from "../../services/nearby";
import { playSound } from "../../services/sound";
import { NearbyBar, NearbyLobby, useLockstep } from "../nearby";
import { useKeys } from "../shared";
import { CHIP_VALUES, MIN_BET, STARTING_CHIPS, handTotal, totalLabel, type HandResult } from "./engine";
import { applyMulti, newMultiTable, type MultiAction, type MultiTable } from "./multi";
import { Chip, PlayingCard, chipsFor } from "./PlayingCard";

const RESULT_TEXT: Record<HandResult, string> = { blackjack: "Blackjack!", win: "Win", push: "Push", lose: "Lose", bust: "Bust" };
const DEALER_STEP_MS = 650;

/**
 * Blackjack at a nearby table: up to four players, each on their own Mac,
 * against one dealer. Everyone starts with 1,000 table chips (separate from
 * your own saved chips). Each move goes through the host, and every Mac runs
 * the same table (multi.ts) from a shared seed.
 */
export function NearbyBlackjack() {
  const link = useNearbyState();
  const online = link.phase === "playing" && link.game === "blackjack";
  const [table, setTable] = useState<MultiTable | null>(null);
  const random = useRef<() => number>(Math.random);
  const [bet, setBet] = useState(0);
  const [lastBet, setLastBet] = useState(25);
  /** How many dealer cards to show: they are turned over one at a time when the round settles. */
  const [shown, setShown] = useState(2);
  const me = link.mySeat;

  useEffect(() => {
    if (!online) return;
    random.current = seededRandom(link.seed);
    const seats = [...link.seats].sort((a, b) => a.seat - b.seat);
    setTable(newMultiTable(seats.map((s) => s.name), random.current));
    setBet(0);
  }, [online, link.seed, link.seats]);

  const act = useLockstep<MultiAction>(online, (action, seat) => {
    setTable((current) => {
      if (!current) return current;
      const next = applyMulti(current, seat, action, random.current);
      if (next === current) return current;
      if (action.type === "bet" || action.type === "double" || action.type === "split" || action.type === "topUp") playSound("chip");
      else if (action.type === "hit") playSound("card");
      if (next.phase !== current.phase && (next.phase === "playing" || next.phase === "insurance")) {
        [0, 0.15, 0.3, 0.45].forEach((delay) => window.setTimeout(() => playSound("card"), delay * 1000));
        setShown(2);
      }
      if (next.phase === "settled" && current.phase !== "settled") setShown(2);
      return next;
    });
  });

  // Turn the dealer's extra cards over one by one once the round is settled.
  const revealing = !!table && table.phase === "settled" && shown < table.dealer.length;
  useEffect(() => {
    if (!revealing) return;
    const timer = window.setTimeout(() => {
      setShown((value) => value + 1);
      playSound("card");
    }, DEALER_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [revealing, shown]);

  // A sound for this player's result, once the dealer's cards are all showing.
  const settledFor = useRef("");
  useEffect(() => {
    if (!table || table.phase !== "settled" || revealing) return;
    const key = `${link.seed}-${table.shoe.length}`;
    if (settledFor.current === key) return;
    settledFor.current = key;
    const net = table.seats[me]?.roundNet ?? 0;
    playSound(net > 0 ? "win" : net < 0 ? "lose" : "draw");
  }, [table, revealing, me, link.seed]);

  const seat = table?.seats[me];
  const betting = !!table && (table.phase === "betting" || table.phase === "settled");
  const myTurn = !!table && table.phase === "playing" && table.turn === me;
  const waitingToBet = betting && !!seat && seat.bet > 0;
  const broke = betting && !!seat && seat.bankroll < MIN_BET && seat.bet === 0;

  const placeBet = (amount: number) => {
    if (!seat || !betting || seat.bet > 0 || amount < MIN_BET || amount > seat.bankroll) return;
    setLastBet(amount);
    setBet(0);
    act({ type: "bet", amount });
  };

  useKeys((event) => {
    if (event.repeat || !table || !seat) return;
    const key = event.key.toLowerCase();
    if (table.phase === "insurance" && !seat.answered) {
      if (key === "y") act({ type: "insurance", take: true });
      if (key === "n") act({ type: "insurance", take: false });
    } else if (betting && (key === " " || key === "enter")) placeBet(bet > 0 ? bet : Math.min(lastBet, seat.bankroll));
    else if (myTurn) {
      if (key === "h") act({ type: "hit" });
      else if (key === "s") act({ type: "stand" });
      else if (key === "d") act({ type: "double" });
      else if (key === "p") act({ type: "split" });
    }
  });

  if (!online) return <NearbyLobby game="blackjack" max={4} />;
  if (!table || !seat) return null;

  const dealerCards = table.phase === "settled" ? table.dealer.slice(0, Math.max(2, shown)) : table.dealer;
  const others = table.seats.map((s, i) => ({ s, i })).filter(({ i }) => i !== me);
  const waitingFor = table.seats.filter((s) => (betting ? s.bet === 0 : table.phase === "insurance" ? !s.answered : false)).map((s) => s.name);
  const handActive = (i: number) => table.phase === "playing" && table.turn === me && i === seat.active && seat.hands.length > 1;

  let banner: string | null = null;
  if (table.phase === "settled" && !revealing && seat.hands.length) {
    if (seat.roundNet > 0) banner = `You win ${seat.roundNet.toLocaleString("en-US")}`;
    else if (seat.roundNet < 0) banner = `You lose ${(-seat.roundNet).toLocaleString("en-US")}`;
    else banner = "Push: your bet comes back";
  }

  return (
    <>
      <NearbyBar state={link} />
      <div className="bj bjn" data-phase={table.phase}>
        <div className="bj__table">
          <div className="bj__shoe" aria-hidden="true">
            <PlayingCard faceDown className="bj__shoe-card" />
          </div>
          <section className="bj__dealer" aria-label="Dealer">
            <div className="bj__cards">
              {dealerCards.map((card, index) => (
                <PlayingCard key={card.id} card={card} faceDown={index === 1 && table.holeHidden} />
              ))}
            </div>
            {dealerCards.length > 0 && !table.holeHidden && <span className="bj__total">{totalLabel(dealerCards)}</span>}
          </section>

          {[others.filter((_, n) => n % 2 === 0), others.filter((_, n) => n % 2 === 1)].map((side, sideIndex) => (
            <div key={sideIndex} className={`bjn__others bjn__others--${sideIndex === 0 ? "left" : "right"}`}>
            {side.map(({ s, i }) => (
                <div key={i} className={`bjn__seat${table.phase === "playing" && table.turn === i ? " bjn__seat--turn" : ""}`}>
                  <div className="bjn__seat-name">
                    {s.name} <small>{s.bankroll.toLocaleString("en-US")} chips</small>
                  </div>
                  {s.hands.length === 0 ? (
                    <div className="bjn__seat-bet">{s.bet > 0 ? `Bet ${s.bet}` : "Betting…"}</div>
                  ) : (
                    s.hands.map((hand, h) => (
                      <div key={h} className="bjn__seat-hand">
                        <div className="bj__cards bj__cards--fan bjn__small">
                          {hand.cards.map((card) => (
                            <PlayingCard key={card.id} card={card} />
                          ))}
                        </div>
                        <span className="bj__total">{totalLabel(hand.cards, hand.fromSplit)}</span>
                        {hand.result && !revealing && <span className={`bj__result bj__result--${hand.result}`}>{RESULT_TEXT[hand.result]}</span>}
                      </div>
                    ))
                  )}
                </div>
              ))}
            </div>
          ))}

          <section className="bj__player" aria-label="Your hands">
            {seat.hands.map((hand, index) => (
              <div key={index} className={`bj__hand${handActive(index) ? " bj__hand--active" : ""}`}>
                <div className="bj__hand-label">
                  <span className="bj__total">{totalLabel(hand.cards, hand.fromSplit)}</span>
                  {hand.result && !revealing && <span className={`bj__result bj__result--${hand.result}`}>{RESULT_TEXT[hand.result]}</span>}
                </div>
                <div className="bj__cards bj__cards--fan">
                  {hand.cards.map((card, cardIndex) => (
                    <PlayingCard key={card.id} card={card} className={hand.doubled && cardIndex === 2 ? "pcard--sideways" : undefined} />
                  ))}
                </div>
                <div className="bj__stack" aria-label={`Bet ${hand.bet}`}>
                  {chipsFor(hand.bet).map((value, chipIndex) => (
                    <span key={chipIndex} className="bj__stack-chip" style={{ bottom: chipIndex * 4 }}>
                      <Chip value={value} small />
                    </span>
                  ))}
                  <span className="bj__stack-amount">{hand.bet}</span>
                </div>
              </div>
            ))}
            {betting && seat.hands.length === 0 && (
              <div className="bj__bet-spot" aria-label={`Your bet: ${seat.bet || bet}`}>
                <div className="bj__stack">
                  {chipsFor(seat.bet || bet).map((value, chipIndex) => (
                    <span key={chipIndex} className="bj__stack-chip" style={{ bottom: chipIndex * 4 }}>
                      <Chip value={value} small />
                    </span>
                  ))}
                </div>
                <span className="bj__bet-amount">{seat.bet || bet || "Bet"}</span>
              </div>
            )}
          </section>

          {banner && <p className={`bj__banner${seat.roundNet > 0 ? " bj__banner--win" : ""}`}>{banner}</p>}
        </div>

        <div className="bj__controls">
          <div className="bj__bankroll">
            <span className="bj__bankroll-label">Table chips</span>
            <span className="bj__bankroll-value">{seat.bankroll.toLocaleString("en-US")}</span>
          </div>

          {betting && !waitingToBet && !broke && (
            <>
              <div className="bj__rack" role="group" aria-label="Add chips to your bet">
                {CHIP_VALUES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="bj__rack-chip"
                    disabled={bet >= seat.bankroll}
                    onClick={() => {
                      setBet((current) => Math.min(current + value, seat.bankroll));
                      playSound("chip");
                    }}
                    aria-label={`Add ${value}`}
                  >
                    <Chip value={value} />
                  </button>
                ))}
              </div>
              <div className="bj__buttons">
                <button type="button" className="gbtn" disabled={bet === 0} onClick={() => setBet(0)}>
                  Clear
                </button>
                {bet === 0 ? (
                  <button type="button" className="gbtn gbtn--primary" disabled={Math.min(lastBet, seat.bankroll) < MIN_BET} onClick={() => placeBet(Math.min(lastBet, seat.bankroll))}>
                    Bet {Math.min(lastBet, seat.bankroll)} <kbd>Space</kbd>
                  </button>
                ) : (
                  <button type="button" className="gbtn gbtn--primary" disabled={bet < MIN_BET} onClick={() => placeBet(bet)}>
                    Bet {bet} <kbd>Space</kbd>
                  </button>
                )}
              </div>
            </>
          )}
          {broke && (
            <div className="bj__buttons">
              <p className="bj__broke">Out of chips.</p>
              <button type="button" className="gbtn gbtn--primary" onClick={() => act({ type: "topUp" })}>
                The house tops you up: {STARTING_CHIPS.toLocaleString("en-US")} chips
              </button>
            </div>
          )}
          {(waitingToBet || (table.phase === "insurance" && seat.answered)) && waitingFor.length > 0 && (
            <p className="bj__question">Waiting for {waitingFor.join(", ")}…</p>
          )}
          {table.phase === "insurance" && !seat.answered && (
            <div className="bj__buttons">
              <p className="bj__question">Dealer shows an ace. Insurance for {Math.floor(seat.hands[0].bet / 2)}?</p>
              <button type="button" className="gbtn" onClick={() => act({ type: "insurance", take: false })}>
                No <kbd>N</kbd>
              </button>
              <button type="button" className="gbtn gbtn--primary" disabled={seat.bankroll < Math.floor(seat.hands[0].bet / 2)} onClick={() => act({ type: "insurance", take: true })}>
                Yes <kbd>Y</kbd>
              </button>
            </div>
          )}
          {table.phase === "playing" &&
            (myTurn ? (
              <div className="bj__buttons">
                <button type="button" className="gbtn gbtn--primary" onClick={() => act({ type: "hit" })}>
                  Hit <kbd>H</kbd>
                </button>
                <button type="button" className="gbtn" onClick={() => act({ type: "stand" })}>
                  Stand <kbd>S</kbd>
                </button>
                <button type="button" className="gbtn" onClick={() => act({ type: "double" })}>
                  Double <kbd>D</kbd>
                </button>
                <button type="button" className="gbtn" onClick={() => act({ type: "split" })}>
                  Split <kbd>P</kbd>
                </button>
              </div>
            ) : (
              <p className="bj__question">{table.seats[table.turn]?.name ?? "Someone"} is playing…</p>
            ))}
          {revealing && <p className="bj__question">Dealer plays… {handTotal(dealerCards).total}</p>}
        </div>
      </div>
    </>
  );
}
