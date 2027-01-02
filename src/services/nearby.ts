/**
 * Nearby play: Macs in the same room playing one game together, linked the
 * way AirDrop links them (see macos-app/App/NearbyBridge.swift).
 *
 * One Mac hosts: it advertises the game and runs it. The others find it,
 * join, and send it what their player does. This file has two layers:
 *
 * - a transport, which finds Macs and carries text between them. Inside the
 *   Mac app it is the "arcadeNearby" channel. In a browser it is a stand-in
 *   that links tabs of the same page (BroadcastChannel), used by the tests to
 *   play two "Macs" side by side; it is off unless a test switches it on.
 * - a session, which handles the lobby: who is in which seat, starting the
 *   game with a shared random seed, and passing game messages.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { GameId } from "../games/meta";

// ------------------------------------------------------------------ transport

export type NearbyEvent =
  | { kind: "found"; peer: string; name: string; game: string; max: number; players: number; version: string }
  | { kind: "lost"; peer: string }
  | { kind: "connected"; peer: string; name: string }
  | { kind: "disconnected"; peer: string; name: string }
  | { kind: "message"; peer: string; data: string }
  | { kind: "status"; status: string; detail?: string };

export type NearbyRequest =
  | { op: "host"; game: string; name: string; max: number }
  | { op: "browse"; game: string; name: string }
  | { op: "join"; peer: string }
  | { op: "send"; to: string; data: string; reliable: boolean }
  | { op: "update"; players: number }
  | { op: "leave" };

interface Transport {
  post(request: NearbyRequest): void;
}

type Listener = (event: NearbyEvent) => void;
let deliver: Listener = () => {};

interface NearbyGlobal {
  webkit?: { messageHandlers?: { arcadeNearby?: { postMessage(request: NearbyRequest): void } } };
  __arcadeNearby?: Listener;
  __arcadeNearbyDev?: boolean;
}
const g = globalThis as NearbyGlobal;

function nativeTransport(): Transport | null {
  const handler = g.webkit?.messageHandlers?.arcadeNearby;
  if (!handler) return null;
  g.__arcadeNearby = (event) => deliver(event);
  return { post: (request) => handler.postMessage(request) };
}

/**
 * Links browser tabs of the same page so tests can play two "Macs" at once.
 * It behaves like the Mac link: hosts advertise, browsers find them, a host
 * lets guests in while seats are free, and messages go only between linked tabs.
 */
