import { useState } from "react";
import { Avatar } from "../components/Avatar";
import { Dialog } from "../components/Dialog";
import { Icon } from "../components/Icon";
import { PlayerNameForm } from "../components/PlayerNameForm";
import { Segmented } from "../components/Segmented";
import { GAME_IDS, GAMES } from "../games/meta";
import { useDiagnostics } from "../hooks/useDiagnostics";
import {
  addPlayer,
  changeSettings,
  chooseSkin,
  recolorPlayer,
  removePlayer,
  renamePlayer,
  resetMyScores,
} from "../services/actions";
import { ACCENTS, ACCENT_IDS, AVATAR_COLORS, MAX_PROFILES, skinFor, type Profile, type ThemeChoice } from "../services/appData";
import { useAppData, useCurrentProfile, useCurrentProfileData } from "../services/appStore";
import { playSound } from "../services/sound";

const THEME_OPTIONS: Array<{ value: ThemeChoice; label: string }> = [
  { value: "auto", label: "Match my Mac" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

type Pending =
  | { kind: "add" }
  | { kind: "rename"; profile: Profile }
  | { kind: "remove"; profile: Profile }
  | { kind: "reset" }
  | null;

export function Settings() {
  const data = useAppData();
  const me = useCurrentProfile();
  const mine = useCurrentProfileData();
  const report = useDiagnostics();
  const [pending, setPending] = useState<Pending>(null);
  const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";

  if (!me) return null;
  const { settings } = mine;

  return (
    <div className="page page--narrow">
      <header className="page__header">
        <p className="page__eyebrow">{me.name}'s</p>
        <h1 className="page__title">Settings</h1>
      </header>

      <section className="panel" aria-labelledby="settings-appearance">
        <h2 className="panel__title" id="settings-appearance">
          Appearance
        </h2>
        <div className="row">
          <span className="row__label">Theme</span>
          <Segmented
            label="Theme"
            value={settings.theme}
            options={THEME_OPTIONS}
            onChange={(value) => changeSettings({ theme: value })}
          />
        </div>
        <div className="row">
          <span className="row__label">Accent colour</span>
          <div className="swatches" role="radiogroup" aria-label="Accent colour">
            {ACCENT_IDS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={settings.accent === id}
                aria-label={ACCENTS[id].label}
                title={ACCENTS[id].label}
                className={`swatch${settings.accent === id ? " swatch--on" : ""}`}
                style={{ background: ACCENTS[id][theme] }}
                onClick={() => changeSettings({ accent: id })}
              />
            ))}
          </div>
        </div>
        <div className="row">
          <span className="row__label">Sound effects</span>
          <button
            type="button"
            role="switch"
            aria-checked={settings.sound}
            aria-label="Sound effects"
            className={`switch${settings.sound ? " switch--on" : ""}`}
            onClick={() => {
              changeSettings({ sound: !settings.sound });
              if (!settings.sound) window.setTimeout(() => playSound("tap"), 30);
            }}
          >
            <span className="switch__knob" />
          </button>
        </div>
      </section>

      <section className="panel" aria-labelledby="settings-looks">
        <h2 className="panel__title" id="settings-looks">
          Game looks
        </h2>
        <p className="panel__note">
          Each game has its own style. Pick the version you like. You can also change it while playing.
        </p>
        {GAME_IDS.map((game) => (
          <div className="row" key={game}>
            <span className="row__label">{GAMES[game].name}</span>
            <Segmented
              label={`${GAMES[game].name} look`}
              value={skinFor(settings, game)}
              options={GAMES[game].skins.map((skin) => ({ value: skin.id, label: skin.label }))}
              onChange={(value) => chooseSkin(game, value)}
            />
          </div>
        ))}
      </section>

      <section className="panel" aria-labelledby="settings-players">
        <h2 className="panel__title" id="settings-players">
          Players
        </h2>
        <p className="panel__note">Theme, sound, favourites and scores are kept separately for each player.</p>
        <ul className="player-list">
          {data.profiles.map((profile) => (
            <li className="player-row" key={profile.id}>
              <button
                type="button"
                className="player-row__avatar"
                title="Change colour"
                aria-label={`Change ${profile.name}'s colour`}
                onClick={() => {
                  const index = AVATAR_COLORS.indexOf(profile.color as (typeof AVATAR_COLORS)[number]);
                  recolorPlayer(profile.id, AVATAR_COLORS[(index + 1) % AVATAR_COLORS.length]);
                }}
              >
                <Avatar profile={profile} size={34} />
              </button>
              <span className="player-row__name">
                {profile.name}
                {profile.id === me.id && <span className="player-row__tag">Playing now</span>}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={`Rename ${profile.name}`}
                onClick={() => setPending({ kind: "rename", profile })}
              >
                <Icon name="pencil" size={18} />
              </button>
              <button
                type="button"
                className="icon-button icon-button--danger"
                aria-label={`Remove ${profile.name}`}
                onClick={() => setPending({ kind: "remove", profile })}
              >
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
        {data.profiles.length < MAX_PROFILES && (
          <button type="button" className="button" onClick={() => setPending({ kind: "add" })}>
            <Icon name="plus" size={16} />
            Add player
          </button>
        )}
      </section>

      <section className="panel" aria-labelledby="settings-data">
        <h2 className="panel__title" id="settings-data">
          My scores
        </h2>
        <div className="row">
          <span className="row__label">Clear all of {me.name}'s scores and play counts</span>
          <button type="button" className="button button--danger" onClick={() => setPending({ kind: "reset" })}>
            Reset scores
          </button>
        </div>
      </section>

      <section className="panel" aria-labelledby="settings-about">
        <h2 className="panel__title" id="settings-about">
          About
        </h2>
        <dl className="facts">
          <div className="facts__row">
            <dt>Version</dt>
            <dd>{__APP_VERSION__}</dd>
          </div>
          <div className="facts__row">
            <dt>Running in</dt>
            <dd>{report ? (report.environment === "native" ? "Mac app" : "Browser preview") : "Checking…"}</dd>
          </div>
          <div className="facts__row">
            <dt>Saved data</dt>
            <dd>
              {!report
                ? "Checking…"
                : report.error !== null
                  ? `Not saving: ${report.error}`
                  : report.storage === "native"
                    ? "A file on this Mac"
                    : report.storage === "localStorage"
                      ? "This browser only"
                      : "Not saved (memory only)"}
            </dd>
          </div>
          <div className="facts__row">
            <dt>Times opened</dt>
            <dd>{report?.launchCount ?? "…"}</dd>
          </div>
        </dl>
        {report?.storage === "native" && (
          <p className="panel__note">
            Scores and settings live in <code>~/Library/Application Support/Safari Arcade/storage.json</code>.
            Updating the app does not touch that file.
          </p>
        )}
      </section>

      {pending?.kind === "add" && (
        <Dialog title="Add a player" onClose={() => setPending(null)}>
          <p className="dialog__text">Each player gets their own scores, favourites and settings.</p>
          <PlayerNameForm
            submitLabel="Add"
            onCancel={() => setPending(null)}
            onSubmit={(name) => {
              addPlayer(name);
              setPending(null);
            }}
          />
        </Dialog>
      )}

      {pending?.kind === "rename" && (
        <Dialog title={`Rename ${pending.profile.name}`} onClose={() => setPending(null)}>
          <PlayerNameForm
            initialName={pending.profile.name}
            editingId={pending.profile.id}
            submitLabel="Save"
            onCancel={() => setPending(null)}
            onSubmit={(name) => {
              renamePlayer(pending.profile.id, name);
              setPending(null);
            }}
          />
        </Dialog>
      )}

      {pending?.kind === "remove" && (
        <Dialog title={`Remove ${pending.profile.name}?`} onClose={() => setPending(null)}>
          <p className="dialog__text">
            This deletes {pending.profile.name}'s scores, favourites and settings. It cannot be undone.
          </p>
          <div className="dialog__actions">
            <button type="button" className="button" onClick={() => setPending(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="button button--danger-solid"
              onClick={() => {
                removePlayer(pending.profile.id);
                setPending(null);
              }}
            >
              Remove
            </button>
          </div>
        </Dialog>
      )}

      {pending?.kind === "reset" && (
        <Dialog title="Reset your scores?" onClose={() => setPending(null)}>
          <p className="dialog__text">
            This clears every score and play count for {me.name}. Other players are not affected. It cannot be undone.
          </p>
          <div className="dialog__actions">
            <button type="button" className="button" onClick={() => setPending(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="button button--danger-solid"
              onClick={() => {
                resetMyScores();
                setPending(null);
              }}
            >
              Reset
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
