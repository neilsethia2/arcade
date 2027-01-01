import type { ComponentType } from "react";
import { BattleshipGame } from "./battleship/BattleshipGame";
import { BlackjackGame } from "./blackjack/BlackjackGame";
import { BlockBlastGame } from "./blockblast/BlockBlastGame";
import { BlocksGame } from "./blocks/BlocksGame";
import { Connect4Game } from "./connect4/Connect4Game";
import { DinoGame } from "./dino/DinoGame";
import { DotsGame } from "./dots/DotsGame";
import { HangmanGame } from "./hangman/HangmanGame";
import type { GameId } from "./meta";
import { MinesweeperGame } from "./minesweeper/MinesweeperGame";
import { PacmanGame } from "./pacman/PacmanGame";
import { RpsGame } from "./rps/RpsGame";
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
  rps: RpsGame,
  hangman: HangmanGame,
  connect4: Connect4Game,
  battleship: BattleshipGame,
  blockblast: BlockBlastGame,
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
