import { useEffect, useRef, useState } from "react";
import { hrefFor, type Route } from "../app/router";
import { addPlayer, switchPlayer } from "../services/actions";
import { MAX_PROFILES } from "../services/appData";
import { useAppData, useCurrentProfile } from "../services/appStore";
import { playSound } from "../services/sound";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";
import { Icon, type IconName } from "./Icon";
import { PlayerNameForm } from "./PlayerNameForm";

const NAV: Array<{ route: Route; label: string; icon: IconName }> = [
  { route: { page: "home" }, label: "Home", icon: "home" },
  { route: { page: "scores" }, label: "High Scores", icon: "trophy" },
  { route: { page: "settings" }, label: "Settings", icon: "settings" },
];

/** The arcade's mark: a D-pad and two buttons. */
export function Logo({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="8.500" y="4" width="4" height="13" rx="1.200" fill="currentColor" />
      <rect x="4" y="8.500" width="13" height="4" rx="1.200" fill="currentColor" />
      <circle cx="19" cy="15.500" r="2.300" fill="currentColor" />
      <circle cx="15" cy="19.500" r="2.300" fill="currentColor" />
    </svg>
  );
}

/** The column on the left: where you are, and who is playing. */
export function Sidebar({ route }: { route: Route }) {
  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <span className="sidebar__logo">
          <Logo />
        </span>
        <span className="sidebar__name">Arcade</span>
      </div>

      <nav className="sidebar__nav" aria-label="Main">
        {NAV.map((item) => (
          <a
            key={item.label}
            href={hrefFor(item.route)}
            className={`nav-item${route.page === item.route.page ? " nav-item--active" : ""}`}
            aria-current={route.page === item.route.page ? "page" : undefined}
          >
            <Icon name={item.icon} />
            {item.label}
          </a>
        ))}
      </nav>

      <PlayerSwitcher />
    </aside>
  );
}

/** The button at the bottom of the sidebar that shows who is playing and lets someone else take over. */
function PlayerSwitcher() {
  const data = useAppData();
  const current = useCurrentProfile();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  // Close the list when clicking anywhere else or pressing Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!current) return null;

  return (
    <div className="player-switcher" ref={container}>
      {open && (
        <div className="player-menu" role="menu" aria-label="Switch player">
          <p className="player-menu__heading">Who's playing?</p>
          {data.profiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              role="menuitemradio"
              aria-checked={profile.id === current.id}
              className="player-menu__item"
              onClick={() => {
                if (profile.id !== current.id) {
                  switchPlayer(profile.id);
                  playSound("tap");
                }
                setOpen(false);
              }}
            >
              <Avatar profile={profile} size={26} />
              <span className="player-menu__name">{profile.name}</span>
              {profile.id === current.id && <Icon name="check" size={18} />}
            </button>
          ))}
          {data.profiles.length < MAX_PROFILES && (
            <button
              type="button"
              role="menuitem"
              className="player-menu__item player-menu__item--add"
              onClick={() => {
                setOpen(false);
                setAdding(true);
              }}
            >
              <span className="player-menu__plus">
                <Icon name="plus" size={16} />
              </span>
              <span className="player-menu__name">Add player</span>
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        className="player-button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Avatar profile={current} size={32} />
        <span className="player-button__text">
          <span className="player-button__label">Playing as</span>
          <span className="player-button__name">{current.name}</span>
        </span>
        <Icon name="chevrons" size={18} />
      </button>

      {adding && (
        <Dialog title="Add a player" onClose={() => setAdding(false)}>
          <p className="dialog__text">Each player gets their own scores, favourites and settings.</p>
          <PlayerNameForm
            submitLabel="Add"
            onCancel={() => setAdding(false)}
            onSubmit={(name) => {
              addPlayer(name);
              setAdding(false);
            }}
          />
        </Dialog>
      )}
    </div>
  );
}
