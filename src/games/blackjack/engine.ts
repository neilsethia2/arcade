/**
 * The rules of Blackjack as most casinos deal it.
 *
 * Six decks in a shoe, reshuffled once about three quarters have been
 * dealt. Blackjack pays 3 to 2. The dealer checks for blackjack when
 * showing an ace or a ten, offers insurance on an ace, and stands on every
 * 17, soft or hard. You may double on any first two cards (after a split
 * too) and split pairs up to four hands; split aces get one card each.
 *
 * Every function returns a new state and never changes the old one, so a
 * round can be replayed, tested or later sent between two laptops.
 */

export type Suit = "spades" | "hearts" | "diamonds" | "clubs";
export type Rank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";

export interface Card {
  rank: Rank;
  suit: Suit;
  /** Unique within the shoe, so the screen can animate each card. */
  id: number;
}

export type HandResult = "blackjack" | "win" | "push" | "lose" | "bust";

export interface Hand {
  cards: Card[];
  bet: number;
  doubled: boolean;
  /** No more cards for this hand: stood, bust, 21, doubled, or split aces. */
  done: boolean;
  fromSplit: boolean;
  result?: HandResult;
  /** What the hand paid back, including the stake (0 for a loss). */
  returned?: number;
}

export type Phase = "betting" | "insurance" | "playing" | "dealer" | "settled";

export interface BlackjackState {
  shoe: Card[];
  /** How many cards the shoe started with, to know when to reshuffle. */
  shoeSize: number;
  dealer: Card[];
  /** The dealer's second card stays face down until the player is done. */
  holeHidden: boolean;
  hands: Hand[];
  /** Which hand the player is acting on. */
  active: number;
  phase: Phase;
  /** Chips not on the table. */
  bankroll: number;
  insurance: number;
  /** Net chips won (or lost, if negative) in the round just settled. */
  roundNet: number;
  /** True when the shoe was reshuffled at the start of this round. */
  reshuffled: boolean;
}

export const DECKS = 6;
export const STARTING_CHIPS = 1000;
export const MIN_BET = 5;
export const MAX_HANDS = 4;
export const CHIP_VALUES = [1, 5, 25, 100, 500] as const;
/** Reshuffle when fewer than this share of the shoe is left. */
const CUT_CARD = 0.25;

const SUITS: Suit[] = ["spades", "hearts", "diamonds", "clubs"];
const RANKS: Rank[] = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

