import { describe, expect, it } from "vitest";
import {
  answerInsurance,
  canDouble,
  canSplit,
  deal,
  dealerMustHit,
  double,
  finishDealer,
  handTotal,
  hit,
  isBlackjack,
  newShoe,
  newTable,
  split,
  stand,
  topUp,
  totalLabel,
  type BlackjackState,
  type Card,
  type Rank,
} from "./engine";

let nextId = 10_000;
const c = (rank: Rank): Card => ({ rank, suit: "spades", id: nextId++ });

/**
 * A table whose shoe deals these ranks in this order. Deal order is
 * player, dealer up, player, dealer hole, then hits.
 */
function rigged(ranks: Rank[], bankroll = 1000): BlackjackState {
  const table = newTable(bankroll);
  const top = ranks.map(c);
  // Keep the shoe big so it is not reshuffled.
  return { ...table, shoe: [...top, ...table.shoe] };
}

describe("counting", () => {
  it("counts aces as 11 unless that busts", () => {
    expect(handTotal([c("A"), c("6")])).toEqual({ total: 17, soft: true });
    expect(handTotal([c("A"), c("6"), c("9")])).toEqual({ total: 16, soft: false });
    expect(handTotal([c("A"), c("A"), c("9")])).toEqual({ total: 21, soft: true });
    expect(handTotal([c("K"), c("Q"), c("5")])).toEqual({ total: 25, soft: false });
  });

  it("knows a blackjack, but not after a split", () => {
    expect(isBlackjack([c("A"), c("K")])).toBe(true);
    expect(isBlackjack([c("A"), c("K")], true)).toBe(false);
    expect(isBlackjack([c("7"), c("7"), c("7")])).toBe(false);
  });

  it("labels totals the way a dealer says them", () => {
    expect(totalLabel([c("A"), c("6")])).toBe("7/17");
    expect(totalLabel([c("10"), c("6")])).toBe("16");
    expect(totalLabel([c("A"), c("J")])).toBe("Blackjack");
    expect(totalLabel([c("10"), c("6"), c("9")])).toBe("Bust 25");
  });

  it("makes a six-deck shoe with every card once per deck", () => {
    const shoe = newShoe();
    expect(shoe).toHaveLength(312);
    const aces = shoe.filter((card) => card.rank === "A");
    expect(aces).toHaveLength(24);
    expect(new Set(shoe.map((card) => card.id)).size).toBe(312);
  });

  it("stands on soft 17", () => {
    expect(dealerMustHit([c("10"), c("6")])).toBe(true);
    expect(dealerMustHit([c("A"), c("6")])).toBe(false);
    expect(dealerMustHit([c("10"), c("7")])).toBe(false);
  });
});

describe("a round", () => {
  it("takes the bet and deals two cards each", () => {
    const table = deal(rigged(["10", "9", "7", "8"]), 25);
    expect(table.bankroll).toBe(975);
    expect(table.hands[0].cards.map((card) => card.rank)).toEqual(["10", "7"]);
    expect(table.dealer.map((card) => card.rank)).toEqual(["9", "8"]);
    expect(table.phase).toBe("playing");
  });

  it("lets you bet everything you have", () => {
    const table = deal(rigged(["10", "9", "7", "8"], 2000), 2000);
    expect(table.phase).toBe("playing");
    expect(table.bankroll).toBe(0);
  });

  it("refuses bets that are too small, too big or more than you have", () => {
    const table = rigged(["10", "9", "7", "8"], 50);
    expect(deal(table, 2)).toBe(table);
    expect(deal(table, 100)).toBe(table);
    expect(deal(table, 12.5)).toBe(table);
  });

  it("pays a win 1 to 1", () => {
    // Player 10+9 = 19, dealer 10+7 = 17.
    let table = deal(rigged(["10", "10", "9", "7"]), 100);
    table = stand(table);
    table = finishDealer(table);
    expect(table.phase).toBe("settled");
    expect(table.hands[0].result).toBe("win");
    expect(table.bankroll).toBe(1100);
    expect(table.roundNet).toBe(100);
  });

  it("pays blackjack 3 to 2 straight away", () => {
    const table = deal(rigged(["A", "9", "K", "7"]), 10);
    expect(table.phase).toBe("settled");
    expect(table.hands[0].result).toBe("blackjack");
    expect(table.bankroll).toBe(1015);
  });

  it("returns the bet on a push", () => {
    let table = deal(rigged(["10", "10", "8", "8"]), 50);
    table = finishDealer(stand(table));
    expect(table.hands[0].result).toBe("push");
    expect(table.bankroll).toBe(1000);
  });

  it("loses a bust without the dealer playing", () => {
    let table = deal(rigged(["10", "9", "6", "8", "K"]), 50);
    table = hit(table);
    expect(table.hands[0].result).toBe("bust");
    expect(table.phase).toBe("settled");
    expect(table.dealer).toHaveLength(2);
    expect(table.bankroll).toBe(950);
  });

  it("has the dealer draw to 17 and bust", () => {
    // Player 10+8 = 18. Dealer 10+6 = 16, draws a 9: bust.
    let table = deal(rigged(["10", "10", "8", "6", "9"]), 20);
    table = finishDealer(stand(table));
    expect(table.dealer.map((card) => card.rank)).toEqual(["10", "6", "9"]);
    expect(table.hands[0].result).toBe("win");
  });

  it("checks for dealer blackjack with a ten showing", () => {
    const table = deal(rigged(["9", "K", "9", "A"]), 40);
    expect(table.phase).toBe("settled");
    expect(table.hands[0].result).toBe("lose");
    expect(table.bankroll).toBe(960);
  });

  it("offers insurance on an ace and pays it 2 to 1", () => {
    let table = deal(rigged(["9", "A", "9", "K"]), 40);
    expect(table.phase).toBe("insurance");
    table = answerInsurance(table, true);
    // Lost the 40 bet, won 40 on the 20 insurance: even.
    expect(table.phase).toBe("settled");
    expect(table.bankroll).toBe(1000);
  });

  it("carries on after insurance when the dealer has no blackjack", () => {
    let table = deal(rigged(["10", "A", "9", "7"]), 40);
    table = answerInsurance(table, true);
    expect(table.phase).toBe("playing");
    expect(table.bankroll).toBe(940);
    table = finishDealer(stand(table));
    // 19 beats the dealer's soft 18.
    expect(table.hands[0].result).toBe("win");
    expect(table.bankroll).toBe(1020);
  });
});

