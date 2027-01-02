import type { ReactNode } from "react";
import { PIECE_COLORS, bevelPolygons, bevelShades, svgPoints } from "../games/blocks/look";
import type { GameId } from "../games/meta";
import { CACTUS_LARGE, CACTUS_SMALL, CLOUD, DINO_RUN, BIRD } from "../games/dino/sprites";
import { BEETLE_FRAMES, FRUITS, HERO_FRAMES, HERO_PALETTE, beetlePalette, FRIGHTENED_PALETTE, FRIGHTENED_FACE } from "../games/pacman/sprites";
import type { Palette, Sprite } from "../games/pixel/sprite";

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

/** Draws one of the games' pixel sprites as SVG squares, so the pictures match the games exactly. */
function SpriteArt({ sprite, palette, x, y, scale }: { sprite: Sprite; palette: Palette; x: number; y: number; scale: number }) {
  const rects: ReactNode[] = [];
  sprite.rows.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      const key = row[c];
      let end = c + 1;
      while (end < row.length && row[end] === key) end += 1;
      const fill = key === "." ? undefined : palette[key];
      if (fill) {
        rects.push(<rect key={`${r}-${c}`} x={x + c * scale} y={y + r * scale} width={(end - c) * scale + 0.15} height={scale + 0.15} fill={fill} />);
      }
      c = end;
    }
  });
  return <g shapeRendering="crispEdges">{rects}</g>;
}

