import type { ComponentType } from "react";
import { BlocksGame } from "./blocks/BlocksGame";
import type { GameId } from "./meta";
import { MinesweeperGame } from "./minesweeper/MinesweeperGame";
import { SnakeGame } from "./snake/SnakeGame";
import { GameScreen } from "./shared";
import { TicTacToeGame } from "./tictactoe/TicTacToeGame";
import "./games.css";

/** Which screen belongs to which game. */
const SCREENS: Record<GameId, ComponentType> = {
  blocks: BlocksGame,
  snake: SnakeGame,
  minesweeper: MinesweeperGame,
  tictactoe: TicTacToeGame,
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
