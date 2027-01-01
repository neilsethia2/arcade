import type { Card, Suit } from "./engine";

/**
 * A playing card drawn with HTML and CSS: corner indices, pips laid out the
 * traditional way, and original designs for the jack, queen and king (a
 * framed panel with a crown, a flower or a sword above the letter).
 */

export const SUIT_SYMBOL: Record<Suit, string> = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };

/** Where the pips sit on number cards, as [left %, top %, upside down]. */
const PIPS: Record<string, Array<[number, number, boolean?]>> = {
  "2": [
    [50, 18],
    [50, 82, true],
  ],
  "3": [
    [50, 18],
    [50, 50],
    [50, 82, true],
  ],
  "4": [
    [30, 18],
    [70, 18],
    [30, 82, true],
    [70, 82, true],
  ],
  "5": [
    [30, 18],
    [70, 18],
    [50, 50],
    [30, 82, true],
    [70, 82, true],
  ],
  "6": [
    [30, 18],
    [70, 18],
    [30, 50],
    [70, 50],
    [30, 82, true],
    [70, 82, true],
  ],
  "7": [
    [30, 18],
    [70, 18],
    [50, 34],
    [30, 50],
    [70, 50],
    [30, 82, true],
    [70, 82, true],
  ],
  "8": [
    [30, 18],
    [70, 18],
    [50, 34],
    [30, 50],
    [70, 50],
    [50, 66, true],
    [30, 82, true],
    [70, 82, true],
  ],
  "9": [
    [30, 16],
    [70, 16],
    [30, 39],
    [70, 39],
    [50, 50],
    [30, 61, true],
    [70, 61, true],
    [30, 84, true],
    [70, 84, true],
  ],
  "10": [
    [30, 16],
    [70, 16],
    [50, 28],
    [30, 39],
    [70, 39],
    [30, 61, true],
    [70, 61, true],
    [50, 72, true],
    [30, 84, true],
    [70, 84, true],
  ],
};

const FACE_EMBLEM: Record<string, string> = { K: "♔", Q: "✿", J: "⚔" };

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  /** Seconds to wait before the card slides in, so a deal arrives one card at a time. */
  delay?: number;
  className?: string;
}

export function PlayingCard({ card, faceDown = false, delay = 0, className }: PlayingCardProps) {
  const style = { animationDelay: `${delay}s` };
  if (faceDown || !card) {
    return (
      <div className={`pcard pcard--back${className ? ` ${className}` : ""}`} style={style} aria-label="Face-down card">
        <div className="pcard__back-pattern" />
      </div>
    );
  }
  const red = card.suit === "hearts" || card.suit === "diamonds";
  const symbol = SUIT_SYMBOL[card.suit];
  const face = card.rank === "J" || card.rank === "Q" || card.rank === "K";
  return (
    <div
      className={`pcard${red ? " pcard--red" : ""}${className ? ` ${className}` : ""}`}
      style={style}
      aria-label={`${card.rank} of ${card.suit}`}
    >
      <span className="pcard__corner pcard__corner--top">
        <b>{card.rank}</b>
        <i>{symbol}</i>
      </span>
      <span className="pcard__corner pcard__corner--bottom">
        <b>{card.rank}</b>
        <i>{symbol}</i>
      </span>
      {card.rank === "A" && <span className="pcard__ace">{symbol}</span>}
      {face && (
        <span className="pcard__face">
          <span className="pcard__emblem">{FACE_EMBLEM[card.rank]}</span>
          <span className="pcard__letter">{card.rank}</span>
          <span className="pcard__face-suits">
            {symbol} {symbol}
          </span>
        </span>
      )}
      {PIPS[card.rank]?.map(([left, top, flip], index) => (
        <span
          key={index}
          className={`pcard__pip${flip ? " pcard__pip--flip" : ""}`}
          style={{ left: `${left}%`, top: `${top}%` }}
        >
          {symbol}
        </span>
      ))}
    </div>
  );
}

/** A casino chip. */
export function Chip({ value, small = false }: { value: number; small?: boolean }) {
  return (
    <span className={`chip chip--${value}${small ? " chip--small" : ""}`} aria-hidden="true">
      <span className="chip__label">{value}</span>
    </span>
  );
}

/** Breaks an amount into the fewest chips, biggest first, for showing a stack. */
export function chipsFor(amount: number): number[] {
  const values = [500, 100, 25, 5, 1];
  const result: number[] = [];
  let left = amount;
  for (const value of values) {
    while (left >= value && result.length < 12) {
      result.push(value);
      left -= value;
    }
  }
  return result;
}
