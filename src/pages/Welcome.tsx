import { PlayerNameForm } from "../components/PlayerNameForm";
import { Logo } from "../components/Sidebar";
import { addPlayer } from "../services/actions";

/** Shown the very first time, before anyone has a profile. */
export function Welcome() {
  return (
    <main className="welcome">
      <div className="welcome__card">
        <span className="welcome__logo">
          <Logo size={34} />
        </span>
        <h1 className="welcome__title">Welcome to the arcade</h1>
        <p className="welcome__text">
          Who's playing? Your scores are saved under your name, and you can add more players later.
        </p>
        <PlayerNameForm submitLabel="Start playing" onSubmit={addPlayer} />
      </div>
    </main>
  );
}
