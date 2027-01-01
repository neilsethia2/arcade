import type { ReactNode } from "react";
import type { GameId } from "../games/meta";

/**
 * The picture for each game, used on the home screen. Each is an original
 * drawing made of simple SVG shapes in that game's own colours, so a card
 * hints at what the game looks like once opened.
 *
 * Every picture is drawn on a 320 by 200 canvas and is cropped to fill
 * whatever space it is given.
 */

interface GameArtProps {
  game: GameId;
  className?: string;
  /** For wide banners: keep the bottom of the picture in view rather than the middle. */
  anchorBottom?: boolean;
}

/** Pictures whose important part is along the bottom edge. */
const BOTTOM_HEAVY: ReadonlySet<GameId> = new Set(["blocks"]);

export function GameArt({ game, className, anchorBottom = false }: GameArtProps) {
  const align = anchorBottom && BOTTOM_HEAVY.has(game) ? "xMidYMax" : "xMidYMid";
  return (
    <svg className={className} viewBox="0 0 320 200" preserveAspectRatio={`${align} slice`} role="img" aria-hidden="true">
      {ART[game]}
    </svg>
  );
}

/** A rounded block for the Blockfall picture. */
function Block({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g>
      <rect x={x + 1} y={y + 1} width="22" height="22" rx="5" fill={color} />
      <rect x={x + 4} y={y + 3.500} width="16" height="5" rx="2.500" fill="#ffffff" opacity="0.28" />
    </g>
  );
}

const BLOCK = 24;
/** [column, row from the floor, colour] for the stack in the Blockfall picture. */
const STACK: Array<[number, number, string]> = [
  [0, 0, "#5b7cff"], [1, 0, "#5b7cff"], [2, 0, "#3dd6a3"], [3, 0, "#3dd6a3"], [4, 0, "#ff7ab8"],
  [5, 0, "#ffb547"], [6, 0, "#ffb547"], [7, 0, "#ffb547"], [9, 0, "#b6e04c"], [10, 0, "#b6e04c"],
  [11, 0, "#ff6b5e"], [12, 0, "#4cb8ff"],
  [0, 1, "#5b7cff"], [2, 1, "#3dd6a3"], [3, 1, "#3dd6a3"], [4, 1, "#ff7ab8"], [5, 1, "#ff7ab8"],
  [6, 1, "#ffb547"], [9, 1, "#b6e04c"], [11, 1, "#ff6b5e"], [12, 1, "#4cb8ff"],
  [0, 2, "#5b7cff"], [4, 2, "#ff7ab8"], [9, 2, "#b6e04c"], [11, 2, "#ff6b5e"], [12, 2, "#4cb8ff"],
  [11, 3, "#ff6b5e"], [12, 3, "#4cb8ff"],
];

/** Squares of the snake in the Snake picture, as [column, row] on a 16px grid. */
const SNAKE_BODY: Array<[number, number]> = [
  [4, 8], [5, 8], [6, 8], [7, 8], [8, 8], [8, 7], [8, 6], [8, 5], [9, 5], [10, 5], [11, 5], [12, 5],
  [12, 6], [12, 7], [13, 7], [14, 7],
];

const MINE_NUMBERS: Array<[number, number, string, string]> = [
  [1, 1, "1", "#3478f6"], [2, 1, "1", "#3478f6"], [3, 1, "2", "#2a9d5c"],
  [1, 2, "1", "#3478f6"], [3, 2, "3", "#e5484d"], [4, 2, "2", "#2a9d5c"],
  [2, 3, "1", "#3478f6"], [3, 3, "2", "#2a9d5c"],
];