const SUDOKU_ROWS = ["53..7....", "6..195...", ".98....6.", "8...6...3", "4..8.3..1", "7...2...6"];
const SUDOKU_PEN: Record<string, string> = { "0,2": "4", "1,1": "7", "1,2": "2", "2,0": "1" };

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
  pacman: (
    <>
      <rect width="320" height="200" fill="#000000" />
      <g fill="none" stroke="#2121ff" strokeWidth="2.500" strokeLinejoin="round">
        <rect x="8" y="8" width="304" height="184" rx="10" />
        <rect x="14" y="14" width="292" height="172" rx="6" />
        <rect x="46" y="46" width="70" height="26" rx="5" />
        <rect x="204" y="46" width="70" height="26" rx="5" />
        <rect x="46" y="128" width="228" height="26" rx="5" />
        <path d="M150 46h20v50h-20z" />
      </g>
      {Array.from({ length: 24 }, (_, i) => (
        <rect key={`d${i}`} x={32 + i * 11} y="98" width="3.500" height="3.500" fill="#ffb8ae" />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <rect key={`v${i}`} x="30" y={36 + i * 11} width="3.500" height="3.500" fill="#ffb8ae" />
      ))}
      <circle cx="31" cy="170" r="6" fill="#ffb8ae" />
      <circle cx="289" cy="30" r="6" fill="#ffb8ae" />
      <SpriteArt sprite={HERO_FRAMES[2]} palette={HERO_PALETTE} x={82} y={82} scale={2.600} />
      <rect x={82 + 3 * 2.600} y={82 + 4 * 2.600} width="5" height="5" fill="#1c2166" />
      <rect x={82 + 9 * 2.600} y={82 + 4 * 2.600} width="5" height="5" fill="#1c2166" />
      <SpriteArt sprite={BEETLE_FRAMES[0]} palette={FRIGHTENED_PALETTE} x={150} y={82} scale={2.600} />
      <SpriteArt sprite={FRIGHTENED_FACE} palette={{ F: "#ffd0b8" }} x={150} y={82} scale={2.600} />
      <SpriteArt sprite={BEETLE_FRAMES[1]} palette={beetlePalette(0)} x={206} y={82} scale={2.600} />
      <rect x={206 + 2 * 2.600} y={82 + 5 * 2.600} width="5" height="5" fill="#1c2166" />
      <rect x={206 + 8 * 2.600} y={82 + 5 * 2.600} width="5" height="5" fill="#1c2166" />
      <SpriteArt sprite={FRUITS[0].sprite} palette={FRUITS[0].palette} x={262} y={86} scale={2.400} />
    </>
  ),

  dino: (
    <>
      <rect width="320" height="200" fill="#ffffff" />
      <SpriteArt sprite={CLOUD} palette={{ C: "#d4d4d4" }} x={150} y={34} scale={2.500} />
      <SpriteArt sprite={CLOUD} palette={{ C: "#d4d4d4" }} x={40} y={60} scale={2} />
      <rect x="0" y="152" width="320" height="2" fill="#535353" />
      {[14, 62, 103, 150, 211, 260, 300].map((x, i) => (
        <rect key={x} x={x} y={i % 2 ? 160 : 164} width={i % 3 ? 4 : 7} height="2" fill="#535353" />
      ))}
      <SpriteArt sprite={DINO_RUN[0]} palette={{ G: "#535353", W: "#ffffff" }} x={28} y={106} scale={3} />
      <SpriteArt sprite={CACTUS_SMALL} palette={{ G: "#535353" }} x={170} y={103} scale={3} />
      <SpriteArt sprite={CACTUS_LARGE} palette={{ G: "#535353" }} x={240} y={82} scale={3} />
      <SpriteArt sprite={BIRD[0]} palette={{ G: "#535353" }} x={250} y={22} scale={2.500} />
      <text x="300" y="22" textAnchor="end" fontFamily="ui-monospace, Menlo, monospace" fontSize="14" fontWeight="700" fill="#535353">
        HI 00420 00137
      </text>
    </>
  ),

  sudoku: (
    <>
      <rect width="320" height="200" fill="#f3efe4" />
      <g transform="translate(52 -26)">
        {SUDOKU_ROWS.map((row, r) =>
          [...row].map((ch, c) => {
            const pen = SUDOKU_PEN[`${r},${c}`];
            const text = ch !== "." ? ch : pen;
            return text ? (
              <text
                key={`${r}-${c}`}
                x={c * 24 + 12}
                y={r * 24 + 50}
                textAnchor="middle"
                fontFamily={pen ? "'Bradley Hand', 'Comic Sans MS', cursive" : "Georgia, serif"}
                fontWeight={pen ? "400" : "700"}
                fontSize="17"
                fill={pen ? "#1d3f9e" : "#111111"}
              >
                {text}
              </text>
            ) : null;
          }),
        )}
        <rect x="24" y="56" width="24" height="24" fill="#2850a0" opacity="0.2" />
        {Array.from({ length: 10 }, (_, i) => (
          <g key={i} stroke="#111111" strokeWidth={i % 3 ? 0.8 : 2.500} opacity={i % 3 ? 0.5 : 1}>
            <line x1={i * 24} y1="32" x2={i * 24} y2="248" />
            <line x1="0" y1={32 + i * 24} x2="216" y2={32 + i * 24} />
          </g>
        ))}
      </g>
    </>
  ),

  dots: (
    <>
      <rect width="320" height="200" fill="#f6f1e4" />
      <defs>
        <pattern id="art-dots-grid" width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M12 0H0V12" fill="none" stroke="#7aa7d6" strokeWidth="0.8" opacity="0.45" />
        </pattern>
      </defs>
      <rect width="320" height="200" fill="url(#art-dots-grid)" />
      <g strokeLinecap="round" strokeWidth="4" fill="none">
        <path d="M70 40H126M70 40V96M70 96H126M126 40V96" stroke="#2f6fd0" />
        <path d="M126 40H182M182 40V96M126 96H182" stroke="#d6453d" />
        <path d="M182 96H238M238 96V152M70 152H126" stroke="#2f6fd0" />
        <path d="M182 40H238M126 96V152" stroke="#d6453d" />
      </g>
      <text x="98" y="78" textAnchor="middle" fontFamily="'Bradley Hand', 'Comic Sans MS', cursive" fontWeight="700" fontSize="30" fill="#2f6fd0">N</text>
      <text x="154" y="78" textAnchor="middle" fontFamily="'Bradley Hand', 'Comic Sans MS', cursive" fontWeight="700" fontSize="30" fill="#d6453d">C</text>
      {Array.from({ length: 20 }, (_, i) => (
        <circle key={i} cx={70 + (i % 5) * 56} cy={40 + Math.floor(i / 5) * 56} r="4.500" fill="#27324a" />
      ))}
    </>
  ),

  blackjack: (
    <>
      <defs>
        <radialGradient id="art-bj-felt" cx="0.5" cy="0.2" r="0.9">
          <stop offset="0" stopColor="#23934f" />
          <stop offset="1" stopColor="#0c4f26" />
        </radialGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-bj-felt)" />
      <path id="art-bj-arc" d="M40 120 A 140 90 0 0 0 280 120" fill="none" />
      <text fontFamily="Georgia, serif" fontWeight="700" fontSize="13" fill="#f3e7b2" letterSpacing="1.500">
        <textPath href="#art-bj-arc" startOffset="50%" textAnchor="middle">
          BLACKJACK PAYS 3 TO 2
        </textPath>
      </text>
      <g transform="translate(112 22) rotate(-8)">
        <rect width="62" height="86" rx="6" fill="#ffffff" stroke="#00000022" />
        <text x="9" y="20" fontFamily="Georgia, serif" fontWeight="700" fontSize="17" fill="#111111">A</text>
        <text x="31" y="56" textAnchor="middle" fontSize="34" fill="#111111">♠</text>
      </g>
      <g transform="translate(150 20) rotate(7)">
        <rect width="62" height="86" rx="6" fill="#ffffff" stroke="#00000022" />
        <text x="9" y="20" fontFamily="Georgia, serif" fontWeight="700" fontSize="17" fill="#c8102e">K</text>
        <rect x="14" y="22" width="34" height="46" rx="3" fill="#fff8e6" stroke="#c8102e" strokeWidth="1.500" />
        <text x="31" y="52" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="22" fill="#c8102e">K</text>
      </g>
      {[
        ["#d6322b", 118],
        ["#2e9a4a", 160],
        ["#1b1b1b", 202],
      ].map(([color, x]) => (
        <g key={x} transform={`translate(${x} 166)`}>
          <circle r="17" fill={color as string} />
          <circle r="17" fill="none" stroke="#f4f1ea" strokeWidth="5" strokeDasharray="6 5" />
          <circle r="9" fill="none" stroke="#ffffffaa" strokeWidth="1.200" />
        </g>
      ))}
    </>
  ),
  rps: (
    <>
      <defs>
        <radialGradient id="art-rps-bg" cx="0.5" cy="0.5" r="0.75">
          <stop offset="0" stopColor="#3b2a7a" />
          <stop offset="1" stopColor="#140d33" />
        </radialGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-rps-bg)" />
      <path d="M160 0L178 86L260 60L190 110L250 200H70L130 110L60 60L142 86Z" fill="#ffffff" opacity="0.05" />
      <text x="88" y="128" textAnchor="middle" fontSize="76">✊</text>
      <text x="232" y="128" textAnchor="middle" fontSize="76" transform="translate(464 0) scale(-1 1)">✌️</text>
      <text x="160" y="112" textAnchor="middle" fontFamily="'Arial Black', Impact, sans-serif" fontWeight="900" fontSize="26" fill="#ffd34d" stroke="#140d33" strokeWidth="4" paintOrder="stroke">VS</text>
    </>
  ),

  hangman: (
    <>
      <rect width="320" height="200" fill="#fbf8ef" />
      {Array.from({ length: 9 }, (_, i) => (
        <line key={i} x1="0" x2="320" y1={24 + i * 22} y2={24 + i * 22} stroke="#9cc0e6" strokeWidth="0.8" />
      ))}
      <line x1="40" x2="40" y1="0" y2="200" stroke="#e39a9a" strokeWidth="1" />
      <g stroke="#2d2a26" strokeWidth="3.500" strokeLinecap="round" fill="none">
        <path d="M70 176H150M96 176V28H160V48" />
        <path d="M96 60L120 28" />
        <circle cx="160" cy="62" r="14" />
        <path d="M160 76V118M160 88L142 104M160 88L178 104" />
      </g>
      <g fontFamily="'Bradley Hand', 'Comic Sans MS', cursive" fontWeight="700" fontSize="24" fill="#2d2a26" textAnchor="middle">
        {["A", "", "P", "", "E"].map((letter, i) => (
          <g key={i}>
            <text x={206 + i * 22} y="160">{letter}</text>
            <line x1={197 + i * 22} x2={215 + i * 22} y1="166" y2="166" stroke="#2d2a26" strokeWidth="2.500" strokeLinecap="round" />
          </g>
        ))}
      </g>
    </>
  ),

  connect4: (
    <>
      <rect width="320" height="200" fill="#dbe9ff" />
      <defs>
        <mask id="art-c4-holes">
          <rect x="52" y="22" width="216" height="186" rx="14" fill="#ffffff" />
          {Array.from({ length: 35 }, (_, i) => (
            <circle key={i} cx={76 + (i % 7) * 28} cy={46 + Math.floor(i / 7) * 30} r="11" fill="#000000" />
          ))}
        </mask>
      </defs>
      {[
        [0, 4, "#ffd21f"], [1, 4, "#e8363b"], [1, 3, "#ffd21f"], [2, 4, "#e8363b"], [2, 3, "#e8363b"], [2, 2, "#ffd21f"],
        [3, 4, "#ffd21f"], [3, 3, "#e8363b"], [3, 2, "#e8363b"], [3, 1, "#ffd21f"], [4, 4, "#e8363b"], [5, 4, "#ffd21f"],
      ].map(([col, row, color]) => (
        <circle key={`${col}-${row}`} cx={76 + (col as number) * 28} cy={46 + (row as number) * 30} r="12" fill={color as string} />
      ))}
      <rect x="52" y="22" width="216" height="186" rx="14" fill="#1f5fe0" mask="url(#art-c4-holes)" />
      <circle cx="160" cy="12" r="12" fill="#e8363b" opacity="0.9" />
    </>
  ),

  battleship: (
    <>
      <rect width="320" height="200" fill="#04201c" />
      <defs>
        <pattern id="art-bs-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" fill="none" stroke="#2fe39a" strokeWidth="0.8" opacity="0.35" />
        </pattern>
        <radialGradient id="art-bs-sweep" cx="0" cy="0" r="1">
          <stop offset="0" stopColor="#2fe39a" stopOpacity="0.5" />
          <stop offset="1" stopColor="#2fe39a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-bs-grid)" />
      <circle cx="160" cy="100" r="80" fill="none" stroke="#2fe39a" strokeOpacity="0.35" />
      <circle cx="160" cy="100" r="46" fill="none" stroke="#2fe39a" strokeOpacity="0.35" />
      <path d="M160 100L240 100A80 80 0 0 0 216 44Z" fill="#2fe39a" opacity="0.28" />
      <g fill="#8fa3a0" stroke="#d6e2df" strokeWidth="1">
        <path d="M60 60H156L166 70L156 80H60L54 70Z" />
        <rect x="90" y="64" width="26" height="12" rx="2" fill="#6b7d7a" />
      </g>
      <g fill="#8fa3a0" stroke="#d6e2df" strokeWidth="1">
        <path d="M200 120V176L210 186L220 176V120L210 112Z" />
      </g>
      <circle cx="134" cy="70" r="7" fill="#ff5a36" />
      <circle cx="134" cy="70" r="12" fill="none" stroke="#ffb03a" strokeWidth="2" />
      <circle cx="210" cy="150" r="7" fill="#ff5a36" />
      {[
        [40, 140], [100, 160], [260, 40], [280, 120],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="4" fill="none" stroke="#c9f7e4" strokeWidth="1.500" />
      ))}
    </>
  ),

  blockblast: (
    <>
      <defs>
        <radialGradient id="art-bb-bg" cx="0.5" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#2a3a8c" />
          <stop offset="1" stopColor="#0b1030" />
        </radialGradient>
        <linearGradient id="art-bb-shine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-bb-bg)" />
      <rect x="88" y="16" width="144" height="144" rx="10" fill="#1c2766" />
      {Array.from({ length: 64 }, (_, i) => (
        <rect key={i} x={93 + (i % 8) * 17} y={21 + Math.floor(i / 8) * 17} width="15" height="15" rx="3" fill="#000000" opacity="0.22" />
      ))}
      {(
        [
          [0, 7, "#ff4d5e"], [1, 7, "#ff4d5e"], [2, 7, "#ff9a2e"], [3, 7, "#ff9a2e"], [4, 7, "#4fd36a"], [5, 7, "#31c4f3"], [6, 7, "#31c4f3"],
          [0, 6, "#ffd23f"], [1, 6, "#ffd23f"], [5, 6, "#c05cff"], [6, 6, "#c05cff"], [7, 6, "#5b6cff"],
          [0, 5, "#ffd23f"], [6, 5, "#c05cff"], [7, 5, "#5b6cff"], [7, 4, "#5b6cff"], [3, 4, "#4fd36a"], [3, 3, "#4fd36a"], [4, 3, "#4fd36a"],
        ] as Array<[number, number, string]>
      ).map(([col, row, color]) => (
        <g key={`${col}-${row}`}>
          <rect x={93 + col * 17} y={21 + row * 17} width="15" height="15" rx="3" fill={color} />
          <rect x={93 + col * 17} y={21 + row * 17} width="15" height="15" rx="3" fill="url(#art-bb-shine)" />
        </g>
      ))}
      <g transform="translate(212 150) rotate(-10)">
        {[
          [0, 0], [1, 0], [2, 0], [0, 1],
        ].map(([c, r]) => (
          <g key={`${c}-${r}`}>
            <rect x={c * 19} y={r * 19} width="17" height="17" rx="3" fill="#ff9a2e" />
            <rect x={c * 19} y={r * 19} width="17" height="17" rx="3" fill="url(#art-bb-shine)" />
          </g>
        ))}
      </g>
    </>
  ),
  pong: (
    <>
      <rect width="320" height="200" fill="#000000" />
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} x="158" y={6 + i * 20} width="4" height="12" fill="#ffffff" />
      ))}
      {[
        ["####", "#..#", "#..#", "#..#", "####"],
        ["..#.", "..#.", "..#.", "..#.", "..#."],
      ].map((digit, d) =>
        digit.flatMap((row, r) =>
          row.split("").map((cell, c) =>
            cell === "#" ? <rect key={`${d}-${r}-${c}`} x={(d === 0 ? 106 : 186) + c * 7} y={18 + r * 7} width="7" height="7" fill="#ffffff" /> : null,
          ),
        ),
      )}
      <rect x="28" y="92" width="7" height="42" fill="#ffffff" />
      <rect x="285" y="58" width="7" height="42" fill="#ffffff" />
      <rect x="212" y="120" width="8" height="8" fill="#ffffff" />
      <rect x="196" y="128" width="8" height="8" fill="#ffffff" opacity="0.25" />
    </>
  ),
  survival: (
    <>
      <defs>
        <linearGradient id="art-sr-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3d8df5" />
          <stop offset="1" stopColor="#cfeaff" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-sr-sky)" />
      <rect y="168" width="320" height="32" fill="#1aa6c9" />
      {Array.from({ length: 30 }, (_, i) => {
        const row = Math.floor(i / 6);
        const col = i % 6;
        const gone = [8, 14, 15, 21].includes(i);
        const x = 48 + col * 40 + (row % 2) * 20;
        const y = 74 + row * 17;
        const colours = ["#ffd84d", "#ff8fb1", "#7fd8ff"];
        return gone ? null : (
          <g key={i}>
            <path d={`M${x - 20} ${y}L${x} ${y - 9}L${x + 20} ${y}L${x + 20} ${y + 8}L${x} ${y + 17}L${x - 20} ${y + 8}Z`} fill="#00000033" />
            <path d={`M${x - 20} ${y - 4}L${x} ${y - 13}L${x + 20} ${y - 4}L${x} ${y + 5}Z`} fill={colours[(row + col) % 3]} />
            <path d={`M${x - 20} ${y - 4}L${x} ${y + 5}L${x} ${y + 12}L${x - 20} ${y + 3}Z`} fill="#00000022" />
          </g>
        );
      })}
      <g transform="translate(150 92)">
        <ellipse cx="0" cy="14" rx="20" ry="6" fill="#00000033" />
        <rect x="-18" y="-4" width="36" height="14" rx="4" fill="#ff5a4e" />
        <rect x="-9" y="-13" width="18" height="11" rx="3" fill="#1c2a44" />
        <circle cx="-11" cy="11" r="5" fill="#1b1b1f" />
        <circle cx="11" cy="11" r="5" fill="#1b1b1f" />
      </g>
      <g transform="translate(226 118) rotate(-12)">
        <rect x="-16" y="-4" width="32" height="13" rx="4" fill="#3d8bff" />
        <rect x="-8" y="-12" width="16" height="10" rx="3" fill="#1c2a44" />
        <circle cx="-10" cy="10" r="4.500" fill="#1b1b1f" />
        <circle cx="10" cy="10" r="4.500" fill="#1b1b1f" />
      </g>
      <g transform="translate(150 60)" fill="#ffcc33">
        <path d="M-12 8L-14 -6L-6 1L0 -9L6 1L14 -6L12 8Z" />
      </g>
    </>
  ),
  pinball: (
    <>
      <defs>
        <radialGradient id="art-pb-space" cx="50%" cy="30%" r="80%">
          <stop offset="0" stopColor="#2a1470" />
          <stop offset="1" stopColor="#05020f" />
        </radialGradient>
        <linearGradient id="art-pb-field" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d0f52" />
          <stop offset="1" stopColor="#0a0526" />
        </linearGradient>
        <radialGradient id="art-pb-hole" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#000" />
          <stop offset="0.32" stopColor="#000" />
          <stop offset="0.38" stopColor="#ffe2a8" />
          <stop offset="0.6" stopColor="#ff2bd6" stopOpacity="0.8" />
          <stop offset="1" stopColor="#7b3cff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="art-pb-ball" cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#aab3c8" />
          <stop offset="1" stopColor="#3a4058" />
        </radialGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-pb-space)" />
      {[[30, 30], [290, 40], [60, 170], [270, 160], [20, 110], [300, 100], [250, 20], [80, 60]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.6 : 1} fill="#fff" opacity="0.8" />
      ))}
      <path d="M112 18 Q160 2 208 18 L252 196 L68 196 Z" fill="url(#art-pb-field)" stroke="#38e8ff" strokeWidth="2.5" />
      <ellipse cx="160" cy="96" rx="26" ry="16" fill="url(#art-pb-hole)" />
      <circle cx="140" cy="48" r="11" fill="#ff5a2a" stroke="#fff" strokeWidth="2" />
      <circle cx="180" cy="48" r="11" fill="#2e8bff" stroke="#fff" strokeWidth="2" />
      <circle cx="160" cy="66" r="11" fill="#ffc23a" stroke="#fff" strokeWidth="2" />
      <path d="M96 150 L130 128 L130 118 L96 136 Z" fill="#ff4fd8" opacity="0.8" />
      <path d="M224 150 L190 128 L190 118 L224 136 Z" fill="#ff4fd8" opacity="0.8" />
      <path d="M118 172 L150 182 Q154 186 150 188 L116 180 Q110 176 118 172 Z" fill="#f7f7ff" stroke="#e8243a" strokeWidth="2" />
      <path d="M202 172 L170 182 Q166 186 170 188 L204 180 Q210 176 202 172 Z" fill="#f7f7ff" stroke="#e8243a" strokeWidth="2" />
      <circle cx="176" cy="132" r="8" fill="url(#art-pb-ball)" />
      <circle cx="160" cy="124" r="3" fill="#3dff8a" />
      <circle cx="160" cy="150" r="4" fill="#ff3048" />
    </>
  ),
  stack: (
    <>
      <defs>
        <linearGradient id="art-st-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffb8c6" />
          <stop offset="1" stopColor="#8fb6ff" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#art-st-sky)" />
      {Array.from({ length: 7 }, (_, i) => {
        const y = 170 - i * 18;
        const hue = 330 + i * 8;
        const w = i === 6 ? 46 : 60 - i * 1.5;
        const x = 160 + (i % 2 ? 4 : -3);
        return (
          <g key={i}>
            <path d={`M${x - w} ${y}L${x} ${y + 18}L${x} ${y + 30}L${x - w} ${y + 12}Z`} fill={`hsl(${hue % 360} 55% 52%)`} />
            <path d={`M${x} ${y + 18}L${x + w} ${y}L${x + w} ${y + 12}L${x} ${y + 30}Z`} fill={`hsl(${hue % 360} 55% 44%)`} />
            <path d={`M${x - w} ${y}L${x} ${y - 18}L${x + w} ${y}L${x} ${y + 18}Z`} fill={`hsl(${hue % 360} 60% 66%)`} />
          </g>
        );
      })}
      <g transform="translate(206 38)">
        <path d="M-40 0L0 -20L40 0L0 20Z" fill="hsl(30 65% 70%)" />
        <path d="M-40 0L0 20L0 32L-40 12Z" fill="hsl(30 55% 55%)" />
        <path d="M0 20L40 0L40 12L0 32Z" fill="hsl(30 55% 48%)" />
      </g>
    </>
  ),
  bricks: (
    <>
      <rect width="320" height="200" fill="#000" />
      {["#d8262e", "#d8262e", "#e88a1c", "#e88a1c", "#20a84a", "#20a84a", "#e8d52a", "#e8d52a"].map((colour, row) =>
        Array.from({ length: 14 }, (_, col) =>
          (row === 6 && col > 4 && col < 8) || (row === 7 && col > 3 && col < 9) ? null : (
            <rect key={`${row}-${col}`} x={6 + col * 22} y={30 + row * 9} width="20" height="7" fill={colour} />
          ),
        ),
      )}
      <rect x="150" y="128" width="7" height="7" fill="#fff" />
      <rect x="120" y="176" width="64" height="8" rx="2" fill="#2f8fff" />
      <text x="20" y="20" fill="#d9d9d9" fontFamily="monospace" fontSize="14" fontWeight="bold">124</text>
    </>
  ),
  poker: (
    <>
      <rect width="320" height="200" fill="#0b120f" />
      <ellipse cx="160" cy="104" rx="140" ry="80" fill="#5a3418" />
      <ellipse cx="160" cy="104" rx="128" ry="70" fill="#17784a" />
      {[["A", "♠", 104, false], ["K", "♥", 134, true], ["Q", "♦", 164, true], ["J", "♣", 194, false], ["10", "♠", 224, false]].map(([rank, suit, x, red]) => (
        <g key={String(x)} transform={`translate(${Number(x) - 14} 80)`}>
          <rect width="28" height="40" rx="3" fill="#fff" />
          <text x="4" y="13" fontSize="11" fontWeight="bold" fill={red ? "#c8102e" : "#111"}>{String(rank)}</text>
          <text x="14" y="30" fontSize="14" textAnchor="middle" fill={red ? "#c8102e" : "#111"}>{String(suit)}</text>
        </g>
      ))}
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={150 + i * 6} cy={148 - i * 3} r="9" fill={["#c8102e", "#2b63c6", "#111"][i]} stroke="#fff" strokeWidth="2" strokeDasharray="3 3" />
      ))}
    </>
  ),
  fruit: (
    <>
      <rect width="320" height="200" fill="#9c6035" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} y={i * 50} width="320" height="3" fill="#5a3012" opacity="0.5" />
      ))}
      <circle cx="110" cy="88" r="30" fill="#2f8f3a" />
      <path d="M180 70 a26 26 0 0 1 52 0 Z" fill="#ff9a1f" />
      <path d="M182 70 a24 24 0 0 1 48 0 Z" fill="#ffb347" transform="rotate(20 206 70)" />
      <path d="M190 100 a24 24 0 0 0 48 0 Z" fill="#ffb347" />
      <circle cx="240" cy="140" r="20" fill="#d62a2a" />
      <circle cx="80" cy="150" r="18" fill="#f5d90a" />
      <path d="M40 160 L290 40" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity="0.85" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <circle key={i} cx={200 + i * 9} cy={90 - i * 6} r="4" fill="#ffa526" />
      ))}
    </>
  ),
  hopper: (
    <>
      <rect width="320" height="200" fill="#8fd3ff" />
      <path d="M0 120 L320 60 L320 90 L0 150 Z" fill="#84d461" />
      <path d="M0 150 L320 90 L320 130 L0 190 Z" fill="#4a4f5c" />
      <path d="M0 190 L320 130 L320 160 L0 220 Z" fill="#3aa8ff" />
      <path d="M0 90 L320 30 L320 60 L0 120 Z" fill="#8fe06a" />
      <g transform="translate(70 152) skewY(-10)">
        <rect width="40" height="16" fill="#ff5a4e" />
        <rect x="8" y="-10" width="22" height="12" fill="#ffffff" />
      </g>
      <g transform="translate(200 158) skewY(-10)">
        <rect width="70" height="12" fill="#8a5a32" />
      </g>
      <g transform="translate(150 100)">
        <rect x="-12" y="-14" width="24" height="20" fill="#e8b070" />
        <rect x="-8" y="-6" width="16" height="10" fill="#fff3e0" />
        <rect x="-10" y="-20" width="6" height="6" fill="#e8b070" />
        <rect x="4" y="-20" width="6" height="6" fill="#e8b070" />
        <rect x="-6" y="-10" width="3" height="4" fill="#111" />
        <rect x="3" y="-10" width="3" height="4" fill="#111" />
      </g>
      <g transform="translate(250 66)">
        <rect x="-3" y="0" width="6" height="10" fill="#7a4a28" />
        <rect x="-12" y="-22" width="24" height="24" fill="#3fae4a" />
      </g>
    </>
  ),
  golf: (
    <>
      <rect width="320" height="200" fill="#5fae4a" />
      <path d="M40 60 L280 60 L280 150 L40 150 Z" fill="#2fbf5a" stroke="#a8703e" strokeWidth="10" />
      <circle cx="240" cy="105" r="9" fill="#050505" />
      <rect x="238" y="45" width="3" height="60" fill="#f4f4f4" />
      <path d="M241 45 L270 53 L241 61 Z" fill="#ff3048" />
      <circle cx="90" cy="110" r="7" fill="#fff" />
      <path d="M97 110 L200 106" stroke="#fff" strokeWidth="3" strokeDasharray="6 5" />
      <rect x="150" y="60" width="16" height="30" fill="#c9b89a" />
    </>
  ),
  defenders: (
    <>
      <rect width="320" height="200" fill="#05050c" />
      <rect width="320" height="58" fill="#ff3b3b" opacity="0.18" />
      <rect y="150" width="320" height="50" fill="#3dff5a" opacity="0.14" />
      {[0, 1, 2, 3, 4, 5].map((col) =>
        [0, 1, 2].map((row) => (
          <g key={`${col}-${row}`} transform={`translate(${52 + col * 40} ${26 + row * 24})`} fill={row === 0 ? "#ff5a5a" : "#f2f2f2"}>
            <rect x="4" y="0" width="16" height="4" />
            <rect x="0" y="4" width="24" height="6" />
            <rect x="0" y="4" width="4" height="4" fill="#05050c" />
            <rect x="20" y="4" width="4" height="4" fill="#05050c" />
            <rect x="2" y="10" width="4" height="4" />
            <rect x="18" y="10" width="4" height="4" />
          </g>
        )),
      )}
      {[40, 125, 210].map((x) => (
        <path key={x} d={`M${x} 160 h60 v-14 l-8 -8 h-44 l-8 8 Z M${x + 20} 160 v-8 h20 v8 Z`} fill="#3dff5a" fillRule="evenodd" />
      ))}
      <rect x="152" y="120" width="3" height="14" fill="#fff" />
      <path d="M140 188 h28 v-8 h-4 v-5 h-6 v-5 h-8 v5 h-6 v5 h-4 Z" fill="#3dff5a" />
    </>
  ),
  ember: (
    <>
      <rect width="320" height="200" fill="#2b2a1c" />
      {[0, 1, 2, 3, 4, 5, 6].map((r) => (
        <path key={r} d={`M0 ${r * 30} H320`} stroke="#3a3826" strokeWidth="2" />
      ))}
      <rect y="160" width="320" height="40" fill="#8a8260" />
      <rect y="160" width="320" height="5" fill="#6f8f3a" />
      <rect x="70" y="164" width="60" height="36" fill="#ff5a1a" />
      <rect x="70" y="164" width="60" height="6" fill="#ffb347" />
      <rect x="190" y="164" width="60" height="36" fill="#2a8aff" />
      <rect x="190" y="164" width="60" height="6" fill="#9fe0ff" />
      <g transform="translate(110 112)">
        <rect x="-14" y="6" width="28" height="40" rx="10" fill="#f0621e" />
        <path d="M-14 8 Q-10 -14 -4 -4 Q0 -20 4 -4 Q10 -16 14 8 Z" fill="#ffd23f" />
        <circle cx="-5" cy="18" r="3.5" fill="#fff" />
        <circle cx="5" cy="18" r="3.5" fill="#fff" />
      </g>
      <g transform="translate(210 112)">
        <rect x="-14" y="6" width="28" height="40" rx="10" fill="#2f8fe8" />
        <path d="M-14 8 Q-8 -6 -2 2 Q4 -10 14 8 Z" fill="#c8f0ff" />
        <circle cx="-5" cy="18" r="3.5" fill="#fff" />
        <circle cx="5" cy="18" r="3.5" fill="#fff" />
      </g>
      <path d="M160 40 l10 14 l-10 14 l-10 -14 Z" fill="#ff3048" />
      <path d="M190 52 l8 11 l-8 11 l-8 -11 Z" fill="#2f8fff" />
    </>
  ),
  swarm: (
    <>
      <rect width="320" height="200" fill="#02020a" />
      {[[30, 20], [90, 160], [150, 40], [270, 120], [300, 30], [60, 100], [220, 180], [180, 90]].map(([x, y], i) => (
        <rect key={i} x={x} y={y} width="2" height="2" fill={["#fff", "#ff5a5a", "#5af0ff", "#ffe23f"][i % 4]} />
      ))}
      {[100, 140, 180, 220].map((x) => (
        <g key={x} transform={`translate(${x - 11} 22)`} fill="#3acf5a">
          <rect x="4" y="0" width="14" height="6" />
          <rect x="0" y="6" width="22" height="6" />
          <rect x="6" y="3" width="3" height="3" fill="#ffd23f" />
          <rect x="13" y="3" width="3" height="3" fill="#ffd23f" />
        </g>
      ))}
      {[70, 110, 150, 190, 230].map((x) => (
        <g key={x} transform={`translate(${x - 10} 50)`}>
          <rect x="4" y="0" width="12" height="12" fill="#ff3048" />
          <rect x="0" y="2" width="4" height="6" fill="#f4f4f4" />
          <rect x="16" y="2" width="4" height="6" fill="#f4f4f4" />
        </g>
      ))}
      <path d="M220 110 L190 175 L250 175 Z" fill="rgba(90,180,255,0.5)" />
      <g transform="translate(210 95)" fill="#3acf5a">
        <rect x="0" y="4" width="20" height="8" />
        <rect x="4" y="0" width="12" height="4" />
      </g>
      <g transform="translate(140 160)">
        <rect x="8" y="0" width="4" height="10" fill="#f4f4f4" />
        <rect x="4" y="8" width="12" height="10" fill="#f4f4f4" />
        <rect x="0" y="14" width="20" height="6" fill="#f4f4f4" />
        <rect x="2" y="8" width="2" height="6" fill="#ff3048" />
        <rect x="16" y="8" width="2" height="6" fill="#ff3048" />
      </g>
      <rect x="149" y="120" width="2" height="10" fill="#fff" />
    </>
  ),
  noodle: (
    <>
      <rect width="320" height="200" fill="#0c0f1e" />
      {[[40, 40, "#ffd23f"], [280, 60, "#ff4f7a"], [90, 170, "#3dff8a"], [250, 160, "#b05aff"], [160, 30, "#35c8ff"], [200, 110, "#ff8a1f"], [60, 110, "#ff5ad8"]].map(([x, y, c], i) => (
        <circle key={i} cx={x as number} cy={y as number} r="5" fill={c as string} />
      ))}
      <path d="M30 150 C 80 60, 140 190, 190 100 S 260 60, 290 110" stroke="#35f2ff" strokeWidth="22" fill="none" strokeLinecap="round" />
      <path d="M30 150 C 80 60, 140 190, 190 100 S 260 60, 290 110" stroke="#1f9ab0" strokeWidth="22" fill="none" strokeLinecap="round" strokeDasharray="12 14" />
      <circle cx="285" cy="104" r="5" fill="#fff" />
      <circle cx="293" cy="114" r="5" fill="#fff" />
      <circle cx="287" cy="104" r="2.4" fill="#111" />
      <circle cx="295" cy="114" r="2.4" fill="#111" />
      <path d="M40 40 C 90 80, 60 120, 120 140" stroke="#ff4f7a" strokeWidth="14" fill="none" strokeLinecap="round" />
    </>
  ),
  brawler: (
    <>
      <defs>
        <linearGradient id="brawlerSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1a4a" />
          <stop offset="0.6" stopColor="#d8583a" />
          <stop offset="1" stopColor="#ffb347" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#brawlerSky)" />
      <circle cx="230" cy="110" r="34" fill="#ffe0a0" />
      <rect y="160" width="320" height="40" fill="#5a3a24" />
      {[20, 60, 100, 140, 180, 220, 260, 300].map((x, i) => (
        <g key={i} fill="#2a1424">
          <circle cx={x} cy={134 - (i % 3) * 4} r="8" />
          <rect x={x - 11} y={140 - (i % 3) * 4} width="22" height="30" />
        </g>
      ))}
      <g stroke="#f4f0e8" strokeLinecap="round" fill="none">
        <path d="M95 160 L108 128 L100 92" strokeWidth="12" stroke="#1a1a3a" />
        <path d="M95 160 L86 128" strokeWidth="12" stroke="#1a1a3a" />
        <path d="M100 92 L96 62" strokeWidth="22" />
        <path d="M98 70 L126 70 L148 66" strokeWidth="9" />
      </g>
      <circle cx="150" cy="66" r="7" fill="#d8262e" />
      <circle cx="94" cy="48" r="11" fill="#e8b890" />
      <path d="M82 44 L88 30 L94 40 L100 28 L104 42 Z" fill="#1a1a1a" />
      <g stroke="#2f7a3a" strokeLinecap="round" fill="none">
        <path d="M228 160 L220 128 L214 96" strokeWidth="12" stroke="#2a2a2a" />
        <path d="M228 160 L240 128" strokeWidth="12" stroke="#2a2a2a" />
        <path d="M214 96 L222 66" strokeWidth="20" />
      </g>
      <path d="M218 74 L196 90" stroke="#c88a60" strokeWidth="9" strokeLinecap="round" />
      <circle cx="226" cy="52" r="11" fill="#c88a60" />
      <path d="M216 48 Q 226 30 236 46 Z" fill="#6a2a1a" />
      <g fill="#fff27a">
        <path d="M168 66 l6 -14 l4 12 l12 -4 l-8 10 l10 6 l-14 0 l-2 12 l-6 -10 l-10 4 l6 -10 z" />
      </g>
    </>
  ),
  cab: (
    <>
      <defs>
        <linearGradient id="cabSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a6ad0" />
          <stop offset="1" stopColor="#bcdcf4" />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#cabSky)" />
      {[[0, 60, 50, "#a8b4c0"], [46, 30, 44, "#c9b8a0"], [86, 70, 40, "#8e9aa8"], [222, 40, 46, "#d8cdb8"], [264, 20, 56, "#9aa890"]].map(([x, y, w, c], i) => (
        <g key={i}>
          <rect x={x as number} y={y as number} width={w as number} height={140} fill={c as string} />
          {Array.from({ length: 8 }, (_, r) => (
            <rect key={r} x={(x as number) + 6} y={(y as number) + 8 + r * 14} width={(w as number) - 12} height={7} fill="#34506a" opacity="0.7" />
          ))}
        </g>
      ))}
      <polygon points="0,200 120,120 200,120 320,200" fill="#4a4c50" />
      <polygon points="156,124 164,124 170,200 150,200" fill="#eeeeea" opacity="0.8" />
      <g transform="translate(160 160)">
        <ellipse cx="0" cy="26" rx="62" ry="8" fill="rgba(0,0,0,0.35)" />
        <path d="M-58 20 L-58 0 Q-56 -8 -44 -10 L-30 -30 Q-26 -34 -18 -34 L20 -34 Q28 -34 32 -30 L44 -10 Q56 -8 58 0 L58 20 Z" fill="#f5c400" />
        <path d="M-26 -12 L-16 -28 L-2 -28 L-2 -12 Z M4 -12 L4 -28 L16 -28 L26 -12 Z" fill="#24384a" />
        <rect x="-14" y="-44" width="28" height="9" rx="2" fill="#ffe66a" stroke="#1a1a1a" strokeWidth="1.5" />
        <text x="0" y="-37" fontSize="8" fontWeight="900" textAnchor="middle" fill="#1a1a1a">TAXI</text>
        <rect x="-50" y="2" width="14" height="6" rx="2" fill="#fffaf0" />
        <rect x="36" y="2" width="14" height="6" rx="2" fill="#fffaf0" />
        <rect x="-58" y="12" width="116" height="6" fill="#2e3034" />
        <circle cx="-38" cy="22" r="11" fill="#141414" />
        <circle cx="38" cy="22" r="11" fill="#141414" />
        <circle cx="-38" cy="22" r="5" fill="#c8ccd2" />
        <circle cx="38" cy="22" r="5" fill="#c8ccd2" />
      </g>
      <g transform="translate(160 40)">
        <path d="M0 -22 L20 0 L8 0 L8 18 L-8 18 L-8 0 L-20 0 Z" fill="#3dff6a" stroke="#0a6a2a" strokeWidth="2" />
      </g>
      <text x="22" y="40" fontSize="26" fontWeight="700" fill="#7dff8a" stroke="#0a2a10" strokeWidth="1">$48</text>
    </>
  ),
};
