import { useCallback, useEffect, useRef, useState } from "react";
import "@fontsource/fredoka/latin-700.css";
import { addToTally, countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { newBrain, think, type Brain } from "./ai";
import { blend, drawFighter, drawPortrait, drawProjectile, drawStage, drawSwing, poseFor, type Pose } from "./draw";
import { FIGHTERS, NO_INPUT, ROUND_TIME, STAGE, hitBox, newMatch, step, type BrawlState, type Input } from "./engine";
import { STAGES, type FighterDef } from "./fighters";
import { nearby, seededRandom, useNearbyState } from "../../services/nearby";
import { NearbyBar, NearbyLobby, useLeaveNearbyOnExit, useLockstep, useSnapshots } from "../nearby";
import type { BrawlEvent, Fighter } from "./engine";
import "./brawler.css";

/**
 * Street Brawler: pick a fighter and take on the other five in Arcade
 * (each tougher than the last), or fight a friend on the same keyboard in
 * Versus. Three buttons: punch, kick and special. Hold towards the other
 * fighter for the heavy version of a punch or kick; press special alone for
 * a fighter's first special move, or with up or down for the second.
 * Arcade: W A S D or the arrow keys, with J K L (or F G H).
 * Versus: player 1 uses W A S D with C V B; player 2 the arrow keys with , . /
 */

type Screen = "menu" | "select" | "fight" | "between" | "champion" | "lobby";
type Mode = "arcade" | "versus" | "nearby";

/** Nearby: fighters are picked through the host; then the host runs the fight and sends it ~60 times a second. */
type NearbyMove = { type: "pick"; fighter: number } | { type: "again" };
interface BrawlSnap {
  /** The match without the fighters' descriptions (each Mac has those). */
  s: Omit<BrawlState, "fighters"> & { fighters: Array<Omit<Fighter, "def">> };
}
interface RemoteHeld {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punch: boolean;
  kick: boolean;
  special: boolean;
  /** Counts special presses, so a quick tap is never missed between messages. */
  taps: number;
}

type Key = "left" | "right" | "up" | "down" | "punch" | "kick" | "special";
interface Held {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  punch: boolean;
  kick: boolean;
  special: boolean;
  /** A special button press waits a few frames in case the fighter is still busy. */
  queued: number;
}
const P1_KEYS: Record<string, Key> = { a: "left", d: "right", w: "up", s: "down", c: "punch", v: "kick", b: "special", f: "punch", g: "kick", h: "special" };
const P2_KEYS: Record<string, Key> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", ",": "punch", ".": "kick", "/": "special", j: "punch", k: "kick", l: "special" };
const emptyHeld = (): Held => ({ left: false, right: false, up: false, down: false, punch: false, kick: false, special: false, queued: 0 });
const LADDER_LEVELS = [2, 3, 5, 6, 8];

export function BrawlerGame() {
  const skin = useSkin("brawler");
  const [screen, setScreen] = useState<Screen>("menu");
  const [mode, setMode] = useState<Mode>("arcade");
  const [paused, setPaused] = useState(false);
  const [picks, setPicks] = useState<[number | null, number | null]>([null, null]);
  const [cursor, setCursor] = useState<[number, number]>([0, 1]);
  const [ladder, setLadder] = useState<{ order: number[]; at: number } | null>(null);
  const [result, setResult] = useState<{ won: boolean; winner: string } | null>(null);
  const game = useRef<BrawlState>(newMatch());
  const brain = useRef<Brain>(newBrain(3));
  const held = useRef<[Held, Held]>([emptyHeld(), emptyHeld()]);
  const combo = useRef<[{ count: number; life: number }, { count: number; life: number }]>([{ count: 0, life: 0 }, { count: 0, life: 0 }]);
  const flash = useRef<[number, number]>([0, 0]);
  const cheer = useRef(0);
  const poses = useRef<[Pose | null, Pose | null]>([null, null]);
  const health = useRef<[number, number]>([1, 1]);
  const announce = useRef<{ text: string; sub?: string; life: number } | null>(null);
  const stage = useRef<string>("harbour");
  const shake = useRef(0);
  const clock = useRef(0);
  const started = useRef(false);
  const canvas = useSharpCanvas();
  const link = useNearbyState();
  useLeaveNearbyOnExit();
  const online = mode === "nearby" && link.phase === "playing" && link.game === "brawler";
  const hosting = online && link.isHost;
  const guest = online && !link.isHost;
  const net = useSnapshots<BrawlSnap, RemoteHeld>(online);
  const taps = useRef(0);
  const seenTaps = useRef(0);
  const sentHeld = useRef("");
  const picksRef = useRef<[number | null, number | null]>([null, null]);
  picksRef.current = picks;
  const seatName = (seat: number) => link.seats.find((x) => x.seat === seat)?.name ?? `Player ${seat + 1}`;
  const portraits = useRef<Array<HTMLCanvasElement | null>>([]);

  const beginMatch = useCallback((a: FighterDef, b: FighterDef, level: number, random: () => number = Math.random) => {
    game.current = newMatch(a, b);
    brain.current = newBrain(level);
    held.current = [emptyHeld(), emptyHeld()];
    poses.current = [null, null];
    health.current = [1, 1];
    announce.current = null;
    stage.current = STAGES[Math.floor(random() * STAGES.length)].id;
    setPaused(false);
    setResult(null);
    setScreen("fight");
    if (!started.current) {
      started.current = true;
      countPlay("brawler");
    }
  }, []);

  /** Confirms a fighter for a player; starts the match once everyone has picked. */
  const choose = useCallback(
    (player: 0 | 1, index: number) => {
      const next: [number | null, number | null] = [...picks] as [number | null, number | null];
      next[player] = index;
      setPicks(next);
      playSound("card");
      if (mode === "arcade" && next[0] !== null) {
        const rivals = FIGHTERS.map((_, i) => i).filter((i) => i !== next[0]).sort(() => Math.random() - 0.5);
        setLadder({ order: rivals, at: 0 });
        beginMatch(FIGHTERS[next[0]], FIGHTERS[rivals[0]], LADDER_LEVELS[0]);
      } else if (mode === "versus" && next[0] !== null && next[1] !== null) beginMatch(FIGHTERS[next[0]], FIGHTERS[next[1]], 1);
    },
    [picks, mode, beginMatch],
  );

  // Nearby: each Mac picks its own fighter; when both have, the same match starts on both.
  const actNearby = useLockstep<NearbyMove>(online, (move, seat) => {
    if (move.type === "again") {
      setPicks([null, null]);
      setResult(null);
      setScreen("select");
      return;
    }
    const next: [number | null, number | null] = [...picksRef.current] as [number | null, number | null];
    if (next[seat === 0 ? 0 : 1] !== null) return;
    next[seat === 0 ? 0 : 1] = move.fighter;
    setPicks(next);
    playSound("card");
    if (next[0] !== null && next[1] !== null) {
      beginMatch(FIGHTERS[next[0]], FIGHTERS[next[1]], 1, seededRandom(link.seed + next[0] * 7 + next[1]));
      seenTaps.current = 0;
    }
  });
  useEffect(() => {
    if (!online) return;
    setPicks([null, null]);
    setCursor([link.mySeat === 0 ? 0 : 1, link.mySeat === 0 ? 0 : 1]);
    setScreen("select");
  }, [online, link.seed, link.mySeat]);
  const me: 0 | 1 = link.mySeat === 0 ? 0 : 1;

  const openSelect = useCallback((which: Mode) => {
    setMode(which);
    setPicks([null, null]);
    setCursor([0, 1]);
    setScreen("select");
  }, []);

  const carryOn = useCallback(() => {
    if (!result) return;
    if (mode === "nearby") {
      actNearby({ type: "again" });
      return;
    }
    if (mode === "versus") {
      setScreen("select");
      setPicks([null, null]);
      return;
    }
    if (!ladder) return;
    const me = FIGHTERS[picks[0]!];
    if (result.won) {
      const at = ladder.at + 1;
      if (at >= ladder.order.length) {
        setScreen("champion");
        addToTally("brawler", "titles");
        playSound("win");
        return;
      }
      setLadder({ ...ladder, at });
      beginMatch(me, FIGHTERS[ladder.order[at]], LADDER_LEVELS[at]);
    } else beginMatch(me, FIGHTERS[ladder.order[ladder.at]], LADDER_LEVELS[ladder.at]);
  }, [result, mode, ladder, picks, beginMatch, actNearby]);

  useEscape(
    useCallback(() => {
      if (screen === "fight" && mode === "nearby") return false;
      if (screen === "fight") {
        setPaused((value) => !value);
        return true;
      }
      if (screen === "select" || screen === "between" || screen === "champion" || screen === "lobby") {
        if (mode === "nearby") nearby.leave();
        setScreen("menu");
        return true;
      }
      return false;
    }, [screen, mode]),
  );
  // A nearby fight can't pause on one Mac only.
  useLookAway(() => screen === "fight" && mode !== "nearby" && setPaused(true));

  useKeys(
    (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (screen === "fight" && !paused) {
        const p1 = P1_KEYS[key];
        const p2 = P2_KEYS[key];
        // In Arcade, every key works for player 1.
        // Nearby: both key sets work for this Mac's fighter (held[0] here; the host reads the guest's from the link).
        const press = (who: 0 | 1, k: Key) => {
          const h = held.current[who];
          if (k === "special" && !h.special) {
            h.queued = 8;
            taps.current += 1;
          }
          h[k] = true;
        };
        if (p1) press(0, p1);
        if (p2) press(mode === "versus" ? 1 : 0, p2);
        return;
      }
      if (event.repeat) return;
      if (screen === "select" && mode === "nearby") {
        if (!online || picks[me] !== null) return;
        const move = (d: number) => setCursor((c) => (me === 0 ? [(c[0] + d + 6) % 6, c[1]] : [c[0], (c[1] + d + 6) % 6]));
        if (key === "ArrowLeft" || key === "a") move(-1);
        else if (key === "ArrowRight" || key === "d") move(1);
        else if (key === "ArrowUp" || key === "w" || key === "ArrowDown" || key === "s") move(3);
        else if (key === "Enter" || key === " " || key === "f" || key === "k") actNearby({ type: "pick", fighter: cursor[me] });
      } else if (screen === "select") {
        const player: 0 | 1 = mode === "versus" && picks[0] !== null ? 1 : 0;
        const move = (d: number) => setCursor((c) => (player === 0 ? [(c[0] + d + 6) % 6, c[1]] : [c[0], (c[1] + d + 6) % 6]));
        if (key === "ArrowLeft" || key === "a") move(-1);
        else if (key === "ArrowRight" || key === "d") move(1);
        else if (key === "ArrowUp" || key === "w" || key === "ArrowDown" || key === "s") move(3);
        else if (key === "Enter" || key === " " || key === "f" || key === "k") choose(player, cursor[player]);
      } else if (screen === "between" && (key === "Enter" || key === " ")) carryOn();
      else if (screen === "fight" && paused && (key === "Enter" || key === " ")) setPaused(false);
      if (screen === "between" && mode === "nearby" && (key === "Enter" || key === " ")) carryOn();
    },
    (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const p1 = P1_KEYS[key];
      const p2 = P2_KEYS[key];
      if (p1) held.current[0][p1] = false;
      if (p2) held.current[mode === "versus" ? 1 : 0][p2] = false;
    },
  );

  // Portraits are drawn once.
  useEffect(() => {
    portraits.current.forEach((element, i) => {
      if (!element) return;
      const ctx = element.getContext("2d");
      if (ctx) drawPortrait(ctx, FIGHTERS[i], element.width, element.height);
    });
  }, [screen]);

  function tick() {
    const state = game.current;
    const toInput = (who: 0 | 1): Input => {
      const h = held.current[who];
      const f = state.fighters[who];
      const toward = f.facing > 0 ? h.right : h.left;
      const input: Input = { ...NO_INPUT, left: h.left, right: h.right, up: h.up, down: h.down, lp: h.punch && !toward, hp: h.punch && toward, lk: h.kick && !toward, hk: h.kick && toward };
      if (h.queued > 0) {
        h.queued -= 1;
        input.special = f.def.specials[h.up || h.down ? 1 : 0];
        if (f.state === "attack" && f.move === input.special) h.queued = 0;
      }
      return input;
    };
    if (hosting) {
      // The guest's buttons, as last sent over the link.
      const r = net.inputs.current[1];
      const h = held.current[1];
      if (r) {
        Object.assign(h, { left: r.left, right: r.right, up: r.up, down: r.down, punch: r.punch, kick: r.kick, special: r.special });
        if (r.taps > seenTaps.current) {
          seenTaps.current = r.taps;
          h.queued = 8;
        }
      }
    }
    const inputs: [Input, Input] = [toInput(0), mode === "versus" || hosting ? toInput(1) : think(state, 1, brain.current, Math.random)];
    const events = step(state, inputs);
    if (hosting) {
      net.share(
        () => ({ s: { ...state, fighters: state.fighters.map(({ def: _def, ...rest }) => rest) } }),
        events.filter((e) => e.kind !== "whiff"),
        false,
        16,
      );
    }
    handleEvents(state, events);
  }

  /** Sounds, pop-ups and the end of the match, for the events of one step (on the host) or one snapshot (on a guest). */
  function handleEvents(state: BrawlState, events: BrawlEvent[]) {
    for (const event of events) {
      switch (event.kind) {
        case "hit": {
          playSound(event.big ? "boom" : "crash");
          shake.current = event.big ? 10 : 4;
          const c = combo.current[event.by];
          c.count = c.life > 0 ? c.count + 1 : 1;
          c.life = 70;
          flash.current[event.by === 0 ? 1 : 0] = 6;
          break;
        }
        case "block":
          playSound("pbRubber");
          break;
        case "special":
          playSound(event.move === "blast" ? "pbLaunch" : event.move === "shock" ? "pbSpinner" : "jump");
          break;
        case "knockdown":
          playSound("drop");
          break;
        case "roundStart":
          announce.current = { text: state.round >= 3 && state.fighters.every((f) => f.wins === 1) ? "FINAL ROUND" : `ROUND ${event.round}`, life: 80 };
          playSound("pbMission");
          break;
        case "fight":
          announce.current = { text: "FIGHT!", life: 50 };
          playSound("arcadeStart");
          break;
        case "ko":
          cheer.current = 1;
          announce.current = { text: "K.O.", sub: state.perfect ? "PERFECT" : undefined, life: 150 };
          playSound("pbJackpot");
          shake.current = 14;
          break;
        case "timeOver":
          announce.current = { text: "TIME", sub: event.winner === null ? "DRAW" : undefined, life: 150 };
          playSound("pbWarning");
          break;
        case "matchOver": {
          const winner = state.fighters[event.winner];
          const won = event.winner === (mode === "nearby" ? me : 0);
          announce.current = {
            text: mode === "versus" ? `PLAYER ${event.winner + 1} WINS` : won ? "YOU WIN" : "YOU LOSE",
            sub: mode === "nearby" ? seatName(event.winner).toUpperCase() : winner.def.name.toUpperCase(),
            life: 9999,
          };
          if (mode === "arcade") {
            if (won) submitScore("brawler", "ladder", (ladder?.at ?? 0) + 1);
          }
          playSound(won || mode === "versus" ? "win" : "lose");
          window.setTimeout(() => {
            setResult({ won, winner: mode === "nearby" ? seatName(event.winner) : winner.def.name });
            setScreen("between");
          }, 1800);
          break;
        }
        default:
      }
    }
  }

  /** Per-frame fades for pop-ups, shake and flashes. */
  function fade() {
    if (announce.current && --announce.current.life <= 0) announce.current = null;
    shake.current *= 0.85;
    for (const c of combo.current) if (c.life > 0) c.life -= 1;
    flash.current = [Math.max(0, flash.current[0] - 1), Math.max(0, flash.current[1] - 1)];
    cheer.current *= 0.995;
  }

  function draw() {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const state = game.current;
    const t = clock.current / 1000;
    const w = element.width;
    const h = element.height;
    const scale = w / 620;
    const floor = h * 0.86;
    const [a, b] = state.fighters;
    const camX = Math.max(310, Math.min(STAGE - 310, (a.x + b.x) / 2));
    const jolt = shake.current * (w / 960);
    ctx.setTransform(1, 0, 0, 1, (Math.random() - 0.5) * jolt, (Math.random() - 0.5) * jolt);
    drawStage(ctx, stage.current, w, h, floor, (camX - STAGE / 2) * scale * 0.6, t, cheer.current);
    const toScreen = (x: number, y: number) => ({ x: w / 2 + (x - camX) * scale, y: floor - y * scale });

    // The one who attacked last is drawn in front.
    const order = a.state === "attack" && b.state !== "attack" ? [1, 0] : [0, 1];
    for (const i of order) {
      const f = state.fighters[i];
      const target = poseFor(f, t);
      poses.current[i] = poses.current[i] ? blend(poses.current[i]!, target, f.state === "attack" ? 0.55 : 0.3) : target;
      const at = toScreen(f.x, f.y);
      if (stage.current === "street") {
        // A faint reflection in the wet road.
        ctx.save();
        ctx.globalAlpha = 0.18;
        ctx.translate(0, floor * 2 + 4 * (w / 960));
        ctx.scale(1, -1);
        drawFighter(ctx, f, poses.current[i]!, at.x, floor - f.y * scale, scale, t + i);
        ctx.restore();
      }
      drawFighter(ctx, f, poses.current[i]!, at.x, at.y, scale, t + i, flash.current[i] > 0);
      const box = hitBox(f);
      if (box) {
        const a = toScreen(box.x0, box.y0);
        const b = toScreen(box.x1, box.y1);
        drawSwing(ctx, a.x, b.y, b.x, a.y, f.facing);
      }
      if (f.spark && f.spark.t < 12) {
        const s = toScreen(f.spark.x, f.spark.y);
        const size = (f.spark.big ? 40 : 24) * (1 - f.spark.t / 12) * (w / 960);
        ctx.fillStyle = f.spark.blocked ? "#8fd8ff" : f.spark.t < 3 ? "#ffffff" : "#ffd23f";
        ctx.beginPath();
        for (let k = 0; k < 16; k += 1) {
          const angle = (k / 16) * Math.PI * 2;
          const r = k % 2 ? size * 0.35 : size;
          ctx.lineTo(s.x + Math.cos(angle) * r, s.y + Math.sin(angle) * r);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
    for (const p of state.projectiles) {
      const at = toScreen(p.x, p.y);
      drawProjectile(ctx, p, at.x, at.y, scale, t);
    }

    // Health bars, names, round wins and the clock.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const unit = w / 960;
    const barW = 380 * unit;
    const barH = 22 * unit;
    const top = 24 * unit;
    for (const i of [0, 1] as const) {
      const f = state.fighters[i];
      const share = f.health / f.def.health;
      health.current[i] += (share - health.current[i]) * 0.06;
      const x = i === 0 ? 30 * unit : w - 30 * unit - barW;
      // A slanted frame, red where health was just lost, gold for what is left.
      const slant = 14 * unit;
      const bar = (from: number, width: number) => {
        ctx.beginPath();
        if (i === 0) {
          ctx.moveTo(from + slant, top);
          ctx.lineTo(from + width, top);
          ctx.lineTo(from + width - slant, top + barH);
          ctx.lineTo(from, top + barH);
        } else {
          ctx.moveTo(from, top);
          ctx.lineTo(from + width - slant, top);
          ctx.lineTo(from + width, top + barH);
          ctx.lineTo(from + slant, top + barH);
        }
        ctx.closePath();
      };
      ctx.fillStyle = "rgba(10,6,12,0.75)";
      bar(x - 4 * unit, barW + 8 * unit);
      ctx.fill();
      ctx.strokeStyle = "#e8c860";
      ctx.lineWidth = 2 * unit;
      ctx.stroke();
      ctx.save();
      bar(x, barW);
      ctx.clip();
      ctx.fillStyle = "#c8262e";
      const lag = barW * Math.max(share, health.current[i]);
      ctx.fillRect(i === 0 ? x + barW - lag : x, top, lag, barH);
      const gradient = ctx.createLinearGradient(0, top, 0, top + barH);
      gradient.addColorStop(0, share < 0.25 ? "#ff8a6a" : "#fff8a0");
      gradient.addColorStop(0.5, share < 0.25 ? "#ff3a2a" : "#ffd23f");
      gradient.addColorStop(1, share < 0.25 ? "#a0100a" : "#c88a10");
      ctx.fillStyle = gradient;
      const fill = barW * share;
      ctx.fillRect(i === 0 ? x + barW - fill : x, top, fill, barH);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(x, top + 2 * unit, barW, 4 * unit);
      ctx.restore();
      // Combo counter under the bar.
      const c = combo.current[i];
      if (c.life > 0 && c.count >= 2) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life / 20);
        ctx.font = `700 ${30 * unit}px Fredoka, sans-serif`;
        ctx.textAlign = i === 0 ? "left" : "right";
        ctx.lineWidth = 5 * unit;
        ctx.strokeStyle = "#1a0a00";
        ctx.fillStyle = "#ff8a2a";
        const cx = i === 0 ? 30 * unit : w - 30 * unit;
        ctx.strokeText(`${c.count} HITS`, cx, top + barH + 64 * unit);
        ctx.fillText(`${c.count} HITS`, cx, top + barH + 64 * unit);
        ctx.restore();
      }
      ctx.font = `700 ${18 * unit}px Fredoka, sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = i === 0 ? "left" : "right";
      ctx.fillText(f.def.name.toUpperCase(), i === 0 ? x : x + barW, top + barH + 22 * unit);
      for (let k = 0; k < f.wins; k += 1) {
        ctx.fillStyle = "#ffd23f";
        const sx = i === 0 ? x + barW - 14 * unit - k * 24 * unit : x + 14 * unit + k * 24 * unit;
        ctx.beginPath();
        for (let s = 0; s < 10; s += 1) {
          const angle = -Math.PI / 2 + (s * Math.PI) / 5;
          const r = s % 2 ? 4 * unit : 9 * unit;
          ctx.lineTo(sx + Math.cos(angle) * r, top + barH + 16 * unit + Math.sin(angle) * r);
        }
        ctx.fill();
      }
    }
    ctx.font = `700 ${40 * unit}px Fredoka, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 6 * unit;
    const seconds = String(Math.max(0, Math.ceil(state.clock / 60))).padStart(2, "0");
    ctx.strokeText(seconds, w / 2, top + 34 * unit);
    ctx.fillText(seconds, w / 2, top + 34 * unit);
    if (mode === "arcade" && ladder) {
      ctx.font = `700 ${14 * unit}px Fredoka, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillText(`Opponent ${ladder.at + 1} of ${ladder.order.length}`, w / 2, top + 56 * unit);
    }
    if (announce.current) {
      const text = announce.current;
      const pop = Math.min(1, (text.life > 9000 ? 40 : 80 - Math.min(80, text.life)) / 10 + 0.3);
      ctx.font = `700 ${78 * unit * Math.min(1.2, pop)}px Fredoka, sans-serif`;
      ctx.lineWidth = 10 * unit;
      ctx.strokeStyle = "#1a0a00";
      ctx.fillStyle = text.text === "K.O." ? "#ff3048" : "#ffd23f";
      ctx.strokeText(text.text, w / 2, h * 0.42);
      ctx.fillText(text.text, w / 2, h * 0.42);
      if (text.sub) {
        ctx.font = `700 ${34 * unit}px Fredoka, sans-serif`;
        ctx.lineWidth = 6 * unit;
        ctx.strokeText(text.sub, w / 2, h * 0.52);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(text.sub, w / 2, h * 0.52);
      }
    }
  }

  /** Nearby guest: take the host's latest picture of the fight, and send this Mac's buttons. */
  function follow() {
    const snap = net.latest.current;
    if (snap) {
      const defs = game.current.fighters.map((f) => f.def);
      game.current = { ...snap.s, fighters: snap.s.fighters.map((f, i) => ({ ...f, def: defs[i] })) as BrawlState["fighters"] };
    }
    handleEvents(game.current, net.takeEvents() as BrawlEvent[]);
    const h = held.current[0];
    const mine: RemoteHeld = { left: h.left, right: h.right, up: h.up, down: h.down, punch: h.punch, kick: h.kick, special: h.special, taps: taps.current };
    const text = JSON.stringify(mine);
    if (text !== sentHeld.current) {
      sentHeld.current = text;
      net.sendInput(mine);
    }
  }

  useAnimationLoop((elapsed) => {
    clock.current += elapsed;
    if (screen === "fight" && !paused) {
      // Fixed 60 steps a second.
      const steps = Math.min(4, Math.round(elapsed / (1000 / 60)) || 1);
      for (let i = 0; i < steps; i += 1) {
        if (guest) {
          if (i === 0) follow();
        } else tick();
        fade();
      }
    }
    if (screen === "fight" || screen === "between") draw();
  });

  const player = mode === "nearby" ? me : mode === "versus" && picks[0] !== null ? 1 : 0;

  return (
    <div className="brawler" data-screen={screen} data-skin={skin}>
      <div className="brawler__screen">
        <canvas ref={canvas} className="brawler__canvas" aria-label="Street Brawler" style={{ visibility: screen === "fight" || screen === "between" ? "visible" : "hidden" }} />
        {screen === "menu" && (
          <div className="brawler__menu">
            <p className="brawler__title">STREET BRAWLER</p>
            <p className="brawler__lead">Six original fighters, best of three rounds.</p>
            <div className="brawler__modes">
              <button type="button" className="brawler__mode" onClick={() => openSelect("arcade")}>
                <b>Arcade</b>
                <span>Beat all five other fighters, each tougher than the last.</span>
                <small>Titles won: {myBest("brawler", "titles") ?? 0}</small>
              </button>
              <button type="button" className="brawler__mode" onClick={() => openSelect("versus")}>
                <b>Versus</b>
                <span>Two players on one keyboard.</span>
                <small>P1: W A S D + C V B · P2: arrows + , . /</small>
              </button>
              <button
                type="button"
                className="brawler__mode"
                onClick={() => {
                  setMode("nearby");
                  setScreen("lobby");
                }}
              >
                <b>Nearby</b>
                <span>Two players, each on their own Mac in the same room.</span>
                <small>Linked like AirDrop: no Wi‑Fi needed</small>
              </button>
            </div>
          </div>
        )}
        {(screen === "lobby" || (mode === "nearby" && !online && screen !== "menu")) && (
          <div className="brawler__menu">
            <NearbyLobby game="brawler" max={2} seatNames={["Player 1", "Player 2"]} />
            <button
              type="button"
              className="gbtn"
              onClick={() => {
                nearby.leave();
                setScreen("menu");
              }}
            >
              Back
            </button>
          </div>
        )}
        {online && (screen === "select" || screen === "between") && (
          <div className="brawler__nearby-bar">
            <NearbyBar state={link} seatNames={["P1", "P2"]} />
          </div>
        )}
        {screen === "select" && (mode !== "nearby" || online) && (
          <div className="brawler__select">
            <p className="brawler__heading">
              {mode === "nearby"
                ? picks[me] !== null
                  ? `Waiting for ${seatName(me === 0 ? 1 : 0)} to choose…`
                  : "Choose your fighter"
                : mode === "versus"
                  ? `Player ${player + 1}: choose your fighter`
                  : "Choose your fighter"}
            </p>
            <div className="brawler__roster">
              {FIGHTERS.map((fighter, i) => (
                <button
                  key={fighter.id}
                  type="button"
                  className={`brawler__pick${cursor[player] === i ? " brawler__pick--cursor" : ""}${picks[0] === i ? " brawler__pick--p1" : ""}${mode === "nearby" && picks[1] === i ? " brawler__pick--p1" : ""}`}
                  onClick={() => (mode === "nearby" ? picks[me] === null && actNearby({ type: "pick", fighter: i }) : choose(player, i))}
                  onMouseEnter={() => setCursor((c) => (player === 0 ? [i, c[1]] : [c[0], i]))}
                >
                  <canvas
                    ref={(element) => {
                      portraits.current[i] = element;
                    }}
                    width={120}
                    height={120}
                    className="brawler__portrait"
                  />
                  <b>{fighter.name}</b>
                  <span>{fighter.from}</span>
                </button>
              ))}
            </div>
            <FighterCard fighter={FIGHTERS[cursor[player]]} />
          </div>
        )}
        {screen === "fight" && paused && (
          <div className="brawler__card">
            <p className="brawler__card-title">Paused</p>
            <div className="brawler__buttons">
              <button type="button" className="gbtn gbtn--primary" onClick={() => setPaused(false)}>
                Carry on <kbd>Enter</kbd>
              </button>
              <button type="button" className="gbtn" onClick={() => setScreen("menu")}>
                Quit
              </button>
            </div>
          </div>
        )}
        {screen === "between" && result && (
          <div className="brawler__card">
            <p className="brawler__card-title">
              {mode === "nearby"
                ? result.won
                  ? "You win!"
                  : `${result.winner} wins`
                : mode === "versus"
                  ? `${result.winner} wins!`
                  : result.won
                    ? `You beat ${FIGHTERS[ladder!.order[ladder!.at]].name}!`
                    : `${result.winner} wins`}
            </p>
            <div className="brawler__buttons">
              <button type="button" className="gbtn gbtn--primary" onClick={carryOn}>
                {mode === "versus" || mode === "nearby" ? "Choose again" : result.won ? "Next opponent" : "Try again"} <kbd>Enter</kbd>
              </button>
              <button
                type="button"
                className="gbtn"
                onClick={() => {
                  if (mode === "nearby") nearby.leave();
                  setScreen("menu");
                }}
              >
                Menu
              </button>
            </div>
          </div>
        )}
        {screen === "champion" && picks[0] !== null && (
          <div className="brawler__card">
            <p className="brawler__title">CHAMPION!</p>
            <p className="brawler__lead">{FIGHTERS[picks[0]].name} beat every fighter.</p>
            <button type="button" className="gbtn gbtn--primary" onClick={() => setScreen("menu")}>
              Menu
            </button>
          </div>
        )}
      </div>
      <p className="brawler__hint">
        {mode === "versus"
          ? "Player 1: W A S D to move, C punch, V kick, B special. Player 2: arrows, , punch, . kick, / special."
          : mode === "nearby"
            ? "Nearby: move with W A S D or the arrows. J punch, K kick, L special (or F G H, or C V B)."
          : "Move with W A S D or the arrows. J punch, K kick, L special (or F G H)."}{" "}
        Hold towards them for heavy hits, hold back to block, special with ↑ or ↓ for the second special. Round time {ROUND_TIME}s.
      </p>
    </div>
  );
}

/** How to do each fighter's two specials with the special button. */
const HOW = ["special", "↑ or ↓ + special"];
const NAMES: Record<string, string> = { blast: "Energy Blast", rising: "Rising Strike", cyclone: "Cyclone Kick", rush: "Shoulder Rush", shock: "Lightning" };

function FighterCard({ fighter }: { fighter: FighterDef }) {
  const bar = (value: number, label: string) => (
    <div className="brawler__stat">
      <span>{label}</span>
      <i style={{ width: `${Math.round(value * 70)}%` }} />
    </div>
  );
  return (
    <div className="brawler__info">
      <b>{fighter.name}</b>
      {bar(fighter.speed, "Speed")}
      {bar(fighter.power, "Power")}
      {bar(fighter.health / 1000, "Toughness")}
      <p>
        {fighter.specials.map((special, i) => (
          <span key={special}>
            <strong>{NAMES[special]}</strong> {HOW[i]}
          </span>
        ))}
      </p>
    </div>
  );
}