function devTransport(): Transport {
  const channel = new BroadcastChannel("arcade-nearby");
  const id = `d${Math.random().toString(36).slice(2, 9)}`;
  let name = "";
  let mode: "idle" | "host" | "browse" = "idle";
  let game = "";
  let max = 2;
  let players = 1;
  let host: string | null = null;
  const members = new Set<string>();
  const seen = new Map<string, number>();
  const names = new Map<string, string>();
  let advert: number | undefined;
  let sweep: number | undefined;
  const post = (message: Record<string, unknown>) => channel.postMessage({ ...message, from: id });
  const announce = () => {
    if (mode === "host" && players < max) post({ type: "adv", name, game, max, players });
  };
  channel.onmessage = (message: MessageEvent) => {
    const m = message.data as Record<string, unknown> & { from: string; type: string; to?: string };
    if (m.to && m.to !== id) return;
    if (m.type === "adv" && mode === "browse" && m.game === game) {
      if (!seen.has(m.from)) deliver({ kind: "found", peer: m.from, name: String(m.name), game: String(m.game), max: Number(m.max), players: Number(m.players), version: __APP_VERSION__ });
      seen.set(m.from, Date.now());
    } else if (m.type === "invite" && mode === "host") {
      if (members.size + 1 < max) {
        members.add(m.from);
        names.set(m.from, String(m.name));
        post({ type: "accept", to: m.from, name });
        deliver({ kind: "connected", peer: m.from, name: String(m.name) });
      }
    } else if (m.type === "accept" && mode === "browse" && host === m.from) {
      members.add(m.from);
      names.set(m.from, String(m.name));
      deliver({ kind: "connected", peer: m.from, name: String(m.name) });
    } else if (m.type === "msg" && members.has(m.from)) {
      deliver({ kind: "message", peer: m.from, data: String(m.data) });
    } else if (m.type === "bye" && members.has(m.from)) {
      members.delete(m.from);
      deliver({ kind: "disconnected", peer: m.from, name: names.get(m.from) ?? "" });
    }
  };
  const stop = () => {
    window.clearInterval(advert);
    window.clearInterval(sweep);
    if (members.size) post({ type: "bye" });
    members.clear();
    seen.clear();
    host = null;
    mode = "idle";
  };
  window.addEventListener("pagehide", stop);
  return {
    post(request) {
      switch (request.op) {
        case "host":
          stop();
          mode = "host";
          ({ name, game, max } = request);
          players = 1;
          announce();
          advert = window.setInterval(announce, 400);
          deliver({ kind: "status", status: "hosting" });
          break;
        case "browse":
          stop();
          mode = "browse";
          ({ name, game } = request);
          sweep = window.setInterval(() => {
            for (const [peer, at] of seen) {
              if (Date.now() - at > 2000) {
                seen.delete(peer);
                deliver({ kind: "lost", peer });
              }
            }
          }, 500);
          deliver({ kind: "status", status: "browsing" });
          break;
        case "join":
          host = request.peer;
          post({ type: "invite", to: request.peer, name });
          break;
        case "send": {
          const targets = request.to === "all" ? [...members] : request.to === "host" ? (host ? [host] : []) : [request.to];
          for (const to of targets) if (members.has(to)) post({ type: "msg", to, data: request.data });
          break;
        }
        case "update":
          players = request.players;
          break;
        case "leave":
          stop();
          break;
      }
    },
  };
}

let transport: Transport | null | undefined;
function getTransport(): Transport | null {
  if (transport === undefined) {
    transport = nativeTransport() ?? (g.__arcadeNearbyDev || /[?&]nearby=dev/.test(location.search) ? devTransport() : null);
  }
  return transport;
}

/** Whether nearby play is possible here (the Mac app, or a test). */
export function nearbyAvailable(): boolean {
  return getTransport() !== null;
}

// ------------------------------------------------------------------ session

export interface Seat {
  seat: number;
  name: string;
}

export interface FoundHost {
  peer: string;
  name: string;
  max: number;
  players: number;
  version: string;
}

export type NearbyPhase = "off" | "hosting" | "browsing" | "joining" | "lobby" | "playing" | "ended";

export interface NearbyState {
  phase: NearbyPhase;
  game: GameId | null;
  isHost: boolean;
  /** This Mac's seat (0 is always the host). */
  mySeat: number;
  seats: Seat[];
  max: number;
  found: FoundHost[];
  /** Shared by every Mac when the game starts, so random things come out the same. */
  seed: number;
  /** Game settings the host picked. */
  options: Record<string, unknown>;
  /** Why the session ended, shown to the player. */
  note: string;
}

const EMPTY: NearbyState = { phase: "off", game: null, isHost: false, mySeat: 0, seats: [], max: 2, found: [], seed: 0, options: {}, note: "" };

type GameListener = (message: unknown, fromSeat: number) => void;

class Session {
  state: NearbyState = EMPTY;
  private subscribers = new Set<() => void>();
  private gameListeners = new Set<GameListener>();
  /** Host only: guests' peer ids by seat. */
  private guests = new Map<number, string>();
  /** Guest only: the host's peer id (in a group, guests are linked to each other too). */
  private hostPeer = "";
  private myName = "";

  constructor() {
    deliver = (event) => this.onEvent(event);
  }

  subscribe = (fn: () => void) => {
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  };

