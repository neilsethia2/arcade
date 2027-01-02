/**
 * Blackjack for a nearby table: two to four players, each on their own Mac,
 * against one dealer, from one shared shoe. Each seat plays exactly as in
 * the one-player game (engine.ts does the hitting, splitting, doubling and
 * paying out); this file deals round the table and takes turns.
 *
 * Every Mac runs this same code with the same moves in the same order and a
 * shared random seed, so all the tables stay identical.
 */
import {
  MIN_BET,
  STARTING_CHIPS,
  double,
  finishDealer,
  handTotal,
  hit,
  isBlackjack,
  newShoe,
  split,
  stand,
  type BlackjackState,
  type Card,
  type Hand,
} from "./engine";

export type MultiPhase = "betting" | "insurance" | "playing" | "settled";

export interface SeatState {
  name: string;
  bankroll: number;
  /** The bet placed for the next deal (0 until the player bets). */
  bet: number;
  hands: Hand[];
  active: number;
  insurance: number;
  answered: boolean;
  roundNet: number;
  /** All this seat's hands are finished for the round. */
  done: boolean;
}

export interface MultiTable {
  shoe: Card[];
  shoeSize: number;
  dealer: Card[];
  holeHidden: boolean;
  seats: SeatState[];
  phase: MultiPhase;
  /** The seat whose turn it is while playing. */
  turn: number;
  reshuffled: boolean;
}

export type MultiAction =
  | { type: "bet"; amount: number }
  | { type: "insurance"; take: boolean }
  | { type: "hit" }
  | { type: "stand" }
  | { type: "double" }
  | { type: "split" }
  | { type: "topUp" };

const CUT_CARD = 0.25;

export function newMultiTable(names: string[], random: () => number): MultiTable {
  const shoe = newShoe(random);
  return {
    shoe,
    shoeSize: shoe.length,
    dealer: [],
    holeHidden: true,
    seats: names.map((name) => ({ name, bankroll: STARTING_CHIPS, bet: 0, hands: [], active: 0, insurance: 0, answered: false, roundNet: 0, done: false })),
    phase: "betting",
    turn: 0,
    reshuffled: false,
  };
}

/** One seat seen as a one-player table, so engine.ts can play it. */
function view(table: MultiTable, seat: SeatState, phase: BlackjackState["phase"]): BlackjackState {
  return {
    shoe: table.shoe,
    shoeSize: table.shoeSize,
    dealer: table.dealer,
    holeHidden: table.holeHidden,
    hands: seat.hands,
    active: seat.active,
    phase,
    bankroll: seat.bankroll,
    insurance: seat.insurance,
    roundNet: 0,
    reshuffled: false,
  };
}

function replaceSeat(table: MultiTable, index: number, seat: SeatState): SeatState[] {
  return table.seats.map((s, i) => (i === index ? seat : s));
}

function draw(table: MultiTable, random: () => number): { card: Card; table: MultiTable } {
  const shoe = table.shoe.length ? table.shoe : newShoe(random);
  return { card: shoe[0], table: { ...table, shoe: shoe.slice(1) } };
}

/** Deals two cards to every seat and the dealer, round the table like a real dealer. */
function dealRound(table: MultiTable, random: () => number): MultiTable {
  let next = table;
  let reshuffled = false;
  if (next.shoe.length < next.shoeSize * CUT_CARD) {
    const shoe = newShoe(random);
    next = { ...next, shoe, shoeSize: shoe.length };
    reshuffled = true;
  }
  const cards: Card[][] = next.seats.map(() => []);
  const dealer: Card[] = [];
  for (let round = 0; round < 2; round += 1) {
    for (let i = 0; i < next.seats.length; i += 1) {
      const d = draw(next, random);
      next = d.table;
      cards[i].push(d.card);
    }
    const d = draw(next, random);
    next = d.table;
    dealer.push(d.card);
  }
  const seats = next.seats.map((seat, i): SeatState => ({
    ...seat,
    bankroll: seat.bankroll - seat.bet,
    hands: [{ cards: cards[i], bet: seat.bet, doubled: false, done: false, fromSplit: false }],
    active: 0,
    insurance: 0,
    answered: false,
    roundNet: 0,
    done: false,
    bet: 0,
  }));
  next = { ...next, seats, dealer, holeHidden: true, reshuffled };
  // An ace showing: everyone is offered insurance before the dealer peeks.
  if (dealer[0].rank === "A") return { ...next, phase: "insurance" };
  return peek(next, random);
}