/** A freshly shuffled shoe. */
export function newShoe(random: () => number = Math.random, decks = DECKS): Card[] {
  const cards: Card[] = [];
  let id = 0;
  for (let deck = 0; deck < decks; deck += 1) {
    for (const suit of SUITS) for (const rank of RANKS) cards.push({ rank, suit, id: id++ });
  }
  // Fisher–Yates: every order is equally likely.
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function newTable(bankroll = STARTING_CHIPS, random: () => number = Math.random): BlackjackState {
  const shoe = newShoe(random);
  return {
    shoe,
    shoeSize: shoe.length,
    dealer: [],
    holeHidden: true,
    hands: [],
    active: 0,
    phase: "betting",
    bankroll,
    insurance: 0,
    roundNet: 0,
    reshuffled: false,
  };
}

// ---------- Counting ----------

export function cardValue(card: Card): number {
  if (card.rank === "A") return 11;
  if (card.rank === "J" || card.rank === "Q" || card.rank === "K") return 10;
  return Number(card.rank);
}

/** A hand's best total, and whether an ace is still being counted as 11 ("soft"). */
export function handTotal(cards: Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    total += cardValue(card);
    if (card.rank === "A") aces += 1;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return { total, soft: aces > 0 };
}

/** Two cards making 21, not after a split. */
export function isBlackjack(cards: Card[], fromSplit = false): boolean {
  return !fromSplit && cards.length === 2 && handTotal(cards).total === 21;
}

/** What to show for a hand, e.g. "16", "7/17" for a soft 17, "Blackjack". */
export function totalLabel(cards: Card[], fromSplit = false): string {
  if (isBlackjack(cards, fromSplit)) return "Blackjack";
  const { total, soft } = handTotal(cards);
  if (total > 21) return `Bust ${total}`;
  return soft && total < 21 ? `${total - 10}/${total}` : String(total);
}

// ---------- Dealing ----------

function draw(state: BlackjackState, random: () => number): { card: Card; shoe: Card[] } {
  let shoe = state.shoe;
  // Very rarely a round runs the shoe dry: bring in a fresh one.
  if (shoe.length === 0) shoe = newShoe(random);
  return { card: shoe[0], shoe: shoe.slice(1) };
}

/** Puts a bet down and deals two cards each. Returns the same state if the bet is not allowed. */
export function deal(state: BlackjackState, bet: number, random: () => number = Math.random): BlackjackState {
  if (state.phase !== "betting" && state.phase !== "settled") return state;
  // Any amount from the table minimum up to everything you have (all in).
  if (!Number.isInteger(bet) || bet < MIN_BET || bet > state.bankroll) return state;

  let shoe = state.shoe;
  let reshuffled = false;
  if (shoe.length < state.shoeSize * CUT_CARD) {
    shoe = newShoe(random);
    reshuffled = true;
  }
  let next: BlackjackState = { ...state, shoe, shoeSize: reshuffled ? shoe.length : state.shoeSize };
  const take = () => {
    const result = draw(next, random);
    next = { ...next, shoe: result.shoe };
    return result.card;
  };
  const p1 = take();
  const d1 = take();
  const p2 = take();
  const d2 = take();

  next = {
    ...next,
    dealer: [d1, d2],
    holeHidden: true,
    hands: [{ cards: [p1, p2], bet, doubled: false, done: false, fromSplit: false }],
    active: 0,
    bankroll: state.bankroll - bet,
    insurance: 0,
    roundNet: 0,
    reshuffled,
    phase: "playing",
  };

  // An ace showing: offer insurance before anything else.
  if (d1.rank === "A") return { ...next, phase: "insurance" };
  return checkForBlackjacks(next);
}

/** Half the bet, paid 2 to 1 if the dealer has blackjack. */
export function insuranceCost(state: BlackjackState): number {
  return Math.floor(state.hands[0].bet / 2);
}

export function answerInsurance(state: BlackjackState, take: boolean): BlackjackState {
  if (state.phase !== "insurance") return state;
  const cost = take ? Math.min(insuranceCost(state), state.bankroll) : 0;
  return checkForBlackjacks({ ...state, insurance: cost, bankroll: state.bankroll - cost, phase: "playing" });
}

/** The dealer peeks with an ace or ten showing; blackjacks end the round at once. */
function checkForBlackjacks(state: BlackjackState): BlackjackState {
  const dealerBlackjack = isBlackjack(state.dealer);
  const playerBlackjack = isBlackjack(state.hands[0].cards);
  if (dealerBlackjack || playerBlackjack) {
    return settle({ ...state, holeHidden: false, hands: [{ ...state.hands[0], done: true }] });
  }
  return state;
}

// ---------- The player's choices ----------

export function activeHand(state: BlackjackState): Hand | undefined {
  return state.phase === "playing" ? state.hands[state.active] : undefined;
}

export function canHit(state: BlackjackState): boolean {
  const hand = activeHand(state);
  return !!hand && !hand.done;
}

export function canDouble(state: BlackjackState): boolean {
  const hand = activeHand(state);
  return !!hand && !hand.done && hand.cards.length === 2 && state.bankroll >= hand.bet;
}

export function canSplit(state: BlackjackState): boolean {
  const hand = activeHand(state);
  if (!hand || hand.done || hand.cards.length !== 2) return false;
  if (state.hands.length >= MAX_HANDS || state.bankroll < hand.bet) return false;
  // Any two cards worth the same: a pair of eights, or a king and a queen.
  return cardValue(hand.cards[0]) === cardValue(hand.cards[1]);
}

function replaceHand(state: BlackjackState, index: number, hand: Hand): Hand[] {
  return state.hands.map((current, i) => (i === index ? hand : current));
}

/** Moves on to the next unfinished hand, or to the dealer. */
function advance(state: BlackjackState): BlackjackState {
  let index = state.active;
  while (index < state.hands.length && state.hands[index].done) index += 1;
  if (index < state.hands.length) return { ...state, active: index };
  // All hands finished. If every one is bust, the dealer need not play.
  const anyAlive = state.hands.some((hand) => handTotal(hand.cards).total <= 21);
  if (!anyAlive) return settle({ ...state, holeHidden: false });
  return { ...state, phase: "dealer", holeHidden: false };
}

/** A hand is finished when it busts or reaches 21. */
function withCard(hand: Hand, card: Card): Hand {
  const cards = [...hand.cards, card];
  const { total } = handTotal(cards);
  return { ...hand, cards, done: hand.done || total >= 21 };
}

export function hit(state: BlackjackState, random: () => number = Math.random): BlackjackState {
  if (!canHit(state)) return state;
  const { card, shoe } = draw(state, random);
  const hand = withCard(state.hands[state.active], card);
  return advance({ ...state, shoe, hands: replaceHand(state, state.active, hand) });
}

export function stand(state: BlackjackState): BlackjackState {
  const hand = activeHand(state);
  if (!hand || hand.done) return state;
  return advance({ ...state, hands: replaceHand(state, state.active, { ...hand, done: true }) });
}

export function double(state: BlackjackState, random: () => number = Math.random): BlackjackState {
  if (!canDouble(state)) return state;
  const current = state.hands[state.active];
  const { card, shoe } = draw(state, random);
  const hand = { ...withCard({ ...current, bet: current.bet * 2, doubled: true }, card), done: true };
  return advance({ ...state, shoe, bankroll: state.bankroll - current.bet, hands: replaceHand(state, state.active, hand) });
}

export function split(state: BlackjackState, random: () => number = Math.random): BlackjackState {
  if (!canSplit(state)) return state;
  const current = state.hands[state.active];
  const splittingAces = current.cards[0].rank === "A";
  let shoe = state.shoe;
  const take = () => {
    const result = draw({ ...state, shoe }, random);
    shoe = result.shoe;
    return result.card;
  };
  const makeHand = (first: Card): Hand => {
    const hand = withCard({ cards: [first], bet: current.bet, doubled: false, done: false, fromSplit: true }, take());
    // Split aces get one card each and no more.
    return splittingAces ? { ...hand, done: true } : hand;
  };
  const left = makeHand(current.cards[0]);
  const right = makeHand(current.cards[1]);
  const hands = [...state.hands.slice(0, state.active), left, right, ...state.hands.slice(state.active + 1)];
  return advance({ ...state, shoe, bankroll: state.bankroll - current.bet, hands });
}

// ---------- The dealer ----------

/** True while the dealer still has to draw: under 17. The dealer stands on soft 17. */
export function dealerMustHit(cards: Card[]): boolean {
  return handTotal(cards).total < 17;
}

/**
 * One step of the dealer's turn: draw a card, or finish and pay out.
 * The screen calls this on a timer so each card can be watched.
 */
export function dealerStep(state: BlackjackState, random: () => number = Math.random): BlackjackState {
  if (state.phase !== "dealer") return state;
  if (!dealerMustHit(state.dealer)) return settle(state);
  const { card, shoe } = draw(state, random);
  return { ...state, shoe, dealer: [...state.dealer, card] };
}

/** Plays the dealer out to the end in one go. */
export function finishDealer(state: BlackjackState, random: () => number = Math.random): BlackjackState {
  let current = state;
  while (current.phase === "dealer") current = dealerStep(current, random);
  return current;
}

// ---------- Paying out ----------

function settle(state: BlackjackState): BlackjackState {
  const dealerTotal = handTotal(state.dealer).total;
  const dealerBlackjack = isBlackjack(state.dealer);
  let returned = 0;
  let staked = state.insurance;

  const hands = state.hands.map((hand): Hand => {
    staked += hand.bet;
    const { total } = handTotal(hand.cards);
    const natural = isBlackjack(hand.cards, hand.fromSplit);
    let result: HandResult;
    let back: number;
    if (total > 21) {
      result = "bust";
      back = 0;
    } else if (natural && !dealerBlackjack) {
      result = "blackjack";
      back = hand.bet + Math.floor((hand.bet * 3) / 2);
    } else if (dealerBlackjack) {
      result = natural ? "push" : "lose";
      back = natural ? hand.bet : 0;
    } else if (dealerTotal > 21 || total > dealerTotal) {
      result = "win";
      back = hand.bet * 2;
    } else if (total === dealerTotal) {
      result = "push";
      back = hand.bet;
    } else {
      result = "lose";
      back = 0;
    }
    returned += back;
    return { ...hand, done: true, result, returned: back };
  });

  // Insurance pays 2 to 1, plus the stake back, when the dealer has blackjack.
  if (state.insurance > 0 && dealerBlackjack) returned += state.insurance * 3;

  return {
    ...state,
    hands,
    holeHidden: false,
    phase: "settled",
    bankroll: state.bankroll + returned,
    roundNet: returned - staked,
  };
}

/** When a player runs out of chips between rounds, the house tops them back up. */
export function needsTopUp(state: BlackjackState): boolean {
  return (state.phase === "betting" || state.phase === "settled") && state.bankroll < MIN_BET;
}

export function topUp(state: BlackjackState): BlackjackState {
  return needsTopUp(state) ? { ...state, bankroll: STARTING_CHIPS } : state;
}