  private set(patch: Partial<NearbyState>) {
    this.state = { ...this.state, ...patch };
    this.subscribers.forEach((fn) => fn());
  }

  host(game: GameId, name: string, max: number) {
    const t = getTransport();
    if (!t) return;
    this.myName = name;
    this.guests.clear();
    this.set({ ...EMPTY, phase: "hosting", game, isHost: true, mySeat: 0, max, seats: [{ seat: 0, name }] });
    t.post({ op: "host", game, name, max });
  }

  browse(game: GameId, name: string) {
    const t = getTransport();
    if (!t) return;
    this.myName = name;
    this.set({ ...EMPTY, phase: "browsing", game });
    t.post({ op: "browse", game, name });
  }

  join(peer: string) {
    const host = this.state.found.find((h) => h.peer === peer);
    if (!host) return;
    if (host.version !== __APP_VERSION__) {
      this.set({ note: `${host.name} has Safari Arcade ${host.version} and you have ${__APP_VERSION__}. Both Macs need the same version.` });
      return;
    }
    this.hostPeer = peer;
    this.set({ phase: "joining", note: "" });
    getTransport()?.post({ op: "join", peer });
  }

  /** Host: starts the game for everyone in the lobby. */
  start(options: Record<string, unknown> = {}) {
    if (!this.state.isHost) return;
    const seed = Math.floor(Math.random() * 2 ** 31);
    this.broadcast({ t: "start", seed, options, seats: this.state.seats });
    this.set({ phase: "playing", seed, options });
  }

  /** Host: back to the lobby (for a rematch with new settings). */
  toLobby() {
    if (!this.state.isHost) return;
    this.broadcast({ t: "lobby" });
    this.set({ phase: "lobby" });
  }

  leave(note = "") {
    if (this.state.phase !== "off") {
      if (this.state.isHost) this.broadcast({ t: "end", note: `${this.myName} stopped hosting.` });
      getTransport()?.post({ op: "leave" });
    }
    this.guests.clear();
    this.set({ ...EMPTY, note });
  }

  /** Sends a game message: the host's goes to every guest, a guest's goes to the host. */
  send(message: unknown, reliable = true) {
    const data = JSON.stringify({ t: "g", m: message, s: this.state.mySeat });
    getTransport()?.post({ op: "send", to: this.state.isHost ? "all" : "host", data, reliable });
  }

  /** Host: sends a game message to one guest. */
  sendTo(seat: number, message: unknown) {
    const peer = this.guests.get(seat);
    if (peer) getTransport()?.post({ op: "send", to: peer, data: JSON.stringify({ t: "g", m: message, s: 0 }), reliable: true });
  }

  onGame(fn: GameListener) {
    this.gameListeners.add(fn);
    return () => {
      this.gameListeners.delete(fn);
    };
  }

  private broadcast(message: unknown) {
    getTransport()?.post({ op: "send", to: "all", data: JSON.stringify(message), reliable: true });
  }

  private seatOf(peer: string): number {
    for (const [seat, id] of this.guests) if (id === peer) return seat;
    return -1;
  }

