import type { ReactNode } from "react";
import { PIECE_COLORS, bevelPolygons, bevelShades, svgPoints } from "../games/blocks/look";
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

/** A classic bevelled block for the Tetris picture, matching the game. */
function Block({ x, y, color }: { x: number; y: number; color: string }) {
  const shapes = bevelPolygons(x + 0.5, y + 0.5, BLOCK - 1, 3.4);
  const shades = bevelShades(color);
  return (
    <g>
      <polygon points={svgPoints(shapes.top)} fill={shades.top} />
      <polygon points={svgPoints(shapes.left)} fill={shades.left} />
      <polygon points={svgPoints(shapes.right)} fill={shades.right} />
      <polygon points={svgPoints(shapes.bottom)} fill={shades.bottom} />
      <polygon points={svgPoints(shapes.face)} fill={color} />
    </g>
  );
}

const BLOCK = 24;
const { I, O, T, S, Z, J, L } = PIECE_COLORS;
/** [column, row from the floor, colour] for the stack in the Tetris picture. */
const STACK: Array<[number, number, string]> = [
  [0, 0, J], [1, 0, J], [2, 0, S], [3, 0, S], [4, 0, Z],
  [5, 0, O], [6, 0, O], [7, 0, L], [9, 0, I], [10, 0, T],
  [11, 0, T], [12, 0, T],
  [0, 1, J], [2, 1, S], [3, 1, L], [4, 1, Z], [5, 1, Z],
  [6, 1, O], [9, 1, I], [11, 1, T], [12, 1, L],
  [0, 2, J], [4, 2, L], [9, 2, I], [11, 2, L], [12, 2, L],
  [9, 3, I], [12, 3, L],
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
          <stop offset="0" stopColor="#151827" />
          <stop offset="1" stopColor="#0b0d16" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-blocks-bg)" />
      {Array.from({ length: 14 }, (_, i) => (
        <line key={`v${i}`} x1={4 + i * BLOCK} y1="0" x2={4 + i * BLOCK} y2="200" stroke="#ffffff" opacity="0.045" />
      ))}
      {Array.from({ length: 9 }, (_, i) => (
        <line key={`h${i}`} x1="0" y1={8 + i * BLOCK} x2="320" y2={8 + i * BLOCK} stroke="#ffffff" opacity="0.045" />
      ))}
      {/* A T piece on its way down, with a faint outline of where it will land. */}
      {[[6, 5], [7, 5], [8, 5], [7, 6]].map(([c, r]) => (
        <Block key={`f${c}-${r}`} x={4 + c * BLOCK} y={200 - 8 - (r + 1) * BLOCK} color={T} />
      ))}
      {[[6, 2], [7, 2], [8, 2], [7, 3]].map(([c, r]) => (
        <rect
          key={`g${c}-${r}`}
          x={4 + c * BLOCK + 2.500}
          y={200 - 8 - (r + 1) * BLOCK + 2.500}
          width={BLOCK - 5}
          height={BLOCK - 5}
          fill={T}
          fillOpacity="0.16"
          stroke={T}
          strokeWidth="1.500"
          strokeOpacity="0.55"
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
      {/* Food: a small apple. */}
      <g transform={`translate(${17 * 16} ${7 * 16})`} fill="#1f2a1c">
        <path d="M8 4.500c-1.400-1.200-5.500-1.300-5.900 3-.300 3.300 2 6.700 3.600 6.800 1 .100 1.500-.500 2.300-.500s1.300.600 2.300.500c1.600-.100 3.900-3.500 3.600-6.800-.400-4.300-4.500-4.200-5.900-3z" />
        <path d="M7.600 4.300c.100-1.300.500-2.300 1.300-3" stroke="#1f2a1c" strokeWidth="1.200" strokeLinecap="round" fill="none" />
        <path d="M9 2.300c1.300-1 2.800-1 3.600-.500-.700 1.100-2.200 1.500-3.600.500z" />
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
