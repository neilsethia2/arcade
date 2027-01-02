import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "../../components/Dialog";
import { countPlay, myGameValue, saveGameValue, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { Segmented } from "../../components/Segmented";
import { nearby } from "../../services/nearby";
import { useLeaveNearbyOnExit } from "../nearby";
import { useKeys } from "../shared";
import { NearbyBlackjack } from "./NearbyBlackjack";
import {
  CHIP_VALUES,
  MIN_BET,
  STARTING_CHIPS,
  answerInsurance,
  canDouble,
  canHit,
  canSplit,
  deal,
  dealerStep,
  double,
  handTotal,
  hit,
  insuranceCost,
  needsTopUp,
  newTable,
  split,
  stand,
  topUp,
  totalLabel,
  type BlackjackState,
  type HandResult,
} from "./engine";
import { Chip, PlayingCard, chipsFor } from "./PlayingCard";
import "./blackjack.css";

/**
 * The Blackjack table: green felt with the rules printed round it, the
 * dealer across the top, your hands along the bottom and a rack of chips.
 * The rules live in engine.ts. Chips are play money, kept per player.
 */

const RESULT_TEXT: Record<HandResult, string> = {
  blackjack: "Blackjack!",
  win: "Win",
  push: "Push",
  lose: "Lose",
  bust: "Bust",
};

const DEALER_STEP_MS = 650;

function loadBankroll(): number {
  const saved = myGameValue("blackjack", "bankroll");
  return typeof saved === "number" && saved >= 0 ? Math.floor(saved) : STARTING_CHIPS;
}

type Mode = "solo" | "nearby";
const MODES: Array<{ value: Mode; label: string }> = [
  { value: "solo", label: "Just me" },
  { value: "nearby", label: "Nearby table" },
];

export function BlackjackGame() {
  const [mode, setMode] = useState<Mode>("solo");
  useLeaveNearbyOnExit();
  const picker = (
    <div className="bj__mode">
      <Segmented
        label="Table"
        value={mode}
        options={MODES}
        onChange={(value) => {
          if (mode === "nearby") nearby.leave();
          setMode(value);
        }}
      />
    </div>
  );
  if (mode === "nearby")
    return (
      <div className="bj-wrap">
        {picker}
        <NearbyBlackjack />
      </div>
    );
  return (
    <div className="bj-wrap">
      {picker}
      <SoloBlackjack />
    </div>
  );
}

function SoloBlackjack() {
  const [table, setTable] = useState<BlackjackState>(() => newTable(loadBankroll()));
  const [bet, setBet] = useState(0);
  const [lastBet, setLastBet] = useState(25);
  /** Changes every round, so the cards animate in afresh. */
  const [round, setRound] = useState(0);
  const settledRound = useRef(-1);
  const [showRules, setShowRules] = useState(false);

  const betting = table.phase === "betting" || table.phase === "settled";

  // The dealer draws one card at a time, on a timer, so it can be watched.
  useEffect(() => {
    if (table.phase !== "dealer") return;
    const timer = window.setTimeout(() => {
      setTable((current) => {
        const next = dealerStep(current);
        if (next.dealer.length > current.dealer.length) playSound("card");
        return next;
      });
    }, DEALER_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [table]);

  // When a round ends: keep the chips, record scores, play a sound.
  useEffect(() => {
    if (table.phase !== "settled" || settledRound.current === round) return;
    settledRound.current = round;
    saveGameValue("blackjack", "bankroll", table.bankroll);
    submitScore("blackjack", "chips", table.bankroll);
    if (table.roundNet > 0) {
      submitScore("blackjack", "bigwin", table.roundNet);
      playSound(table.hands.some((hand) => hand.result === "blackjack") ? "bigClear" : "win");
    } else if (table.roundNet < 0) playSound("lose");
    else playSound("draw");
  }, [round, table]);

  const addChip = (value: number) => {
    if (!betting) return;
    setBet((current) => {
      const next = Math.min(current + value, table.bankroll);
      if (next !== current) playSound("chip");
      return next;
    });
  };

  const startRound = useCallback(
    (amount: number) => {
      if (!betting || amount < MIN_BET || amount > table.bankroll) return;
      const next = deal(table, amount);
      if (next === table) return;
      countPlay("blackjack");
      setLastBet(amount);
      setBet(0);
      setRound((value) => value + 1);
      setTable(next);
      // Four cards, one after another.
      [0, 0.18, 0.36, 0.54].forEach((delay) => window.setTimeout(() => playSound("card"), delay * 1000));
    },
    [betting, table],
  );

  const act = (action: "hit" | "stand" | "double" | "split") => {
    setTable((current) => {
      const next =
        action === "hit" ? hit(current) : action === "stand" ? stand(current) : action === "double" ? double(current) : split(current);
      if (next !== current && action !== "stand") playSound(action === "double" || action === "split" ? "chip" : "card");
      return next;
    });
  };

  useKeys((event) => {
    if (event.repeat || showRules) return;
    const key = event.key.toLowerCase();
    if (table.phase === "insurance") {
      if (key === "y") setTable((current) => answerInsurance(current, true));
      if (key === "n") setTable((current) => answerInsurance(current, false));
      return;
    }
    if (betting) {
      if (key === " " || key === "enter") startRound(bet > 0 ? bet : Math.min(lastBet, table.bankroll));
      return;
    }
    if (table.phase !== "playing") return;
    if (key === "h") act("hit");
    else if (key === "s") act("stand");
    else if (key === "d") act("double");
    else if (key === "p") act("split");
  });

  const showDealerTotal = table.dealer.length > 0 && !table.holeHidden;
  const rebet = Math.min(lastBet, table.bankroll);

  let banner: string | null = null;
  if (table.phase === "settled") {
    if (table.roundNet > 0) banner = `You win ${table.roundNet.toLocaleString("en-US")}`;
    else if (table.roundNet < 0) banner = `You lose ${(-table.roundNet).toLocaleString("en-US")}`;
    else banner = "Push: your bet comes back";
  }

  return (
    <div className="bj" data-phase={table.phase}>
      <div className="bj__table">
        <svg className="bj__print" viewBox="0 0 1000 560" preserveAspectRatio="xMidYMin meet" aria-hidden="true">
          <defs>
            <path id="bj-arc-1" d="M130 205 Q500 355 870 205" />
            <path id="bj-arc-2" d="M170 236 Q500 380 830 236" />
            <path id="bj-arc-3" d="M210 262 Q500 398 790 262" />
          </defs>
          <text className="bj__print-big">
            <textPath href="#bj-arc-1" startOffset="50%">
              BLACKJACK PAYS 3 TO 2
            </textPath>
          </text>
          <text className="bj__print-small">
            <textPath href="#bj-arc-2" startOffset="50%">
              Dealer must stand on 17 and draw to 16
            </textPath>
          </text>
          <text className="bj__print-small">
            <textPath href="#bj-arc-3" startOffset="50%">
              INSURANCE PAYS 2 TO 1
            </textPath>
          </text>
        </svg>

        <div className="bj__shoe" aria-hidden="true">
          <PlayingCard faceDown className="bj__shoe-card" />
        </div>

        <section className="bj__dealer" aria-label="Dealer">
          <div className="bj__cards" key={`d-${round}`}>
            {table.dealer.map((card, index) => (
              <PlayingCard
                key={card.id}
                card={card}
                faceDown={index === 1 && table.holeHidden}
                delay={index < 2 ? [0.18, 0.54][index] : 0}
                className={index === 1 && !table.holeHidden ? "pcard--flip" : undefined}
              />
            ))}
          </div>
          {showDealerTotal && <span className="bj__total">{totalLabel(table.dealer)}</span>}
        </section>

        <section className="bj__player" aria-label="Your hands">
          {table.hands.map((hand, index) => {
            const active = table.phase === "playing" && index === table.active && table.hands.length > 1;
            return (
              <div key={`${round}-${index}`} className={`bj__hand${active ? " bj__hand--active" : ""}`}>
                <div className="bj__hand-label">
                  <span className="bj__total">{totalLabel(hand.cards, hand.fromSplit)}</span>
                  {hand.result && (
                    <span className={`bj__result bj__result--${hand.result}`}>{RESULT_TEXT[hand.result]}</span>
                  )}
                </div>
                <div className="bj__cards bj__cards--fan">
                  {hand.cards.map((card, cardIndex) => (
                    <PlayingCard
                      key={card.id}
                      card={card}
                      delay={!hand.fromSplit && cardIndex < 2 && table.hands.length === 1 ? [0, 0.36][cardIndex] : 0}
                      className={hand.doubled && cardIndex === 2 ? "pcard--sideways" : undefined}
                    />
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
            );
          })}

          {betting && (
            <div className="bj__bet-spot" aria-label={`Your bet: ${bet}`}>
              <div className="bj__stack">
                {chipsFor(bet).map((value, chipIndex) => (
                  <span key={chipIndex} className="bj__stack-chip" style={{ bottom: chipIndex * 4 }}>
                    <Chip value={value} small />
                  </span>
                ))}
              </div>
              <span className="bj__bet-amount">{bet > 0 ? bet : "Bet"}</span>
            </div>
          )}
        </section>

        {banner && <p className={`bj__banner${table.roundNet > 0 ? " bj__banner--win" : ""}`}>{banner}</p>}
        {table.reshuffled && table.phase !== "settled" && <p className="bj__note">New shoe: the cards were reshuffled.</p>}
      </div>

      <div className="bj__controls">
        <button type="button" className="gbtn bj__rules-button" onClick={() => setShowRules(true)}>
          How to play
        </button>
        <div className="bj__bankroll">
          <span className="bj__bankroll-label">Chips</span>
          <span className="bj__bankroll-value">{table.bankroll.toLocaleString("en-US")}</span>
        </div>

        {betting && !needsTopUp(table) && (
          <>
            <div className="bj__rack" role="group" aria-label="Add chips to your bet">
              {CHIP_VALUES.map((value) => (
                <button
                  key={value}
                  type="button"
                  className="bj__rack-chip"
                  disabled={bet >= table.bankroll}
                  onClick={() => addChip(value)}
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
              <button
                type="button"
                className="gbtn"
                disabled={bet === table.bankroll || table.bankroll < MIN_BET}
                onClick={() => {
                  setBet(table.bankroll);
                  playSound("chip");
                }}
              >
                All in
              </button>
              {bet === 0 ? (
                <button type="button" className="gbtn gbtn--primary" disabled={rebet < MIN_BET} onClick={() => startRound(rebet)}>
                  Deal {rebet} again <kbd>Space</kbd>
                </button>
              ) : (
                <button type="button" className="gbtn gbtn--primary" disabled={bet < MIN_BET} onClick={() => startRound(bet)}>
                  Deal <kbd>Space</kbd>
                </button>
              )}
            </div>
          </>
        )}

        {betting && needsTopUp(table) && (
          <div className="bj__buttons">
            <p className="bj__broke">Out of chips.</p>
            <button
              type="button"
              className="gbtn gbtn--primary"
              onClick={() => {
                const next = topUp(table);
                setTable(next);
                saveGameValue("blackjack", "bankroll", next.bankroll);
                playSound("chip");
              }}
            >
              The house tops you up: {STARTING_CHIPS.toLocaleString("en-US")} chips
            </button>
          </div>
        )}

        {table.phase === "insurance" && (
          <div className="bj__buttons">
            <p className="bj__question">Dealer shows an ace. Insurance for {insuranceCost(table)}?</p>
            <button type="button" className="gbtn" onClick={() => setTable((current) => answerInsurance(current, false))}>
              No <kbd>N</kbd>
            </button>
            <button
              type="button"
              className="gbtn gbtn--primary"
              disabled={table.bankroll < insuranceCost(table)}
              onClick={() => setTable((current) => answerInsurance(current, true))}
            >
              Yes <kbd>Y</kbd>
            </button>
          </div>
        )}

        {table.phase === "playing" && (
          <div className="bj__buttons">
            <button type="button" className="gbtn gbtn--primary" disabled={!canHit(table)} onClick={() => act("hit")}>
              Hit <kbd>H</kbd>
            </button>
            <button type="button" className="gbtn" onClick={() => act("stand")}>
              Stand <kbd>S</kbd>
            </button>
            <button type="button" className="gbtn" disabled={!canDouble(table)} onClick={() => act("double")}>
              Double <kbd>D</kbd>
            </button>
            <button type="button" className="gbtn" disabled={!canSplit(table)} onClick={() => act("split")}>
              Split <kbd>P</kbd>
            </button>
          </div>
        )}

        {table.phase === "dealer" && <p className="bj__question">Dealer plays… {handTotal(table.dealer).total}</p>}
      </div>

      {showRules && (
        <Dialog title="How to play Blackjack" onClose={() => setShowRules(false)}>
          <BlackjackRules />
          <div className="dialog__actions">
            <button type="button" className="button button--primary" onClick={() => setShowRules(false)}>
              Got it
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** The rules, in plain words, for the How to play panel. */
function BlackjackRules() {
  return (
    <div className="bj-rules">
      <section>
        <h3>The aim</h3>
        <p>Get closer to 21 than the dealer without going over. You only play against the dealer.</p>
      </section>
      <section>
        <h3>What the cards are worth</h3>
        <p>
          Number cards count their number. Jacks, queens and kings count 10. An ace counts 11, or 1 if 11 would take you
          over 21. A hand with an ace still counted as 11 is called soft and is shown as two totals, like 7/17.
        </p>
      </section>
      <section>
        <h3>A round</h3>
        <p>
          Click chips to make your bet (from 5 up to everything you have, with All in), then Deal. You get two cards face
          up. The dealer gets one face up and one face down.
        </p>
      </section>
      <section>
        <h3>Your choices</h3>
        <dl>
          <dt>Hit <kbd>H</kbd></dt>
          <dd>Take another card. You can keep hitting.</dd>
          <dt>Stand <kbd>S</kbd></dt>
          <dd>Keep what you have. The dealer plays next.</dd>
          <dt>Double <kbd>D</kbd></dt>
          <dd>Double your bet on your first two cards and take exactly one more card.</dd>
          <dt>Split <kbd>P</kbd></dt>
          <dd>
            When your first two cards are worth the same, split them into two hands with a second bet, and play each.
            Split aces get one card each.
          </dd>
        </dl>
      </section>
      <section>
        <h3>The dealer</h3>
        <p>
          The dealer has no choices: they turn over the hidden card and must take cards until they reach 17 or more, then
          stop.
        </p>
      </section>
      <section>
        <h3>Who wins</h3>
        <p>
          Go over 21 and you are bust: you lose straight away. Otherwise, beat the dealer's total (or let the dealer go
          bust) and you win the same again as your bet. The same total is a push: you get your bet back. A blackjack, an
          ace and a 10-value card as your first two cards, pays 3 to 2: bet 10, win 15.
        </p>
      </section>
      <section>
        <h3>Insurance</h3>
        <p>
          When the dealer shows an ace you are offered insurance: half your bet that the dealer has blackjack. It pays 2
          to 1, but over time it loses more than it wins.
        </p>
      </section>
      <section>
        <h3>A few tips</h3>
        <p>
          Always split aces and eights. Never split tens or fives. Double on 11. Stand on 17 or more. With 12 to 16, hit
          if the dealer shows 7 or higher, and stand if the dealer shows 2 to 6.
        </p>
      </section>
      <p className="bj-rules__note">The chips are play money, kept for each player. Run out and the house tops you up with 1,000.</p>
    </div>
  );
}