  private onEvent(event: NearbyEvent) {
    const s = this.state;
    switch (event.kind) {
      case "found":
        if (s.phase === "browsing" || s.phase === "joining") {
          this.set({ found: [...s.found.filter((h) => h.peer !== event.peer), { peer: event.peer, name: event.name, max: event.max, players: event.players, version: event.version }] });
        }
        break;
      case "lost":
        this.set({ found: s.found.filter((h) => h.peer !== event.peer) });
        break;
      case "connected":
        if (s.isHost) {
          // The guest introduces itself with a hello; its seat is given then.
        } else if (s.phase === "joining" && event.peer === this.hostPeer) {
          getTransport()?.post({ op: "send", to: "host", data: JSON.stringify({ t: "hello", name: this.myName, version: __APP_VERSION__ }), reliable: true });
        }
        break;
      case "disconnected":
        if (s.isHost) {
          const seat = this.seatOf(event.peer);
          if (seat < 0) return;
          this.guests.delete(seat);
          if (s.phase === "playing") {
            // A game can't go on with a player missing: everyone goes back to the lobby.
            this.broadcast({ t: "lobby", note: `${event.name} left the game.` });
            const seats = s.seats.filter((x) => x.seat !== seat);
            this.broadcast({ t: "seats", seats });
            this.set({ phase: "lobby", seats, note: `${event.name} left the game.` });
          } else {
            const seats = s.seats.filter((x) => x.seat !== seat);
            this.set({ seats });
            this.broadcast({ t: "seats", seats });
          }
          getTransport()?.post({ op: "update", players: this.state.seats.length });
        } else if (s.phase !== "off" && s.phase !== "browsing" && event.peer === this.hostPeer) {
          this.leave(`Lost the link to ${event.name || "the host"}.`);
        }
        break;
      case "message":
        this.onMessage(event.peer, event.data);
        break;
      case "status":
        if (event.status === "error") this.set({ note: `Nearby play stopped: ${event.detail ?? "unknown problem"}` });
        break;
    }
  }

  private onMessage(peer: string, data: string) {
    let m: { t: string; [key: string]: unknown };
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    const s = this.state;
    if (s.isHost) {
      if (m.t === "hello") {
        if (m.version !== __APP_VERSION__ || s.seats.length >= s.max || s.phase === "playing") {
          getTransport()?.post({ op: "send", to: peer, data: JSON.stringify({ t: "end", note: m.version !== __APP_VERSION__ ? "Both Macs need the same version of Safari Arcade." : "That game is full or already playing." }), reliable: true });
          return;
        }
        let seat = 1;
        while (s.seats.some((x) => x.seat === seat)) seat += 1;
        this.guests.set(seat, peer);
        const seats = [...s.seats, { seat, name: String(m.name || `Player ${seat + 1}`) }].sort((a, b) => a.seat - b.seat);
        this.set({ seats, phase: "lobby" });
        getTransport()?.post({ op: "send", to: peer, data: JSON.stringify({ t: "you", seat }), reliable: true });
        this.broadcast({ t: "seats", seats });
        getTransport()?.post({ op: "update", players: seats.length });
      } else if (m.t === "g") {
        const seat = this.seatOf(peer);
        if (seat >= 0) this.gameListeners.forEach((fn) => fn(m.m, seat));
      }
      return;
    }
    if (peer !== this.hostPeer) return;
    switch (m.t) {
      case "you":
        this.set({ mySeat: Number(m.seat), phase: "lobby", isHost: false });
        break;
      case "seats":
        this.set({ seats: m.seats as Seat[], max: Math.max(s.max, (m.seats as Seat[]).length) });
        break;
      case "start":
        this.set({ phase: "playing", seed: Number(m.seed), options: (m.options as Record<string, unknown>) ?? {}, seats: m.seats as Seat[] });
        break;
      case "lobby":
        this.set({ phase: "lobby", note: String(m.note ?? "") });
        break;
      case "end":
        getTransport()?.post({ op: "leave" });
        this.set({ ...EMPTY, note: String(m.note ?? "The host ended the game.") });
        break;
      case "g":
        this.gameListeners.forEach((fn) => fn(m.m, Number(m.s)));
        break;
    }
  }
}

export const nearby = new Session();

/** The nearby session's state, kept up to date in a component. */
export function useNearbyState(): NearbyState {
  return useSyncExternalStore(nearby.subscribe, () => nearby.state);
}

/** Calls fn for each game message while the component is on screen. */
export function useNearbyMessages(fn: GameListener) {
  const [handler] = useState(() => ({ fn }));
  handler.fn = fn;
  useEffect(() => nearby.onGame((message, seat) => handler.fn(message, seat)), [handler]);
}

/** A small random generator that gives the same numbers on every Mac from the same seed. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