const ART: Record<GameId, ReactNode> = {
  blocks: (
    <>
      <defs>
        <linearGradient id="art-blocks-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#141a3a" />
          <stop offset="1" stopColor="#090c1c" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-blocks-bg)" />
      {Array.from({ length: 14 }, (_, i) => (
        <line key={`v${i}`} x1={4 + i * BLOCK} y1="0" x2={4 + i * BLOCK} y2="200" stroke="#ffffff" opacity="0.045" />
      ))}
      {Array.from({ length: 9 }, (_, i) => (
        <line key={`h${i}`} x1="0" y1={8 + i * BLOCK} x2="320" y2={8 + i * BLOCK} stroke="#ffffff" opacity="0.045" />
      ))}
      {/* A piece on its way down, with a faint outline of where it will land. */}
      {[[7, 5], [8, 5], [8, 4], [8, 3]].map(([c, r]) => (
        <Block key={`f${c}-${r}`} x={4 + c * BLOCK} y={200 - 8 - (r + 3) * BLOCK} color="#ffb547" />
      ))}
      {[[7, 2], [8, 2], [8, 1], [8, 0]].map(([c, r]) => (
        <rect
          key={`g${c}-${r}`}
          x={4 + c * BLOCK + 2}
          y={200 - 8 - (r + 1) * BLOCK + 2}
          width="20"
          height="20"
          rx="4"
          fill="none"
          stroke="#ffb547"
          strokeWidth="1.500"
          opacity="0.45"
        />
      ))}
      {STACK.map(([c, r, color]) => (
        <Block key={`s${c}-${r}`} x={4 + c * BLOCK} y={200 - 8 - (r + 1) * BLOCK} color={color} />
      ))}
    </>
  ),

  snake: (
    <>
      <rect width="320" height="200" fill="#a9b89a" />
      {/* The faint dot grid of a small liquid-crystal screen. */}
      <defs>
        <pattern id="art-snake-dots" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect x="1" y="1" width="14" height="14" rx="2" fill="#1f2a1c" opacity="0.055" />
        </pattern>
      </defs>
      <rect width="320" height="200" fill="url(#art-snake-dots)" />
      {SNAKE_BODY.map(([c, r], i) => (
        <rect
          key={i}
          x={c * 16 + 1.500}
          y={r * 16 + 1.500}
          width="13"
          height="13"
          rx="2"
          fill="#1f2a1c"
          opacity={i === SNAKE_BODY.length - 1 ? 1 : 0.86}
        />
      ))}
      {/* Food: a small plus shape. */}
      <g fill="#1f2a1c">
        <rect x={17 * 16 + 5.500} y={7 * 16 + 1.500} width="5" height="13" rx="1" />
        <rect x={17 * 16 + 1.500} y={7 * 16 + 5.500} width="13" height="5" rx="1" />
      </g>
      <rect x="10" y="10" width="300" height="180" rx="6" fill="none" stroke="#1f2a1c" strokeWidth="2" opacity="0.5" />
    </>
  ),

  minesweeper: (
    <>
      <rect width="320" height="200" fill="#cfd6df" />
      <g transform="translate(40 -8)">
        {Array.from({ length: 6 }, (_, row) =>
          Array.from({ length: 6 }, (_, col) => {
            const open =
              (row >= 1 && row <= 3 && col >= 1 && col <= 4 && !(row === 3 && col === 4) && !(row === 1 && col === 4)) ||
              (row === 2 && col === 2);
            return (
              <rect
                key={`${row}-${col}`}
                x={col * 40 + 2}
                y={row * 40 + 2}
                width="36"
                height="36"
                rx="7"
                fill={open ? "#eef1f5" : "#8f9bab"}
              />
            );
          }),
        )}
        {MINE_NUMBERS.map(([col, row, text, color]) => (
          <text
            key={`${col}-${row}`}
            x={col * 40 + 20}
            y={row * 40 + 28}
            textAnchor="middle"
            fontFamily="ui-rounded, -apple-system, Helvetica, Arial, sans-serif"
            fontWeight="700"
            fontSize="22"
            fill={color}
          >
            {text}
          </text>
        ))}
        {/* A flag on one covered square. */}
        <g transform="translate(160 40)">
          <path d="M16 30V9" stroke="#1d2530" strokeWidth="2.500" strokeLinecap="round" />
          <path d="M16 9h13l-3.500 5 3.500 5H16z" fill="#e5484d" />
        </g>
      </g>
    </>
  ),

  tictactoe: (
    <>
      <rect width="320" height="200" fill="#f6f1e4" />
      {Array.from({ length: 9 }, (_, i) => (
        <line key={i} x1="0" y1={14 + i * 22} x2="320" y2={14 + i * 22} stroke="#7aa7d6" strokeWidth="1" opacity="0.35" />
      ))}
      <line x1="34" y1="0" x2="34" y2="200" stroke="#e5484d" strokeWidth="1" opacity="0.4" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* The grid, slightly uneven like pen on paper. */}
        <g stroke="#27324a" strokeWidth="4">
          <path d="M139 28c1 48-2 97 1 146" />
          <path d="M187 26c-2 50 2 98-1 148" />
          <path d="M92 76c47-2 95 2 143-1" />
          <path d="M91 124c48 2 96-2 145 1" />
        </g>
        <g stroke="#d6453d" strokeWidth="5">
          <path d="M102 38l26 26M128 38l-26 26" />
          <path d="M150 87l26 26M176 87l-26 26" />
          <path d="M198 136l26 26M224 136l-26 26" />
        </g>
        <g stroke="#2f6fd0" strokeWidth="5">
          <circle cx="211" cy="51" r="14" />
          <circle cx="115" cy="149" r="14" />
        </g>
        <path d="M96 30 232 170" stroke="#27324a" strokeWidth="3" opacity="0.55" />
      </g>
    </>
  ),
};
