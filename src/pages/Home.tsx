import { hrefFor } from "../app/router";
import { GameArt } from "../components/GameArt";
import { Icon } from "../components/Icon";
import { GAME_IDS, GAMES, SHELVES, formatScore, type GameId } from "../games/meta";
import { toggleFavourite } from "../services/actions";
import { gameStats, recentGames, type ProfileData } from "../services/appData";
import { useAppData, useCurrentProfile, useCurrentProfileData } from "../services/appStore";
import { playSound } from "../services/sound";

function greeting(hour: number): string {
  if (hour < 5) return "Up late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** "3 hours ago" style text for the recently played list. */
function timeAgo(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(then).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** One line about the player's best result in a game, or null if they have none yet. */
function bestLine(game: GameId, profile: ProfileData): string | null {
  const stats = profile.stats[game];
  if (!stats) return null;
  for (const board of GAMES[game].boards) {
    const value = stats.best[board.key];
    if (typeof value === "number" && value > 0) {
      if (board.unit === "wins" && board.label.startsWith("Wins vs ")) {
        return `${formatScore(board, value)} ${value === 1 ? "win" : "wins"} vs ${board.label.replace("Wins vs ", "")}`;
      }
      return `${board.label} ${formatScore(board, value)}`;
    }
  }
  return null;
}

export function Home() {
  const data = useAppData();
  const profile = useCurrentProfile();
  const mine = useCurrentProfileData();
  const now = Date.now();

  const recent = recentGames(data, data.currentProfileId);
  const featured: GameId = recent[0] ?? GAME_IDS[0];
  const favourites = GAME_IDS.filter((game) => mine.favourites.includes(game));
  const featuredBest = bestLine(featured, mine);

  return (
    <div className="page">
      <header className="page__header">
        <p className="page__eyebrow">{greeting(new Date(now).getHours())}</p>
        <h1 className="page__title">{profile?.name}</h1>
      </header>

      <a className="hero" href={hrefFor({ page: "play", game: featured })} onClick={() => playSound("tap")}>
        <GameArt game={featured} className="hero__art" anchorBottom />
        <div className="hero__shade" />
        <div className="hero__content">
          <p className="hero__eyebrow">{recent.length > 0 ? "Jump back in" : "Start here"}</p>
          <h2 className="hero__title">{GAMES[featured].name}</h2>
          <p className="hero__tagline">{GAMES[featured].tagline}</p>
          <div className="hero__row">
            <span className="hero__play">
              <Icon name="play" size={16} />
              Play
            </span>
            {featuredBest && <span className="hero__best">{featuredBest}</span>}
          </div>
        </div>
      </a>

      {favourites.length > 0 && (
        <section className="shelf" aria-labelledby="shelf-favourites">
          <h2 className="shelf__title" id="shelf-favourites">
            Favourites
          </h2>
          <div className="card-grid">
            {favourites.map((game) => (
              <GameCard key={game} game={game} profile={mine} />
            ))}
          </div>
        </section>
      )}

      {SHELVES.map((shelf) => (
        <section key={shelf.id} className="shelf" aria-labelledby={`shelf-${shelf.id}`}>
          <h2 className="shelf__title" id={`shelf-${shelf.id}`}>
            {shelf.title}
          </h2>
          <div className="card-grid">
            {GAME_IDS.filter((game) => GAMES[game].shelf === shelf.id).map((game) => (
              <GameCard key={game} game={game} profile={mine} />
            ))}
          </div>
        </section>
      ))}

      {recent.length > 0 && (
        <section className="shelf" aria-labelledby="shelf-recent">
          <h2 className="shelf__title" id="shelf-recent">
            Recently played
          </h2>
          <ul className="recent-list">
            {recent.map((game) => {
              const stats = gameStats(data, data.currentProfileId, game);
              return (
                <li key={game}>
                  <a className="recent-item" href={hrefFor({ page: "play", game })}>
                    <GameArt game={game} className="recent-item__art" />
                    <span className="recent-item__text">
                      <span className="recent-item__name">{GAMES[game].name}</span>
                      <span className="recent-item__meta">
                        {timeAgo(stats.lastPlayed ?? now, now)}
                        {stats.plays > 0 && ` · ${stats.plays} ${stats.plays === 1 ? "game" : "games"}`}
                      </span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function GameCard({ game, profile }: { game: GameId; profile: ProfileData }) {
  const meta = GAMES[game];
  const isFavourite = profile.favourites.includes(game);
  const best = bestLine(game, profile);

  return (
    <article className="game-card">
      <a className="game-card__link" href={hrefFor({ page: "play", game })} onClick={() => playSound("tap")}>
        <span className="game-card__frame">
          <GameArt game={game} className="game-card__art" />
        </span>
        <span className="game-card__name">{meta.name}</span>
        <span className="game-card__tagline">{best ?? meta.tagline}</span>
      </a>
      <button
        type="button"
        className={`game-card__heart${isFavourite ? " game-card__heart--on" : ""}`}
        aria-pressed={isFavourite}
        aria-label={isFavourite ? `Remove ${meta.name} from favourites` : `Add ${meta.name} to favourites`}
        onClick={() => {
          toggleFavourite(game);
          playSound("tap");
        }}
      >
        <Icon name={isFavourite ? "heartFilled" : "heart"} size={18} />
      </button>
    </article>
  );
}
