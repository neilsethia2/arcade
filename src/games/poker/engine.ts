/**
 * Texas Hold'em, no-limit, against computer players. No drawing here.
 *
 * Each hand: the two players left of the dealer button post the small and
 * big blinds, everyone gets two cards, and there are four betting rounds
 * (before the flop, after the three-card flop, after the turn, after the
 * river). Players fold, check, call, bet or raise; a raise must be at least
 * as big as the last one. Anyone can go all in, and side pots sort out who
 * can win what. The best five-card hand from each player's two cards and
 * the five on the table wins. The blinds go up every eight hands.
 */

import type { Card, Rank, Suit } from "../blackjack/engine";

export type { Card };

export const STARTING_CHIPS = 1000;
export const START_BLIND = 10;
export const HANDS_PER_LEVEL = 8;

const RANKS: Rank[] = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const SUITS: Suit[] = ["spades", "hearts", "diamonds", "clubs"];
export const RANK_VALUE: Record<Rank, number> = { "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9, "10": 10, J: 11, Q: 12, K: 13, A: 14 };

export const BOT_NAMES = ["Maya", "Rocco", "Ines", "Tariq", "Bea", "Kofi", "Lena", "Sol", "Priya", "Jonah"];

export interface Style {
  /** How often it bets and raises rather than calls (0 to 1). */
  aggression: number;
  /** How many hands it is willing to play (0 to 1). */
  looseness: number;
  /** How well it judges its chances (0 to 1); low skill adds noise. */
  skill: number;
}

export interface Seat {
  name: string;
  human: boolean;
  chips: number;
  cards: Card[];
  /** Chips put in during this betting round. */
  bet: number;
  /** Chips put in during this whole hand. */
  total: number;
  folded: boolean;
  allIn: boolean;
  /** Out of chips and out of the game. */
  out: boolean;
  acted: boolean;
  lastAction: string;
  style: Style;
}

export type Street = "preflop" | "flop" | "turn" | "river" | "showdown";

export interface Winner {
  seat: number;
  amount: number;
  hand: string;
}

export interface PokerState {
  seats: Seat[];
  deck: Card[];
  board: Card[];
  dealer: number;
  street: Street;
  toAct: number;
  currentBet: number;
  minRaise: number;
  smallBlind: number;
  bigBlind: number;
  handNumber: number;
  handOver: boolean;
  winners: Winner[];
  /** Whether the hand ended with cards shown (otherwise everyone else folded). */
  shown: boolean;
  nextCardId: number;
}

export type Action = { kind: "fold" } | { kind: "check" } | { kind: "call" } | { kind: "raise"; to: number } | { kind: "allin" };

// ---------- Cards ----------

export function freshDeck(random: () => number, startId = 0): Card[] {
  const deck: Card[] = [];
  let id = startId;
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ rank, suit, id: id++ });
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// ---------- Hand ranking ----------

export const HAND_NAMES = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"];

export interface Ranked {
  score: number;
  category: number;
  name: string;
  best: Card[];
}

function score5(cards: Card[]): { score: number; category: number } {
  const values = cards.map((card) => RANK_VALUE[card.rank]).sort((a, b) => b - a);
  const flush = cards.every((card) => card.suit === cards[0].suit);
  const unique = [...new Set(values)];
  let straightHigh = 0;
  if (unique.length === 5) {
    if (values[0] - values[4] === 4) straightHigh = values[0];
    else if (values[0] === 14 && values[1] === 5) straightHigh = 5; // A-2-3-4-5, the wheel
  }
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  // Order by how many of each, then by value: e.g. a full house lists the three first.
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let category: number;
  let kickers: number[];
  if (straightHigh && flush) {
    category = 8;
    kickers = [straightHigh];
  } else if (groups[0][1] === 4) {
    category = 7;
    kickers = [groups[0][0], groups[1][0]];
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    category = 6;
    kickers = [groups[0][0], groups[1][0]];
  } else if (flush) {
    category = 5;
    kickers = values;
  } else if (straightHigh) {
    category = 4;
    kickers = [straightHigh];
  } else if (groups[0][1] === 3) {
    category = 3;
    kickers = groups.map((group) => group[0]);
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    category = 2;
    kickers = groups.map((group) => group[0]);
  } else if (groups[0][1] === 2) {
    category = 1;
    kickers = groups.map((group) => group[0]);
  } else {
    category = 0;
    kickers = values;
  }
  let score = category;
  for (let i = 0; i < 5; i += 1) score = score * 15 + (kickers[i] ?? 0);
  return { score, category };
}

