import { Suspense, lazy, type ComponentType } from "react";
import { BattleshipGame } from "./battleship/BattleshipGame";
import { BlackjackGame } from "./blackjack/BlackjackGame";
import { BlockBlastGame } from "./blockblast/BlockBlastGame";
import { BlocksGame } from "./blocks/BlocksGame";
import { BricksGame } from "./bricks/BricksGame";
import { Connect4Game } from "./connect4/Connect4Game";
import { DinoGame } from "./dino/DinoGame";
import { DotsGame } from "./dots/DotsGame";
import { HangmanGame } from "./hangman/HangmanGame";
import type { GameId } from "./meta";
import { FruitGame } from "./fruit/FruitGame";
import { MinesweeperGame } from "./minesweeper/MinesweeperGame";
import { PacmanGame } from "./pacman/PacmanGame";
import { PokerGame } from "./poker/PokerGame";
import { PongGame } from "./pong/PongGame";
import { RpsGame } from "./rps/RpsGame";
import { SnakeGame } from "./snake/SnakeGame";
import { DefendersGame } from "./defenders/DefendersGame";
import { EmberGame } from "./ember/EmberGame";
import { SwarmGame } from "./swarm/SwarmGame";
import { NoodleGame } from "./noodle/NoodleGame";
import { BrawlerGame } from "./brawler/BrawlerGame";
import { GameScreen } from "./shared";
import { SudokuGame } from "./sudoku/SudokuGame";
import { TicTacToeGame } from "./tictactoe/TicTacToeGame";
import "./games.css";

/** Which screen belongs to which game. */
const SCREENS: Record<GameId, ComponentType> = {
  blocks: BlocksGame,
  snake: SnakeGame,
  pacman: PacmanGame,
  dino: DinoGame,
  minesweeper: MinesweeperGame,
  sudoku: SudokuGame,
  tictactoe: TicTacToeGame,
  dots: DotsGame,
  blackjack: BlackjackGame,
  rps: RpsGame,
  hangman: HangmanGame,
  connect4: Connect4Game,
  battleship: BattleshipGame,
  blockblast: BlockBlastGame,
  pong: PongGame,
  // The 3D games bring in three.js, so it is only loaded when opened.
  survival: lazy(() => import("./survival/SurvivalGame").then((module) => ({ default: module.SurvivalGame }))),
  bricks: BricksGame,
  poker: PokerGame,
  hopper: lazy(() => import("./hopper/HopperGame").then((module) => ({ default: module.HopperGame }))),
  golf: lazy(() => import("./golf/GolfGame").then((module) => ({ default: module.GolfGame }))),
  fruit: FruitGame,
  cab: lazy(() => import("./cab/CabGame").then((module) => ({ default: module.CabGame }))),
  brawler: BrawlerGame,
  noodle: NoodleGame,
  swarm: SwarmGame,
  ember: EmberGame,
  defenders: DefendersGame,
  stack: lazy(() => import("./stack/StackGame").then((module) => ({ default: module.StackGame }))),
  pinball: lazy(() => import("./pinball/PinballGame").then((module) => ({ default: module.PinballGame }))),
};

/** Opens a game inside the shared frame. */
export function PlayGame({ game }: { game: GameId }) {
  const Screen = SCREENS[game];
  return (
    <GameScreen game={game}>
      <Suspense fallback={<p className="game-loading">Loading…</p>}>
        <Screen />
      </Suspense>
    </GameScreen>
  );
}