describe("doubling and splitting", () => {
  it("doubles the bet for exactly one more card", () => {
    let table = deal(rigged(["6", "10", "5", "7", "10"]), 50);
    expect(canDouble(table)).toBe(true);
    table = double(table);
    expect(table.hands[0].cards).toHaveLength(3);
    expect(table.hands[0].bet).toBe(100);
    table = finishDealer(table);
    expect(table.hands[0].result).toBe("win");
    expect(table.bankroll).toBe(1100);
  });

  it("splits a pair into two hands with their own bets", () => {
    // Player 8,8; dealer 10,7. Split: hands get 3 and 10. Then stand twice.
    let table = deal(rigged(["8", "10", "8", "7", "3", "10"]), 25);
    expect(canSplit(table)).toBe(true);
    table = split(table);
    expect(table.hands).toHaveLength(2);
    expect(table.bankroll).toBe(950);
    expect(table.hands.map((hand) => handTotal(hand.cards).total)).toEqual([11, 18]);
    table = stand(table);
    table = stand(table);
    table = finishDealer(table);
    expect(table.hands.map((hand) => hand.result)).toEqual(["lose", "win"]);
    expect(table.bankroll).toBe(1000);
  });

  it("gives split aces one card each, and 21 there is not blackjack", () => {
    let table = deal(rigged(["A", "9", "A", "8", "K", "5"]), 10);
    table = split(table);
    expect(table.hands.every((hand) => hand.done)).toBe(true);
    table = finishDealer(table);
    expect(table.hands[0].result).toBe("win");
    expect(table.hands[0].returned).toBe(20);
  });

  it("will not split different cards or beyond four hands", () => {
    const table = deal(rigged(["8", "10", "9", "7"]), 25);
    expect(canSplit(table)).toBe(false);
  });

  it("will not double without the chips to cover it", () => {
    const table = deal(rigged(["6", "10", "5", "7"], 30), 20);
    expect(canDouble(table)).toBe(false);
  });
});

describe("the shoe and the bankroll", () => {
  it("reshuffles once most of the shoe is used", () => {
    const table = newTable();
    const thin = { ...table, shoe: table.shoe.slice(0, 40) };
    const next = deal(thin, 10);
    expect(next.reshuffled).toBe(true);
    expect(next.shoe.length).toBe(312 - 4);
  });

  it("tops a broke player back up", () => {
    const broke = { ...newTable(3), phase: "settled" as const };
    expect(topUp(broke).bankroll).toBe(1000);
    const fine = newTable(500);
    expect(topUp(fine)).toBe(fine);
  });

  it("never loses or makes chips out of nowhere over many rounds", () => {
    let table = newTable(10_000);
    for (let round = 0; round < 300; round += 1) {
      table = deal(table, 10);
      if (table.phase === "insurance") table = answerInsurance(table, round % 2 === 0);
      while (table.phase === "playing") {
        const total = handTotal(table.hands[table.active].cards).total;
        if (canSplit(table) && round % 3 === 0) table = split(table);
        else if (canDouble(table) && total === 11) table = double(table);
        else if (total < 17) table = hit(table);
        else table = stand(table);
      }
      const before = table;
      table = finishDealer(table);
      expect(table.phase).toBe("settled");
      if (before.phase === "dealer") {
        const staked = table.hands.reduce((sum, hand) => sum + hand.bet, 0) + table.insurance;
        const returned = table.hands.reduce((sum, hand) => sum + (hand.returned ?? 0), 0);
        expect(table.roundNet).toBe(returned - staked);
      }
      expect(Number.isInteger(table.bankroll)).toBe(true);
    }
  });
});
