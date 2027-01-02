import { describe, expect, it } from "vitest";
import { seededRandom } from "../../services/nearby";
import { MIN_BET, STARTING_CHIPS, handTotal, isBlackjack, type Card } from "./engine";
import { applyMulti, newMultiTable, type MultiTable } from "./multi";

const card = (rank: Card["rank"], id: number): Card => ({ rank, suit: "spades", id });

/** A table whose shoe deals these ranks in order (seat cards round the table, then the dealer). */
function rigged(names: string[], ranks: Card["rank"][]): MultiTable {
  const table = newMultiTable(names, seededRandom(1));
  const shoe = [...ranks.map((rank, i) => card(rank, 1000 + i)), ...table.shoe];
  return { ...table, shoe, shoeSize: shoe.length };
}

describe("nearby Blackjack table", () => {
  it("deals once everyone has bet, two cards each round the table", () => {
    const random = seededRandom(7);
    let table = newMultiTable(["Neil", "Arjun", "Kabir"], random);
    table = applyMulti(table, 0, { type: "bet", amount: 25 }, random);
    expect(table.phase).toBe("betting");
    table = applyMulti(table, 1, { type: "bet", amount: 50 }, random);
    table = applyMulti(table, 2, { type: "bet", amount: 10 }, random);
    expect(table.phase === "playing" || table.phase === "insurance" || table.phase === "settled").toBe(true);
    expect(table.dealer).toHaveLength(2);
    for (const seat of table.seats) expect(seat.hands[0].cards).toHaveLength(2);
    expect(table.seats.map((s) => s.bankroll)).toEqual([STARTING_CHIPS - 25, STARTING_CHIPS - 50, STARTING_CHIPS - 10]);
  });

  it("rejects bets below the minimum or above your chips, and a second bet", () => {
    const random = seededRandom(3);
    let table = newMultiTable(["A", "B"], random);
    expect(applyMulti(table, 0, { type: "bet", amount: MIN_BET - 1 }, random)).toBe(table);
    expect(applyMulti(table, 0, { type: "bet", amount: STARTING_CHIPS + 1 }, random)).toBe(table);
    table = applyMulti(table, 0, { type: "bet", amount: 20 }, random);
    expect(applyMulti(table, 0, { type: "bet", amount: 30 }, random)).toBe(table);
  });

  it("takes turns: only the seat whose turn it is can act, then the next seat", () => {
    // Seat 0: 10, 6 (16). Seat 1: 9, 8 (17). Dealer: 7, 10.
    const random = seededRandom(5);
    let table = rigged(["A", "B"], ["10", "9", "7", "6", "8", "10"]);
    table = applyMulti(table, 0, { type: "bet", amount: 10 }, random);
    table = applyMulti(table, 1, { type: "bet", amount: 10 }, random);
    expect(table.phase).toBe("playing");
    expect(table.turn).toBe(0);
    expect(applyMulti(table, 1, { type: "stand" }, random)).toBe(table);
    table = applyMulti(table, 0, { type: "stand" }, random);
    expect(table.turn).toBe(1);
    table = applyMulti(table, 1, { type: "stand" }, random);
    // Dealer 17 stands: seat 0 (16) loses, seat 1 (17) pushes.
    expect(table.phase).toBe("settled");
    expect(handTotal(table.dealer).total).toBe(17);
    expect(table.seats[0].hands[0].result).toBe("lose");
    expect(table.seats[1].hands[0].result).toBe("push");
    expect(table.seats[0].bankroll).toBe(STARTING_CHIPS - 10);
    expect(table.seats[1].bankroll).toBe(STARTING_CHIPS);
  });

  it("pays a player's blackjack 3 to 2 without a turn, and the dealer's blackjack beats everyone else", () => {
    const random = seededRandom(9);
    // Seat 0: A, K (blackjack). Seat 1: 10, 7. Dealer: 9, 8.
    let table = rigged(["A", "B"], ["A", "10", "9", "K", "7", "8"]);
    table = applyMulti(table, 0, { type: "bet", amount: 20 }, random);
    table = applyMulti(table, 1, { type: "bet", amount: 20 }, random);
    expect(table.turn).toBe(1);
    table = applyMulti(table, 1, { type: "stand" }, random);
    expect(table.seats[0].hands[0].result).toBe("blackjack");
    expect(table.seats[0].bankroll).toBe(STARTING_CHIPS + 30);

    // Dealer blackjack: A up, K down. Insurance is offered first.
    let next = rigged(["A", "B"], ["10", "9", "A", "9", "9", "K"]);
    next = applyMulti(next, 0, { type: "bet", amount: 20 }, random);
    next = applyMulti(next, 1, { type: "bet", amount: 20 }, random);
    expect(next.phase).toBe("insurance");
    next = applyMulti(next, 0, { type: "insurance", take: true }, random);
    next = applyMulti(next, 1, { type: "insurance", take: false }, random);
    expect(isBlackjack(next.dealer)).toBe(true);
    expect(next.phase).toBe("settled");
    // Insured: loses 20, insurance of 10 pays 20 plus its stake, so level. Uninsured loses 20.
    expect(next.seats[0].bankroll).toBe(STARTING_CHIPS);
    expect(next.seats[1].bankroll).toBe(STARTING_CHIPS - 20);
  });

  it("two tables with the same seed and the same moves stay identical", () => {
    const play = () => {
      const random = seededRandom(1234);
      let table = newMultiTable(["A", "B", "C", "D"], random);
      for (let round = 0; round < 30; round += 1) {
        for (let seat = 0; seat < 4; seat += 1) {
          if (table.seats[seat].bankroll < MIN_BET) table = applyMulti(table, seat, { type: "topUp" }, random);
          table = applyMulti(table, seat, { type: "bet", amount: 10 + seat * 5 }, random);
        }
        for (let seat = 0; seat < 4 && table.phase === "insurance"; seat += 1) table = applyMulti(table, seat, { type: "insurance", take: seat % 2 === 0 }, random);
        let guard = 0;
        while (table.phase === "playing" && guard++ < 50) {
          const seat = table.turn;
          const total = handTotal(table.seats[seat].hands[table.seats[seat].active].cards).total;
          table = applyMulti(table, seat, { type: total < 15 ? "hit" : "stand" }, random);
        }
        expect(table.phase).toBe("settled");
      }
      return table;
    };
    expect(JSON.stringify(play())).toBe(JSON.stringify(play()));
  });
});
