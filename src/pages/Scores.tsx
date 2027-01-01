import { Avatar } from "../components/Avatar";
import { GameArt } from "../components/GameArt";
import { GAME_IDS, GAMES, formatScore, type BoardDef, type GameId } from "../games/meta";
import { leaderboard } from "../services/appData";
import { useAppData } from "../services/appStore";

/** Every game's score tables, comparing all the players on this Mac. */
export function Scores() {
  return (
    <div className="page">
      <header className="page__header">
        <p className="page__eyebrow">Everyone on this Mac</p>
        <h1 className="page__title">High Scores</h1>
      </header>
      <div className="score-grid">
        {GAME_IDS.map((game) => (
          <section key={game} className="score-card" aria-label={GAMES[game].name}>
            <header className="score-card__header">
              <GameArt game={game} className="score-card__art" />
              <h2 className="score-card__title">{GAMES[game].name}</h2>
            </header>
            {GAMES[game].boards.map((board) => (
              <Board key={board.key} game={game} board={board} />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function Board({ game, board }: { game: GameId; board: BoardDef }) {
  const data = useAppData();
  const rows = leaderboard(data, game, board).filter((row) => row.value > 0);

  return (
    <div className="board">
      <h3 className="board__label">{board.label}</h3>
      {rows.length === 0 ? (
        <p className="board__empty">No scores yet</p>
      ) : (
        <ol className="board__rows">
          {rows.map((row, index) => (
            <li
              key={row.profile.id}
              className={`board__row${row.profile.id === data.currentProfileId ? " board__row--me" : ""}`}
            >
              <span className="board__rank">{index + 1}</span>
              <Avatar profile={row.profile} size={22} />
              <span className="board__name">{row.profile.name}</span>
              <span className="board__value">{formatScore(board, row.value)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
