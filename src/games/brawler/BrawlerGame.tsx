import { useCallback, useEffect, useRef, useState } from "react";
import "@fontsource/fredoka/latin-700.css";
import { addToTally, countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSharpCanvas, useSkin } from "../shared";
import { newBrain, think, type Brain } from "./ai";
import { blend, drawFighter, drawPortrait, drawProjectile, drawStage, poseFor, type Pose } from "./draw";
import { FIGHTERS, NO_INPUT, ROUND_TIME, STAGE, newMatch, step, type BrawlState, type Input } from "./engine";
import { STAGES, type FighterDef } from "./fighters";
import "./brawler.css";

/**
 * Street Brawler: pick a fighter and take on the other five in Arcade
 * (each tougher than the last), or fight a friend on the same keyboard in
 * Versus. Player 1: A D move, W jump, S crouch, F G punch, V B kick.
 * Player 2: arrow keys, K L punch, comma and full stop kick.
 */

type Screen = "menu" | "select" | "fight" | "between" | "champion";
type Mode = "arcade" | "versus";

const P1_KEYS: Record<string, keyof Input> = { a: "left", d: "right", w: "up", s: "down", f: "lp", g: "hp", v: "lk", b: "hk" };
const P2_KEYS: Record<string, keyof Input> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", k: "lp", l: "hp", ",": "lk", ".": "hk" };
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
  const held = useRef<[Input, Input]>([{ ...NO_INPUT }, { ...NO_INPUT }]);
  const poses = useRef<[Pose | null, Pose | null]>([null, null]);
  const health = useRef<[number, number]>([1, 1]);
  const announce = useRef<{ text: string; sub?: string; life: number } | null>(null);
  const stage = useRef<string>("harbour");
  const shake = useRef(0);
  const clock = useRef(0);
  const started = useRef(false);
  const canvas = useSharpCanvas();
  const portraits = useRef<Array<HTMLCanvasElement | null>>([]);

  const beginMatch = useCallback((a: FighterDef, b: FighterDef, level: number) => {
    game.current = newMatch(a, b);
    brain.current = newBrain(level);
    held.current = [{ ...NO_INPUT }, { ...NO_INPUT }];
    poses.current = [null, null];
    health.current = [1, 1];
    announce.current = null;
    stage.current = STAGES[Math.floor(Math.random() * STAGES.length)].id;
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

  const openSelect = useCallback((which: Mode) => {
    setMode(which);
    setPicks([null, null]);
    setCursor([0, 1]);
    setScreen("select");
  }, []);

  const carryOn = useCallback(() => {
    if (!result) return;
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
  }, [result, mode, ladder, picks, beginMatch]);

  useEscape(
    useCallback(() => {
      if (screen === "fight") {
        setPaused((value) => !value);
        return true;
      }
      if (screen === "select" || screen === "between" || screen === "champion") {
        setScreen("menu");
        return true;
      }
      return false;
    }, [screen]),
  );
  useLookAway(() => screen === "fight" && setPaused(true));

  useKeys(
    (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (screen === "fight" && !paused) {
        const p1 = P1_KEYS[key];
        const p2 = P2_KEYS[key];
        if (p1) held.current[0][p1] = true as never;
        // In Arcade, both sets of keys work for player 1.
        if (p2) held.current[mode === "versus" ? 1 : 0][p2] = true as never;
        return;
      }
      if (event.repeat) return;
      if (screen === "select") {
        const player: 0 | 1 = mode === "versus" && picks[0] !== null ? 1 : 0;
        const move = (d: number) => setCursor((c) => (player === 0 ? [(c[0] + d + 6) % 6, c[1]] : [c[0], (c[1] + d + 6) % 6]));
        if (key === "ArrowLeft" || key === "a") move(-1);
        else if (key === "ArrowRight" || key === "d") move(1);
        else if (key === "ArrowUp" || key === "w" || key === "ArrowDown" || key === "s") move(3);
        else if (key === "Enter" || key === " " || key === "f" || key === "k") choose(player, cursor[player]);
      } else if (screen === "between" && (key === "Enter" || key === " ")) carryOn();
      else if (screen === "fight" && paused && (key === "Enter" || key === " ")) setPaused(false);
    },
    (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const p1 = P1_KEYS[key];
      const p2 = P2_KEYS[key];
      if (p1) held.current[0][p1] = false as never;
      if (p2) held.current[mode === "versus" ? 1 : 0][p2] = false as never;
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
    const inputs: [Input, Input] = [{ ...held.current[0] }, mode === "versus" ? { ...held.current[1] } : think(state, 1, brain.current, Math.random)];
    for (const event of step(state, inputs)) {
      switch (event.kind) {
        case "hit":
          playSound(event.big ? "boom" : "crash");
          shake.current = event.big ? 10 : 4;
          break;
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
          const won = event.winner === 0;
          announce.current = { text: mode === "versus" ? `PLAYER ${event.winner + 1} WINS` : won ? "YOU WIN" : "YOU LOSE", sub: winner.def.name.toUpperCase(), life: 9999 };
          if (mode === "arcade") {
            if (won) submitScore("brawler", "ladder", (ladder?.at ?? 0) + 1);
          }
          playSound(won || mode === "versus" ? "win" : "lose");
          window.setTimeout(() => {
            setResult({ won, winner: winner.def.name });
            setScreen("between");
          }, 1800);
          break;
        }
        default:
      }
    }
    if (announce.current && --announce.current.life <= 0) announce.current = null;
    shake.current *= 0.85;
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
    drawStage(ctx, stage.current, w, h, floor, (camX - STAGE / 2) * scale * 0.6, t);
    const toScreen = (x: number, y: number) => ({ x: w / 2 + (x - camX) * scale, y: floor - y * scale });

    // The one who attacked last is drawn in front.
    const order = a.state === "attack" && b.state !== "attack" ? [1, 0] : [0, 1];
    for (const i of order) {
      const f = state.fighters[i];
      const target = poseFor(f, t);
      poses.current[i] = poses.current[i] ? blend(poses.current[i]!, target, f.state === "attack" ? 0.55 : 0.3) : target;
      const at = toScreen(f.x, f.y);
      // Flash white briefly when hit.
      drawFighter(ctx, f, poses.current[i]!, at.x, at.y, scale, t + i);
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
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(x - 3 * unit, top - 3 * unit, barW + 6 * unit, barH + 6 * unit);
      ctx.fillStyle = "#c8262e";
      const lag = barW * Math.max(share, health.current[i]);
      ctx.fillRect(i === 0 ? x + barW - lag : x, top, lag, barH);
      const gradient = ctx.createLinearGradient(0, top, 0, top + barH);
      gradient.addColorStop(0, "#fff27a");
      gradient.addColorStop(1, "#e8b020");
      ctx.fillStyle = gradient;
      const fill = barW * share;
      ctx.fillRect(i === 0 ? x + barW - fill : x, top, fill, barH);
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

  useAnimationLoop((elapsed) => {
    clock.current += elapsed;
    if (screen === "fight" && !paused) {
      // Fixed 60 steps a second.
      const steps = Math.min(4, Math.round(elapsed / (1000 / 60)) || 1);
      for (let i = 0; i < steps; i += 1) tick();
    }
    if (screen === "fight" || screen === "between") draw();
  });

  const player = mode === "versus" && picks[0] !== null ? 1 : 0;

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
                <small>P1 WASD + F G V B · P2 arrows + K L , .</small>
              </button>
            </div>
          </div>
        )}
        {screen === "select" && (
          <div className="brawler__select">
            <p className="brawler__heading">{mode === "versus" ? `Player ${player + 1}: choose your fighter` : "Choose your fighter"}</p>
            <div className="brawler__roster">
              {FIGHTERS.map((fighter, i) => (
                <button
                  key={fighter.id}
                  type="button"
                  className={`brawler__pick${cursor[player] === i ? " brawler__pick--cursor" : ""}${picks[0] === i ? " brawler__pick--p1" : ""}`}
                  onClick={() => choose(player, i)}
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
            <p className="brawler__card-title">{mode === "versus" ? `${result.winner} wins!` : result.won ? `You beat ${FIGHTERS[ladder!.order[ladder!.at]].name}!` : `${result.winner} wins`}</p>
            <div className="brawler__buttons">
              <button type="button" className="gbtn gbtn--primary" onClick={carryOn}>
                {mode === "versus" ? "Choose again" : result.won ? "Next opponent" : "Try again"} <kbd>Enter</kbd>
              </button>
              <button type="button" className="gbtn" onClick={() => setScreen("menu")}>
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
        {mode === "versus" ? "P1: A D move, W jump, S crouch, F G punch, V B kick. P2: arrows, K L punch, , . kick." : "Move with A D or ← →, jump W/↑, crouch S/↓. Punch F G (or K L), kick V B (or , .). Hold back to block."} Round time {ROUND_TIME}s.
      </p>
    </div>
  );
}

const MOTIONS: Record<string, string> = {
  blast: "↓ ↘ → + punch",
  rising: "→ ↓ ↘ + punch",
  cyclone: "↓ ↙ ← + kick",
  rush: "hold ←, then → + punch",
  shock: "punch 3 times fast",
};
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
        {fighter.specials.map((special) => (
          <span key={special}>
            <strong>{NAMES[special]}</strong> {MOTIONS[special]}
          </span>
        ))}
      </p>
    </div>
  );
}
