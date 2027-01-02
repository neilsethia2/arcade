/**
 * Shared pieces for nearby play (two to five Macs in the same room, linked
 * like AirDrop; see services/nearby.ts):
 *
 * - NearbyLobby: host a game or join one, see who's in which seat, start.
 * - useLockstep: for turn-based games. Every Mac runs the same game; each
 *   move goes through the host, which passes it to everyone in one order,
 *   so all the Macs make the same moves in the same order.
 * - useSnapshots: for real-time games. The host runs the game and sends
 *   what it looks like many times a second; guests send their key presses.
 */
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { useCurrentProfile } from "../services/appStore";
import { nearby, nearbyAvailable, useNearbyMessages, useNearbyState, type NearbyState } from "../services/nearby";
import { playSound } from "../services/sound";
import type { GameId } from "./meta";
import "./nearby.css";

interface LobbyProps {
  game: GameId;
  /** Most Macs this game takes. */
  max: number;
  /** Fewest Macs needed to start (2 unless the game says otherwise). */
  min?: number;
  /** What each seat is called in this game, e.g. ["X", "O"] or ["Fireball", "Water Girl"]. */
  seatNames?: string[];
  /** Host-only settings shown before starting (chosen by the host, sent to everyone). */
  settings?: ReactNode;
  /** Called on the host when it presses Start; returns the settings to share. */
  options?: () => Record<string, unknown>;
}

