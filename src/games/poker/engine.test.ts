import { describe, expect, it } from "vitest";
import type { Card } from "../blackjack/engine";
import { act, chooseAction, equity, gameWinner, newPoker, potSize, rankHand, showdown, startHand, startingStrength, toCall, type PokerState } from "./engine";

let id = 1000;
const c = (text: string): Card => {
  const suit = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" }[text.slice(-1)] as Card["suit"];
  return { rank: text.slice(0, -1) as Card["rank"], suit, id: id++ };
};
const cards = (text: string) => text.split(" ").map(c);

function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

describe("hand ranking", () => {
  it("knows every hand, from high card to straight flush", () => {
    expect(rankHand(cards("As Kd 9h 5c 3s 2d 7h")).name).toBe("High card");
    expect(rankHand(cards("As Ad 9h 5c 3s 2d 7h")).name).toBe("Pair");
    expect(rankHand(cards("As Ad 9h 9c 3s 2d 7h")).name).toBe("Two pair");
    expect(rankHand(cards("As Ad Ah 9c 3s 2d 7h")).name).toBe("Three of a kind");
    expect(rankHand(cards("5s 6d 7h 8c 9s 2d Kh")).name).toBe("Straight");
    expect(rankHand(cards("As 2d 3h 4c 5s Jd Kh")).name).toBe("Straight");
    expect(rankHand(cards("As Js 9s 5s 3s 2d 7h")).name).toBe("Flush");
    expect(rankHand(cards("As Ad Ah 9c 9s 2d 7h")).name).toBe("Full house");
    expect(rankHand(cards("As Ad Ah Ac 9s 2d 7h")).name).toBe("Four of a kind");
    expect(rankHand(cards("5h 6h 7h 8h 9h 2d Kh")).name).toBe("Straight flush");
  });

  it("breaks ties with kickers", () => {
    const a = rankHand(cards("As Ad Kh 9c 3s 2d 7h"));
    const b = rankHand(cards("Ac Ah Qh 9d 3c 2s 7d"));
    expect(a.score).toBeGreaterThan(b.score);
  });

  it("the ace-low straight loses to a six-high straight", () => {
    expect(rankHand(cards("As 2d 3h 4c 5s")).score).toBeLessThan(rankHand(cards("2d 3h 4c 5s 6h")).score);
  });

  it("rates aces well above seven-two as starting cards", () => {
    expect(startingStrength(cards("As Ad"))).toBeGreaterThan(0.8);
    expect(startingStrength(cards("7s 2d"))).toBeLessThan(0.2);
  });

  it("works out that a set is a big favourite on the flop", () => {
    expect(equity(cards("9s 9d"), cards("9h 4c 2s"), 1, 400, seeded(3))).toBeGreaterThan(0.85);
  });
});

