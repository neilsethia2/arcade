import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { navigate } from "../app/router";
import { Icon } from "../components/Icon";
import { Segmented } from "../components/Segmented";
import { changeSettings, chooseSkin, markOpened } from "../services/actions";
import { skinFor } from "../services/appData";
import { useCurrentProfileData } from "../services/appStore";
import { playSound } from "../services/sound";
import { GAMES, type GameId } from "./meta";

/**
 * Pieces every game shares: the frame around a game (back button, title,
 * look picker, sound, controls list), the pause and game-over panel, and a
 * few small helpers for keyboard input and animation.
 *
 * What a game looks like inside that frame is entirely its own business.
 */

// ---------- Escape key ----------

type EscapeHandler = () => boolean;
const EscapeContext = createContext<MutableRefObject<EscapeHandler | null> | null>(null);

/**
 * Lets a game decide what Escape does first, for example pausing. Return
 * true to say "handled". If the game returns false, or does not use this,
 * Escape goes back to the arcade.
 */
export function useEscape(handler: EscapeHandler): void {
  const slot = useContext(EscapeContext);
  useEffect(() => {
    if (!slot) return;
    slot.current = handler;
    return () => {
      if (slot.current === handler) slot.current = null;
    };
  }, [slot, handler]);
}

// ---------- Small helpers ----------

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Listens for key presses anywhere in the window while a game is open.
 * Presses made while typing in a text box, or together with Command,
 * Control or Option, are left alone so system shortcuts keep working.
 *
 * Every other key is claimed by the game. Without that, a button that was
 * just clicked (such as "Fast" in Snake) keeps keyboard focus, and
 * pressing Space to start the game would press that button again.
 */
export function useKeys(onDown: (event: KeyboardEvent) => void, onUp?: (event: KeyboardEvent) => void): void {
  const down = useRef(onDown);
  const up = useRef(onUp);
  down.current = onDown;
  up.current = onUp;

  useEffect(() => {
    const handleDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (event.key !== "Tab" && event.key !== "Escape") event.preventDefault();
      down.current(event);
    };
    const handleUp = (event: KeyboardEvent) => up.current?.(event);
    window.addEventListener("keydown", handleDown);
    window.addEventListener("keyup", handleUp);
    return () => {
      window.removeEventListener("keydown", handleDown);
      window.removeEventListener("keyup", handleUp);
    };
  }, []);
}

/**
 * Calls `frame` before every screen refresh with the milliseconds since the
 * last one. Long gaps (the app was in the background) are capped so a game
 * never lurches forward.
 */
export function useAnimationLoop(frame: (elapsedMs: number) => void): void {
  const callback = useRef(frame);
  callback.current = frame;

  useEffect(() => {
    let handle = 0;
    let last = performance.now();
    const step = (now: number) => {
      // The first frame's time can be a touch earlier than the start time, so never go below zero.
      const elapsed = Math.max(0, Math.min(now - last, 100));
      last = now;
      callback.current(elapsed);
      handle = requestAnimationFrame(step);
    };
    handle = requestAnimationFrame(step);
    return () => cancelAnimationFrame(handle);
  }, []);
}

/** Calls back when the player looks away: the window loses focus or is hidden. */
export function useLookAway(onLookAway: () => void): void {
  const callback = useRef(onLookAway);
  callback.current = onLookAway;

  useEffect(() => {
    const onBlur = () => callback.current();
    const onVisibility = () => {
      if (document.hidden) callback.current();
    };
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
}

/** The look the current player has chosen for a game. */
export function useSkin(game: GameId): string {
  return skinFor(useCurrentProfileData().settings, game);
}

/** A canvas that always has as many pixels as the space it is shown in, so drawings stay sharp. */
export function useSharpCanvas(onResize?: () => void): MutableRefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const resized = useRef(onResize);
  resized.current = onResize;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const fit = () => {
      const ratio = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      resized.current?.();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  return ref;
}

// ---------- The frame around a game ----------

interface GameScreenProps {
  game: GameId;
  children: ReactNode;
}

export function GameScreen({ game, children }: GameScreenProps) {
  const meta = GAMES[game];
  const { settings } = useCurrentProfileData();
  const skin = skinFor(settings, game);
  const [showControls, setShowControls] = useState(false);
  const escape = useRef<EscapeHandler | null>(null);

  // Remember that this game was opened, for "recently played".
  useEffect(() => {
    markOpened(game);
  }, [game]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (showControls) {
        setShowControls(false);
        return;
      }
      if (escape.current?.()) return;
      navigate({ page: "home" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showControls]);

  return (
    <EscapeContext.Provider value={escape}>
      <div className={`game-screen game-screen--${game}`} data-skin={skin} data-game-ready={game}>
        <header className="game-bar">
          <button type="button" className="game-bar__back" onClick={() => navigate({ page: "home" })}>
            <Icon name="back" size={18} />
            Arcade
          </button>
          <h1 className="game-bar__title">{meta.name}</h1>
          <div className="game-bar__tools">
            <Segmented
              className="game-bar__skins"
              label="Look"
              value={skin}
              options={meta.skins.map((option) => ({ value: option.id, label: option.label }))}
              onChange={(value) => chooseSkin(game, value)}
            />
            <button
              type="button"
              className="game-bar__button"
              aria-label={settings.sound ? "Turn sound off" : "Turn sound on"}
              aria-pressed={settings.sound}
              title={settings.sound ? "Sound on" : "Sound off"}
              onClick={() => {
                changeSettings({ sound: !settings.sound });
                if (!settings.sound) window.setTimeout(() => playSound("tap"), 30);
              }}
            >
              <Icon name={settings.sound ? "soundOn" : "soundOff"} />
            </button>
            <button
              type="button"
              className="game-bar__button"
              aria-label="Controls"
              aria-expanded={showControls}
              title="Controls"
              onClick={() => setShowControls((value) => !value)}
            >
              <Icon name="keyboard" />
            </button>
          </div>
          {showControls && (
            <div className="controls-card" role="dialog" aria-label="Controls">
              <h2 className="controls-card__title">Controls</h2>
              <dl className="controls-card__list">
                {[...meta.controls, { keys: ["Esc"], action: "Back to the arcade" }].map((control) => (
                  <div className="controls-card__row" key={control.action + control.keys.join()}>
                    <dt>
                      {control.keys.map((key) =>
                        key === "–" ? (
                          <span key={key} className="controls-card__dash">
                            to
                          </span>
                        ) : (
                          <kbd key={key}>{key}</kbd>
                        ),
                      )}
                    </dt>
                    <dd>{control.action}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </header>
        <div className="game-stage">{children}</div>
      </div>
    </EscapeContext.Provider>
  );
}

// ---------- Pause and game-over panel ----------

interface OverlayProps {
  title: string;
  /** A short line under the title. */
  note?: ReactNode;
  /** Label and value pairs, such as the final score. */
  stats?: Array<{ label: string; value: ReactNode; highlight?: boolean }>;
  children?: ReactNode;
}

/** The panel shown over a game when it is waiting to start, paused or finished. */
export function Overlay({ title, note, stats, children }: OverlayProps) {
  return (
    <div className="game-overlay">
      <div className="game-overlay__panel" role="dialog" aria-label={title}>
        <h2 className="game-overlay__title">{title}</h2>
        {note && <p className="game-overlay__note">{note}</p>}
        {stats && stats.length > 0 && (
          <dl className="game-overlay__stats">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className={stat.highlight ? "game-overlay__stat game-overlay__stat--best" : "game-overlay__stat"}
              >
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {children && <div className="game-overlay__actions">{children}</div>}
      </div>
    </div>
  );
}
