import type { ComponentType } from "react";
import { BlackjackGame } from "./blackjack/BlackjackGame";
import { BlocksGame } from "./blocks/BlocksGame";
import { DinoGame } from "./dino/DinoGame";
import { DotsGame } from "./dots/DotsGame";
import type { GameId } from "./meta";
import { MinesweeperGame } from "./minesweeper/MinesweeperGame";
import { PacmanGame } from "./pacman/PacmanGame";
import { SnakeGame } from "./snake/SnakeGame";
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
};

/** Opens a game inside the shared frame. */
export function PlayGame({ game }: { game: GameId }) {
  const Screen = SCREENS[game];
  return (
    <GameScreen game={game}>
      <Screen />
    </GameScreen>
  );
}