/** The best five-card hand from five, six or seven cards. */
export function rankHand(cards: Card[]): Ranked {
  let best: Ranked | null = null;
  const n = cards.length;
  for (let a = 0; a < n; a += 1)
    for (let b = a + 1; b < n; b += 1)
      for (let c = b + 1; c < n; c += 1)
        for (let d = c + 1; d < n; d += 1)
          for (let e = d + 1; e < n; e += 1) {
            const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            const { score, category } = score5(five);
            if (!best || score > best.score) best = { score, category, name: HAND_NAMES[category], best: five };
          }
  return best!;
}

// ---------- Setting up ----------

function randomStyle(random: () => number): Style {
  return { aggression: 0.2 + random() * 0.7, looseness: 0.15 + random() * 0.6, skill: 0.3 + random() * 0.7 };
}

/**
 * A new table with `opponents` computer players. `players` is one name, or
 * two or more for people sharing one Mac: the first sits at the bottom, the
 * others spread round the table between the computer players.
 */
export function newPoker(opponents: number, players: string | string[], random: () => number = Math.random): PokerState {
  const people = typeof players === "string" ? [players] : players;
  const names = BOT_NAMES.slice();
  for (let i = names.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const seat = (name: string, human: boolean): Seat => ({
    name, human, chips: STARTING_CHIPS, cards: [], bet: 0, total: 0, folded: false, allIn: false, out: false, acted: false, lastAction: "", style: randomStyle(random),
  });
  const bots = names.filter((name) => !people.includes(name)).slice(0, opponents).map((name) => seat(name, false));
  // People sit evenly spaced round the table, the first at the bottom; computer players fill the seats between.
  const total = people.length + bots.length;
  const spots = new Set(people.map((_, k) => Math.round((k * total) / people.length)));
  const seats: Seat[] = [];
  let person = 0;
  for (let index = 0; index < total; index += 1) {
    if (spots.has(index) && person < people.length) seats.push(seat(people[person++], true));
    else seats.push(bots.shift() ?? seat(people[person++], true));
  }
  const state: PokerState = {
    seats,
    deck: [],
    board: [],
    dealer: Math.floor(random() * seats.length),
    street: "preflop",
    toAct: 0,
    currentBet: 0,
    minRaise: START_BLIND * 2,
    smallBlind: START_BLIND,
    bigBlind: START_BLIND * 2,
    handNumber: 0,
    handOver: true,
    winners: [],
    shown: false,
    nextCardId: 0,
  };
  return state;
}

/** The next seat after `from` (going left round the table) that matches. */
function nextSeat(state: PokerState, from: number, test: (seat: Seat) => boolean): number {
  const n = state.seats.length;
  for (let step = 1; step <= n; step += 1) {
    const index = (from + step) % n;
    if (test(state.seats[index])) return index;
  }
  return -1;
}

const inHand = (seat: Seat) => !seat.out && !seat.folded;
const canAct = (seat: Seat) => inHand(seat) && !seat.allIn;

function put(state: PokerState, index: number, amount: number) {
  const seat = state.seats[index];
  const paid = Math.min(amount, seat.chips);
  seat.chips -= paid;
  seat.bet += paid;
  seat.total += paid;
  if (seat.chips === 0) seat.allIn = true;
  return paid;
}

export function startHand(state: PokerState, random: () => number = Math.random) {
  state.handNumber += 1;
  const level = Math.floor((state.handNumber - 1) / HANDS_PER_LEVEL);
  state.smallBlind = Math.round(START_BLIND * 1.5 ** level / 5) * 5 || START_BLIND;
  state.bigBlind = state.smallBlind * 2;
  state.deck = freshDeck(random, state.nextCardId);
  state.nextCardId += 52;
  state.board = [];
  state.winners = [];
  state.shown = false;
  state.handOver = false;
  state.street = "preflop";
  for (const seat of state.seats) {
    seat.cards = [];
    seat.bet = 0;
    seat.total = 0;
    seat.folded = seat.out;
    seat.allIn = false;
    seat.acted = false;
    seat.lastAction = "";
  }
  state.dealer = nextSeat(state, state.dealer, (seat) => !seat.out);
  const players = state.seats.filter((seat) => !seat.out).length;
  // Heads-up, the dealer posts the small blind.
  const small = players === 2 ? state.dealer : nextSeat(state, state.dealer, (seat) => !seat.out);
  const big = nextSeat(state, small, (seat) => !seat.out);
  put(state, small, state.smallBlind);
  state.seats[small].lastAction = `Small blind ${state.smallBlind}`;
  put(state, big, state.bigBlind);
  state.seats[big].lastAction = `Big blind ${state.bigBlind}`;
  for (let round = 0; round < 2; round += 1) {
    let index = small;
    for (let i = 0; i < players; i += 1) {
      state.seats[index].cards.push(state.deck.pop()!);
      index = nextSeat(state, index, (seat) => !seat.out);
    }
  }
  state.currentBet = state.bigBlind;
  state.minRaise = state.bigBlind;
  state.toAct = nextSeat(state, big, canAct);
  if (state.toAct < 0 || !bettingOpen(state)) finishRound(state);
}

// ---------- Betting ----------

export function toCall(state: PokerState, index = state.toAct): number {
  const seat = state.seats[index];
  return Math.min(seat.chips, state.currentBet - seat.bet);
}

export function potSize(state: PokerState): number {
  return state.seats.reduce((sum, seat) => sum + seat.total, 0);
}

/** The smallest and largest amounts (as a total bet this round) the player can raise to. */
export function raiseRange(state: PokerState, index = state.toAct): { min: number; max: number } | null {
  const seat = state.seats[index];
  const max = seat.bet + seat.chips;
  const min = Math.min(max, state.currentBet + state.minRaise);
  if (max <= state.currentBet) return null;
  return { min, max };
}

function bettingOpen(state: PokerState): boolean {
  const active = state.seats.filter(canAct);
  if (active.length === 0) return false;
  // One player left with chips and nothing more to call: no one can bet against them.
  if (active.length === 1 && active[0].bet >= state.currentBet) return false;
  return active.some((seat) => !seat.acted || seat.bet < state.currentBet);
}

export function act(state: PokerState, action: Action, random: () => number = Math.random): void {
  if (state.handOver) return;
  const index = state.toAct;
  const seat = state.seats[index];
  const owed = toCall(state, index);
  switch (action.kind) {
    case "fold":
      seat.folded = true;
      seat.lastAction = "Fold";
      break;
    case "check":
      if (owed > 0) return act(state, { kind: "call" }, random);
      seat.lastAction = "Check";
      break;
    case "call":
      if (owed === 0) {
        seat.lastAction = "Check";
        break;
      }
      put(state, index, owed);
      seat.lastAction = seat.allIn ? "All in" : `Call ${owed}`;
      break;
    case "raise":
    case "allin": {
      const range = raiseRange(state, index);
      if (!range) return act(state, { kind: "call" }, random);
      const target = action.kind === "allin" ? range.max : Math.max(range.min, Math.min(range.max, Math.round(action.to)));
      const raiseBy = target - state.currentBet;
      put(state, index, target - seat.bet);
      // A full raise reopens the betting; a short all-in does not change the minimum raise.
      if (raiseBy >= state.minRaise) state.minRaise = raiseBy;
      const opened = state.currentBet === 0;
      state.currentBet = Math.max(state.currentBet, seat.bet);
      for (const other of state.seats) if (other !== seat && canAct(other)) other.acted = false;
      seat.lastAction = seat.allIn ? "All in" : opened ? `Bet ${target}` : `Raise to ${target}`;
      break;
    }
  }
  seat.acted = true;
  const left = state.seats.filter(inHand);
  if (left.length === 1) {
    awardUncontested(state, state.seats.indexOf(left[0]));
    return;
  }
  if (!bettingOpen(state)) {
    finishRound(state);
    return;
  }
  state.toAct = nextSeat(state, index, (other) => canAct(other) && (!other.acted || other.bet < state.currentBet));
}

function awardUncontested(state: PokerState, index: number) {
  const pot = potSize(state);
  state.seats[index].chips += pot;
  state.winners = [{ seat: index, amount: pot, hand: "" }];
  endHand(state);
}

function finishRound(state: PokerState) {
  for (const seat of state.seats) {
    seat.bet = 0;
    seat.acted = false;
  }
  state.currentBet = 0;
  state.minRaise = state.bigBlind;
  const deal = (count: number) => {
    state.deck.pop(); // burn a card, as a real dealer does
    for (let i = 0; i < count; i += 1) state.board.push(state.deck.pop()!);
  };
  if (state.street === "preflop") {
    state.street = "flop";
    deal(3);
  } else if (state.street === "flop") {
    state.street = "turn";
    deal(1);
  } else if (state.street === "turn") {
    state.street = "river";
    deal(1);
  } else {
    showdown(state);
    return;
  }
  for (const seat of state.seats) if (canAct(seat)) seat.lastAction = "";
  if (!bettingOpen(state)) {
    // Everyone left is all in: deal the rest without betting.
    finishRound(state);
    return;
  }
  state.toAct = nextSeat(state, state.dealer, canAct);
}

/** Splits the pot into a main pot and side pots, and gives each to the best hand that can win it. */
export function showdown(state: PokerState) {
  state.street = "showdown";
  state.shown = true;
  const ranked = new Map<number, Ranked>();
  state.seats.forEach((seat, index) => {
    if (inHand(seat)) ranked.set(index, rankHand([...seat.cards, ...state.board]));
  });
  const levels = [...new Set(state.seats.filter((seat) => seat.total > 0).map((seat) => seat.total))].sort((a, b) => a - b);
  const won = new Map<number, number>();
  let previous = 0;
  for (const level of levels) {
    let amount = 0;
    for (const seat of state.seats) amount += Math.max(0, Math.min(seat.total, level) - previous);
    const eligible = [...ranked.keys()].filter((index) => state.seats[index].total >= level);
    previous = level;
    if (amount === 0) continue;
    if (eligible.length === 0) {
      // Nobody still in put in this much: it goes back to whoever did.
      const payer = state.seats.findIndex((seat) => seat.total >= level);
      won.set(payer, (won.get(payer) ?? 0) + amount);
      continue;
    }
    const top = Math.max(...eligible.map((index) => ranked.get(index)!.score));
    const winners = eligible.filter((index) => ranked.get(index)!.score === top);
    const share = Math.floor(amount / winners.length);
    let odd = amount - share * winners.length;
    // Odd chips go to the first winner left of the dealer.
    const ordered = winners.slice().sort((a, b) => ((a - state.dealer + state.seats.length) % state.seats.length) - ((b - state.dealer + state.seats.length) % state.seats.length));
    for (const index of ordered) {
      const extra = odd > 0 ? 1 : 0;
      odd -= extra;
      won.set(index, (won.get(index) ?? 0) + share + extra);
    }
  }
  state.winners = [...won.entries()].map(([seat, amount]) => {
    state.seats[seat].chips += amount;
    return { seat, amount, hand: ranked.get(seat)?.name ?? "" };
  });
  endHand(state);
}

function endHand(state: PokerState) {
  state.handOver = true;
  for (const seat of state.seats) {
    seat.bet = 0;
    if (seat.chips <= 0 && !seat.out) seat.out = true;
  }
}

/**
 * The seat that has won every chip, -1 once every person at the table is
 * out (the computer players win), or null while the game goes on.
 */
export function gameWinner(state: PokerState): number | null {
  const left = state.seats.filter((seat) => !seat.out);
  if (state.seats.every((seat) => !seat.human || seat.out)) return -1;
  if (left.length === 1) return state.seats.indexOf(left[0]);
  return null;
}

// ---------- Computer players ----------

/** Rough strength of two starting cards, from 0 (7-2 offsuit) to 1 (aces). */
export function startingStrength(cards: Card[]): number {
  const [a, b] = cards.map((card) => RANK_VALUE[card.rank]).sort((x, y) => y - x);
  const suited = cards[0].suit === cards[1].suit;
  let points = a >= 14 ? 10 : a === 13 ? 8 : a === 12 ? 7 : a === 11 ? 6 : a / 2;
  if (a === b) points = Math.max(5, points * 2);
  if (suited) points += 2;
  const gap = a - b - 1;
  if (a !== b) points -= gap <= 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
  if (a !== b && gap <= 1 && a < 12) points += 1;
  return Math.max(0, Math.min(1, (points + 1) / 21));
}

/** The chance of winning against this many opponents, found by dealing out many random finishes. */
export function equity(cards: Card[], board: Card[], opponents: number, trials: number, random: () => number): number {
  const known = new Set([...cards, ...board].map((card) => `${card.rank}${card.suit}`));
  const rest = freshDeck(random).filter((card) => !known.has(`${card.rank}${card.suit}`));
  let wins = 0;
  for (let t = 0; t < trials; t += 1) {
    // Partial shuffle: just enough cards for the opponents and the rest of the board.
    const need = opponents * 2 + (5 - board.length);
    for (let i = 0; i < need; i += 1) {
      const j = i + Math.floor(random() * (rest.length - i));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    const fullBoard = [...board, ...rest.slice(opponents * 2, need)];
    const mine = rankHand([...cards, ...fullBoard]).score;
    let best = true;
    let tie = false;
    for (let o = 0; o < opponents; o += 1) {
      const theirs = rankHand([rest[o * 2], rest[o * 2 + 1], ...fullBoard]).score;
      if (theirs > mine) {
        best = false;
        break;
      }
      if (theirs === mine) tie = true;
    }
    if (best) wins += tie ? 0.5 : 1;
  }
  return wins / trials;
}

/** What a computer player does on its turn. */
export function chooseAction(state: PokerState, random: () => number = Math.random): Action {
  const index = state.toAct;
  const seat = state.seats[index];
  const style = seat.style;
  const owed = toCall(state, index);
  const pot = potSize(state);
  const opponents = state.seats.filter((other, i) => i !== index && inHand(other)).length;
  let strength: number;
  if (state.board.length === 0) {
    const base = startingStrength(seat.cards);
    // Fewer opponents make more hands worth playing.
    strength = Math.min(1, base + (5 - opponents) * 0.04 + style.looseness * 0.25);
  } else {
    strength = equity(seat.cards, state.board, Math.max(1, opponents), 90 + Math.round(style.skill * 120), random);
    strength = Math.min(1, strength * (1 + (1 / Math.max(1, opponents)) * 0.15));
  }
  // Less skilled players misjudge their chances.
  strength += (random() - 0.5) * (1 - style.skill) * 0.35;
  const odds = owed / Math.max(1, pot + owed);
  const range = raiseRange(state, index);
  const sizeRaise = (fraction: number) => {
    const target = state.currentBet + Math.max(state.minRaise, Math.round((pot * fraction) / 5) * 5);
    return range ? Math.max(range.min, Math.min(range.max, target)) : 0;
  };
  const bluff = random() < style.aggression * 0.09;
  const strong = state.board.length === 0 ? 0.62 - style.aggression * 0.12 : 0.66 - style.aggression * 0.12;
  if (range && (strength > strong + 0.18 || (strength > strong && random() < style.aggression))) {
    if (strength > 0.9 && random() < 0.3) return { kind: "allin" };
    return { kind: "raise", to: sizeRaise(0.5 + random() * 0.6) };
  }
  if (owed === 0) {
    if (range && bluff) return { kind: "raise", to: sizeRaise(0.5) };
    return { kind: "check" };
  }
  const playable = state.board.length === 0 ? strength > 0.42 - style.looseness * 0.15 : strength > odds + 0.05 - style.looseness * 0.05;
  if (playable || (owed <= state.bigBlind && strength > 0.3)) return { kind: "call" };
  return { kind: "fold" };
}