/** Host or join a nearby game, and wait for everyone before starting. */
export function NearbyLobby({ game, max, min = 2, seatNames, settings, options }: LobbyProps) {
  const state = useNearbyState();
  const profile = useCurrentProfile();
  const name = profile?.name ?? "Player";
  const mine = state.game === game;

  if (!nearbyAvailable()) {
    return (
      <div className="nearby">
        <p className="nearby__title">Play nearby</p>
        <p className="nearby__note">Nearby play links Macs in the same room, the way AirDrop does. It works in the Safari Arcade Mac app.</p>
      </div>
    );
  }

  const phase = mine ? state.phase : "off";
  const seatLabel = (seat: number) => seatNames?.[seat] ?? `Player ${seat + 1}`;

  return (
    <div className="nearby" data-nearby={phase}>
      <p className="nearby__title">Play nearby</p>
      {phase === "off" && (
        <>
          <p className="nearby__lead">
            One Mac hosts, the others join. Keep Wi‑Fi and Bluetooth switched on and stay in the same room. No Wi‑Fi network is needed, and {max > 2 ? `up to ${max} Macs can play` : "it's one Mac each"}.
          </p>
          <div className="nearby__buttons">
            <button type="button" className="gbtn gbtn--primary" onClick={() => nearby.host(game, name, max)}>
              Host a game
            </button>
            <button type="button" className="gbtn" onClick={() => nearby.browse(game, name)}>
              Join a game
            </button>
          </div>
        </>
      )}

      {(phase === "browsing" || phase === "joining") && (
        <>
          <p className="nearby__lead">{phase === "joining" ? "Joining…" : "Looking for Macs hosting this game nearby…"}</p>
          <ul className="nearby__found">
            {state.found.length === 0 && <li className="nearby__empty">Nobody found yet. Ask the other Mac to press Host a game.</li>}
            {state.found.map((host) => (
              <li key={host.peer}>
                <span>
                  <b>{host.name}</b>
                  <small>
                    {host.players} of {host.max} {host.max === 1 ? "seat" : "seats"} taken
                  </small>
                </span>
                <button type="button" className="gbtn gbtn--primary" disabled={phase === "joining" || host.players >= host.max} onClick={() => nearby.join(host.peer)}>
                  Join
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {(phase === "hosting" || phase === "lobby") && (
        <>
          <ol className="nearby__seats">
            {Array.from({ length: state.isHost ? max : Math.max(state.seats.length, state.max) }, (_, seat) => {
              const who = state.seats.find((s) => s.seat === seat);
              return (
                <li key={seat} className={who ? "is-taken" : ""}>
                  <span className="nearby__seat">{seatLabel(seat)}</span>
                  <b>{who ? who.name : "Free"}</b>
                  {who && seat === state.mySeat && <small>you</small>}
                  {who && seat === 0 && seat !== state.mySeat && <small>host</small>}
                </li>
              );
            })}
          </ol>
          {state.isHost ? (
            <>
              {settings}
              <button
                type="button"
                className="gbtn gbtn--primary"
                disabled={state.seats.length < min}
                onClick={() => {
                  playSound("tap");
                  nearby.start(options?.() ?? {});
                }}
              >
                {state.seats.length < min ? `Waiting for ${min - state.seats.length} more…` : "Start"}
              </button>
            </>
          ) : (
            <p className="nearby__lead">Waiting for {state.seats.find((s) => s.seat === 0)?.name ?? "the host"} to start.</p>
          )}
        </>
      )}

      {phase !== "off" && (
        <button type="button" className="gbtn nearby__leave" onClick={() => nearby.leave()}>
          Leave
        </button>
      )}
      {state.note && <p className="nearby__note" role="status">{state.note}</p>}
    </div>
  );
}

/** Leaves any nearby session when the game screen closes. Each nearby game calls this once. */
export function useLeaveNearbyOnExit() {
  useEffect(() => () => nearby.leave(), []);
}

/** A thin bar shown during a nearby game: who's playing and a way out. */
export function NearbyBar({ state, seatNames, extra }: { state: NearbyState; seatNames?: string[]; extra?: ReactNode }) {
  return (
    <div className="nearby-bar">
      <span className="nearby-bar__dot" aria-hidden="true" />
      {state.seats.map((s) => (
        <span key={s.seat} className={`nearby-bar__who${s.seat === state.mySeat ? " is-me" : ""}`}>
          {seatNames?.[s.seat] ? `${seatNames[s.seat]}: ` : ""}
          {s.name}
          {s.seat === state.mySeat ? " (you)" : ""}
        </span>
      ))}
      {extra}
      {state.isHost && (
        <button type="button" className="nearby-bar__button" onClick={() => nearby.toLobby()}>
          Lobby
        </button>
      )}
      <button type="button" className="nearby-bar__button" onClick={() => nearby.leave()}>
        Leave
      </button>
    </div>
  );
}

interface Stamped<A> {
  k: "a" | "req";
  a: A;
  seat?: number;
}

/**
 * Turn-based games: every Mac applies the same moves in the same order.
 * act() sends a move; apply() is called on every Mac (this one included)
 * with each move and the seat that made it.
 */
export function useLockstep<A>(active: boolean, apply: (action: A, seat: number) => void) {
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useNearbyMessages((message, fromSeat) => {
    if (!active) return;
    const m = message as Stamped<A>;
    if (nearby.state.isHost && m.k === "req") {
      nearby.send({ k: "a", a: m.a, seat: fromSeat } satisfies Stamped<A>);
      applyRef.current(m.a, fromSeat);
    } else if (!nearby.state.isHost && m.k === "a") {
      applyRef.current(m.a, m.seat ?? 0);
    }
  });
  return useCallback(
    (action: A) => {
      if (!active) return;
      if (nearby.state.isHost) {
        nearby.send({ k: "a", a: action, seat: 0 } satisfies Stamped<A>);
        applyRef.current(action, 0);
      } else {
        nearby.send({ k: "req", a: action } satisfies Stamped<A>);
      }
    },
    [active],
  );
}

/**
 * Real-time games. The host calls share(snapshot) every frame (sent about 30
 * times a second) and reads guests' inputs from inputs.current[seat]. Guests
 * call sendInput(input) when their keys change and read the latest snapshot
 * from latest.current.
 */
export function useSnapshots<S, I>(active: boolean) {
  const latest = useRef<S | null>(null);
  const inputs = useRef<Record<number, I>>({});
  const lastSent = useRef(0);
  const events = useRef<unknown[]>([]);
  useNearbyMessages((message, fromSeat) => {
    if (!active) return;
    const m = message as { k: string; s?: S; i?: I; e?: unknown[] };
    if (nearby.state.isHost && m.k === "i") inputs.current[fromSeat] = m.i as I;
    else if (!nearby.state.isHost && m.k === "s") {
      latest.current = m.s as S;
      if (m.e?.length) events.current.push(...m.e);
    }
  });
  const share = useCallback(
    (snapshot: () => S, newEvents: unknown[] = [], force = false, interval = 33) => {
      if (!active || !nearby.state.isHost) return;
      if (newEvents.length) events.current.push(...newEvents);
      const now = performance.now();
      if (!force && now - lastSent.current < interval && events.current.length === 0) return;
      lastSent.current = now;
      const e = events.current;
      events.current = [];
      // Snapshots go unreliable (a lost one is replaced by the next); ones carrying events go reliable.
      nearby.send({ k: "s", s: snapshot(), e }, e.length > 0);
    },
    [active],
  );
  const sendInput = useCallback(
    (input: I) => {
      if (active && !nearby.state.isHost) nearby.send({ k: "i", i: input });
    },
    [active],
  );
  /** Guests: events the host sent since the last call (for sounds and pop-ups). */
  const takeEvents = useCallback(() => {
    const e = events.current;
    events.current = [];
    return e;
  }, []);
  return { latest, inputs, share, sendInput, takeEvents };
}