describe("a hand of Hold'em", () => {
  function table(players = 4): PokerState {
    const state = newPoker(players - 1, "You", seeded(7));
    startHand(state, seeded(8));
    return state;
  }

  it("posts the blinds, deals two cards each and starts with the player after the big blind", () => {
    const state = table();
    expect(state.seats.every((seat) => seat.cards.length === 2)).toBe(true);
    expect(potSize(state)).toBe(state.smallBlind + state.bigBlind);
    expect(toCall(state)).toBe(state.bigBlind);
  });

  it("deals the flop, turn and river as the betting rounds finish", () => {
    const state = table();
    const streets: string[] = [];
    while (!state.handOver) {
      if (!streets.includes(state.street)) streets.push(state.street);
      act(state, { kind: "call" });
    }
    expect(streets).toEqual(["preflop", "flop", "turn", "river"]);
    expect(state.board).toHaveLength(5);
    expect(state.shown).toBe(true);
  });

  it("gives the pot to the last player left when everyone else folds", () => {
    const state = table();
    const pot = potSize(state);
    const before = state.seats.map((seat) => seat.chips + seat.total);
    while (!state.handOver) act(state, { kind: "fold" });
    expect(state.winners).toHaveLength(1);
    const winner = state.winners[0].seat;
    expect(state.seats[winner].chips).toBe(before[winner] - state.seats[winner].total + pot);
  });

  it("a raise must be at least as big as the last one", () => {
    const state = table();
    act(state, { kind: "raise", to: state.bigBlind + 1 });
    expect(state.currentBet).toBe(state.bigBlind * 2);
  });

  it("splits side pots so an all-in player can only win what they matched", () => {
    const state = newPoker(2, "You", seeded(5));
    startHand(state, seeded(6));
    // Rig the hand: the short stack has the best cards.
    state.seats.forEach((seat, i) => {
      seat.bet = 0;
      seat.folded = false;
      seat.total = [100, 300, 300][i];
      seat.chips = 0;
    });
    state.board = cards("2c 7d 9h Jc 4s");
    state.seats[0].cards = cards("As Ad");
    state.seats[1].cards = cards("Ks Kd");
    state.seats[2].cards = cards("3s 5d");
    showdown(state);
    const won = Object.fromEntries(state.winners.map((w) => [w.seat, w.amount]));
    expect(won[0]).toBe(300);
    expect(won[1]).toBe(400);
  });

  it("the computer players always choose something allowed, and hands always finish", () => {
    const random = seeded(11);
    const state = newPoker(4, "You", random);
    for (let hand = 0; hand < 25 && gameWinner(state) === null; hand += 1) {
      startHand(state, random);
      let guard = 0;
      while (!state.handOver && guard++ < 200) act(state, chooseAction(state, random), random);
      expect(state.handOver).toBe(true);
      const chips = state.seats.reduce((sum, seat) => sum + seat.chips, 0);
      expect(chips).toBe(5000);
    }
  });

  it("two people can share a table with computer players, sitting apart", () => {
    const state = newPoker(3, ["Neil", "Aarav"], seeded(3));
    expect(state.seats).toHaveLength(5);
    const people = state.seats.map((seat, i) => (seat.human ? i : -1)).filter((i) => i >= 0);
    expect(people).toHaveLength(2);
    expect(people[0]).toBe(0);
    expect(people[1]).toBeGreaterThan(1);
    expect(people[1]).toBeLessThan(4);
    expect(new Set(state.seats.map((seat) => seat.name)).size).toBe(5);
  });

  it("with two people, the game goes on until both are out or one seat has every chip", () => {
    const state = newPoker(2, ["Neil", "Aarav"], seeded(4));
    const [first, second] = state.seats.map((seat, i) => (seat.human ? i : -1)).filter((i) => i >= 0);
    state.seats[first].out = true;
    expect(gameWinner(state)).toBe(null);
    state.seats[second].out = true;
    expect(gameWinner(state)).toBe(-1);
    state.seats.forEach((seat, i) => (seat.out = i !== second));
    expect(gameWinner(state)).toBe(second);
  });

  it("people take their own turns: a two-person game plays out with both acting", () => {
    const random = seeded(12);
    const state = newPoker(2, ["Neil", "Aarav"], random);
    const acted = new Set<number>();
    for (let hand = 0; hand < 10 && gameWinner(state) === null; hand += 1) {
      startHand(state, random);
      let guard = 0;
      while (!state.handOver && guard++ < 200) {
        if (state.seats[state.toAct].human) acted.add(state.toAct);
        act(state, chooseAction(state, random), random);
      }
      expect(state.seats.reduce((sum, seat) => sum + seat.chips, 0)).toBe(4000);
    }
    expect(acted.size).toBe(2);
  });

  it("up to five people can share a table, spread round it, with computer players in between", () => {
    const state = newPoker(1, ["A", "B", "C", "D", "E"], seeded(8));
    expect(state.seats).toHaveLength(6);
    expect(state.seats.filter((seat) => seat.human).map((seat) => seat.name)).toEqual(["A", "B", "C", "D", "E"]);
    expect(state.seats[0].name).toBe("A");
    const three = newPoker(3, ["A", "B", "C"], seeded(9));
    const spots = three.seats.map((seat, i) => (seat.human ? i : -1)).filter((i) => i >= 0);
    expect(spots).toEqual([0, 2, 4]);
  });
});