/** The dealer checks for blackjack. If there is one the round ends at once; otherwise play starts. */
function peek(table: MultiTable, random: () => number): MultiTable {
  if (isBlackjack(table.dealer)) return settleAll({ ...table, holeHidden: false }, random);
  // A player with blackjack has nothing more to do (it pays when the round settles).
  const seats = table.seats.map((seat) => (isBlackjack(seat.hands[0].cards) ? { ...seat, hands: [{ ...seat.hands[0], done: true }], done: true } : seat));
  return nextTurn({ ...table, seats, phase: "playing", turn: -1 }, random);
}

/** Moves to the next seat with something to play, or lets the dealer finish the round. */
function nextTurn(table: MultiTable, random: () => number): MultiTable {
  for (let i = table.turn + 1; i < table.seats.length; i += 1) {
    if (!table.seats[i].done) return { ...table, turn: i };
  }
  return settleAll({ ...table, holeHidden: false }, random);
}

/**
 * The dealer plays (only if someone still has a hand that could win against
 * the dealer's cards), then every seat is paid, each by engine.ts's own rules.
 */
function settleAll(table: MultiTable, random: () => number): MultiTable {
  const live = table.seats.some((seat) => seat.hands.some((hand) => !hand.result && handTotal(hand.cards).total <= 21 && !isBlackjack(hand.cards, hand.fromSplit)));
  let dealer = table.dealer;
  let shoe = table.shoe;
  if (live && !isBlackjack(dealer)) {
    const played = finishDealer({ ...view(table, table.seats[0], "dealer"), hands: [], holeHidden: false }, random);
    // finishDealer with no hands settles nothing; only the dealer's cards and the shoe matter here.
    dealer = played.dealer;
    shoe = played.shoe;
  }
  const seats = table.seats.map((seat): SeatState => {
    if (seat.hands.length === 0) return seat;
    // Hands already settled (a seat that went bust on every hand) keep their result.
    if (seat.hands.every((hand) => hand.result)) return { ...seat, done: true };
    const settled = finishDealer({ ...view({ ...table, dealer, shoe }, seat, "dealer"), holeHidden: false, hands: seat.hands.map((hand) => ({ ...hand, done: true })) }, random);
    return { ...seat, hands: settled.hands, bankroll: settled.bankroll, roundNet: settled.roundNet, done: true };
  });
  return { ...table, dealer, shoe, seats, holeHidden: false, phase: "settled", turn: -1 };
}

/** Applies one player's move. Moves that aren't allowed right now change nothing. */
export function applyMulti(table: MultiTable, seatIndex: number, action: MultiAction, random: () => number): MultiTable {
  const seat = table.seats[seatIndex];
  if (!seat) return table;
  const betting = table.phase === "betting" || table.phase === "settled";

  if (action.type === "topUp") {
    if (!betting || seat.bankroll >= MIN_BET) return table;
    return { ...table, seats: replaceSeat(table, seatIndex, { ...seat, bankroll: STARTING_CHIPS }) };
  }

  if (action.type === "bet") {
    if (!betting || seat.bet > 0) return table;
    const amount = Math.floor(action.amount);
    if (amount < MIN_BET || amount > seat.bankroll) return table;
    let next: MultiTable = { ...table, seats: replaceSeat(table, seatIndex, { ...seat, bet: amount }) };
    if (next.phase === "settled") {
      // The first bet of a new round clears the last round's cards.
      next = { ...next, phase: "betting", dealer: [], holeHidden: true, seats: next.seats.map((s) => ({ ...s, hands: [], roundNet: 0, done: false })) };
    }
    // Everyone has bet (players who can't afford the minimum sit the round out only if they are broke): deal.
    if (next.seats.every((s) => s.bet > 0)) return dealRound(next, random);
    return next;
  }

  if (action.type === "insurance") {
    if (table.phase !== "insurance" || seat.answered) return table;
    const cost = action.take ? Math.min(Math.floor(seat.hands[0].bet / 2), seat.bankroll) : 0;
    let next: MultiTable = { ...table, seats: replaceSeat(table, seatIndex, { ...seat, insurance: cost, bankroll: seat.bankroll - cost, answered: true }) };
    if (next.seats.every((s) => s.answered)) next = peek(next, random);
    return next;
  }

  // Hit, stand, double, split: only the seat whose turn it is.
  if (table.phase !== "playing" || table.turn !== seatIndex || seat.done) return table;
  const before = view(table, seat, "playing");
  const after =
    action.type === "hit" ? hit(before, random) : action.type === "stand" ? stand(before) : action.type === "double" ? double(before, random) : split(before, random);
  if (after === before) return table;
  const finished = after.phase !== "playing";
  const updated: SeatState = { ...seat, hands: after.hands, active: after.active, bankroll: after.bankroll, roundNet: after.phase === "settled" ? after.roundNet : seat.roundNet, done: finished };
  const next: MultiTable = { ...table, shoe: after.shoe, seats: replaceSeat(table, seatIndex, updated) };
  return finished ? nextTurn(next, random) : next;
}

