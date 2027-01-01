import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import "@fontsource/fredoka/latin-500.css";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound, type SoundName } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import type { LookId } from "./art";
import { DotMatrix, grouped, type DmdScreen } from "./dmd";
import { BALLS_PER_GAME, STEP, missionInfo, newGame, step, type Game, type GameEvent, type Input } from "./engine";
import { PinballScene, type Quality } from "./scene";
import "./pinball.css";

/**
 * The Pinball Galaxy screen: the 3D table in the middle, the dot-matrix
 * display and the current mission on the left, the controls on the right.
 * The rules are in engine.ts, the table layout in table.ts and the drawing
 * in scene.ts.
 */

type Phase = "ready" | "playing" | "over";

interface Message {
  screen: DmdScreen;
  until: number;
  priority: number;
}

const QUALITY_NAMES = ["Low", "Medium", "High", "Ultra"];
const MAX_STEPS = 12;

const LEFT_KEYS = new Set(["ArrowLeft", "KeyZ", "ShiftLeft"]);
const RIGHT_KEYS = new Set(["ArrowRight", "Slash", "ShiftRight"]);
const PLUNGER_KEYS = new Set(["Space", "ArrowDown"]);
const NUDGE_KEYS = new Set(["ArrowUp", "KeyX"]);

export function PinballGame() {
  const skin = (useSkin("pinball") as LookId) || "galaxy";
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState({ ball: 1, extra: 0, mission: "", task: "", progress: 0, goal: 1, done: 0, multiball: false });
  const [final, setFinal] = useState<{ score: number; best: boolean } | null>(null);
  const [best, setBest] = useState(() => myBest("pinball", "score") ?? 0);
  const [showFps, setShowFps] = useState(false);

  const canvas = useRef<HTMLCanvasElement | null>(null);
  const dmdCanvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<PinballScene | null>(null);
  const dmd = useRef<DotMatrix | null>(null);
  const game = useRef<Game | null>(null);
  const held = useRef({ left: false, right: false, plunger: false });
  const nudge = useRef(false);
  const spare = useRef(0);
  const message = useRef<Message | null>(null);
  const clock = useRef(0);
  const overTimer = useRef(0);
  const frameTimes = useRef<number[]>([]);
  const quality = useRef<Quality>(2);
  const raised = useRef(false);
  const fpsText = useRef<HTMLSpanElement | null>(null);
  const pointers = useRef(new Map<number, "left" | "right">());

  useEffect(() => () => window.clearTimeout(overTimer.current), []);

  // The 3D table lives for as long as the screen is open, and is rebuilt if the look changes.
  useEffect(() => {
    if (!canvas.current) return;
    const element = canvas.current;
    const view = new PinballScene(element, skin === "nova" ? "nova" : "galaxy");
    view.setQuality(quality.current, true);
    scene.current = view;
    const fit = () => view.resize(element.clientWidth, element.clientHeight);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    // Fonts used on the playfield art may arrive after the first paint; nothing else waits for them.
    return () => {
      observer.disconnect();
      view.dispose();
      scene.current = null;
    };
  }, [skin]);

  useEffect(() => {
    dmd.current = new DotMatrix();
  }, []);

  const say = useCallback((lines: string[], seconds: number, priority: number, flash = false) => {
    const current = message.current;
    if (current && current.until > clock.current && current.priority > priority) return;
    message.current = { screen: { lines, flash }, until: clock.current + seconds, priority };
  }, []);

  const start = useCallback(() => {
    window.clearTimeout(overTimer.current);
    game.current = newGame();
    held.current = { left: false, right: false, plunger: false };
    spare.current = 0;
    message.current = null;
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("pinball");
    playSound("pbMission");
    say(["BALL 1", "PULL BACK THE PLUNGER"], 3, 1);
  }, [say]);

  useEscape(
    useCallback(() => {
      if (phase === "playing") {
        setPaused((value) => !value);
        return true;
      }
      return false;
    }, [phase]),
  );

  useLookAway(() => {
    if (phase === "playing") setPaused(true);
  });

  useKeys(
    (event) => {
      if (event.code === "KeyF") {
        setShowFps((value) => !value);
        return;
      }
      if (phase !== "playing") {
        if (!event.repeat && (event.code === "Enter" || event.code === "Space")) start();
        return;
      }
      if (event.code === "KeyP") {
        setPaused((value) => !value);
        return;
      }
      if (paused) {
        if (event.code === "Enter" || event.code === "Space") setPaused(false);
        return;
      }
      if (event.repeat) return;
      if (LEFT_KEYS.has(event.code)) held.current.left = true;
      if (RIGHT_KEYS.has(event.code)) held.current.right = true;
      if (PLUNGER_KEYS.has(event.code)) held.current.plunger = true;
      if (NUDGE_KEYS.has(event.code)) nudge.current = true;
    },
    (event) => {
      if (LEFT_KEYS.has(event.code)) held.current.left = false;
      if (RIGHT_KEYS.has(event.code)) held.current.right = false;
      if (PLUNGER_KEYS.has(event.code)) held.current.plunger = false;
    },
  );

  // Clicking or touching the left or right half of the table works the flippers too.
  const pointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (phase !== "playing" || paused) return;
    const box = event.currentTarget.getBoundingClientRect();
    const side = event.clientX - box.left < box.width / 2 ? "left" : "right";
    pointers.current.set(event.pointerId, side);
    held.current[side] = true;
  };
  const pointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const side = pointers.current.get(event.pointerId);
    if (!side) return;
    pointers.current.delete(event.pointerId);
    if (![...pointers.current.values()].includes(side)) held.current[side] = false;
  };

  function sound(name: SoundName) {
    playSound(name);
  }

  function react(events: GameEvent[]) {
    const current = game.current;
    if (!current) return;
    for (const event of events) {
      switch (event.kind) {
        case "flip":
          sound("pbFlip");
          break;
        case "bumper":
          sound("pbBumper");
          break;
        case "sling":
          sound("pbSling");
          break;
        case "wall":
          sound(event.rubber ? "pbRubber" : "pbWall");
          break;
        case "target":
        case "standup":
          sound("pbTarget");
          break;
        case "lane":
        case "inlane":
          sound("pbLane");
          break;
        case "spinner":
          for (let i = 0; i < Math.min(event.spins, 14); i += 1) window.setTimeout(() => playSound("pbSpinner"), i * 38);
          break;
        case "orbit":
          sound("pbOrbit");
          say(["ORBIT", grouped(30_000)], 1.2, 1);
          break;
        case "hole":
          sound("pbHole");
          say(["BLACK HOLE", grouped(20_000)], 1.4, 1);
          break;
        case "holeEject":
          sound("pbEject");
          break;
        case "launch":
          sound("pbLaunch");
          break;
        case "lanesComplete":
          sound("pbMission");
          say([`BONUS ${event.multiplier}X`, "TOP LANES COMPLETE"], 2, 2);
          break;
        case "bankComplete":
          sound("pbMission");
          say(current.multiball ? ["MOON TARGETS", grouped(50_000)] : ["LOCK IS LIT", "SHOOT THE BLACK HOLE"], 2.2, 2);
          break;
        case "comets":
          sound("pbMission");
          say(["SUPER SPINNER", "20 SECONDS"], 2, 2);
          break;
        case "lock":
          sound("pbLock");
          say([`BALL ${event.count} LOCKED`], 2, 3, true);
          break;
        case "multiball":
          sound("pbMultiball");
          say(["MULTIBALL", "SHOOT THE ORBIT FOR JACKPOTS"], 3, 5, true);
          break;
        case "jackpot":
          sound("pbJackpot");
          say(["JACKPOT", grouped(event.value)], 2, 5, true);
          break;
        case "superJackpot":
          sound("pbJackpot");
          say(["SUPER JACKPOT", grouped(event.value)], 2.5, 6, true);
          break;
        case "skillShot":
          sound("pbSkill");
          say(["SKILL SHOT", grouped(event.value)], 2.2, 4, true);
          break;
        case "missionStart": {
          const info = missionInfo(event.id);
          say([info.name.toUpperCase(), info.task.toUpperCase()], 2.6, 2);
          break;
        }
        case "missionDone":
          sound("pbJackpot");
          say([`${missionInfo(event.id).name.toUpperCase()}`, `COMPLETE  ${grouped(event.value)}`], 2.6, 4, true);
          break;
        case "galaxyMaster":
          sound("pbMultiball");
          say(["GALAXY MASTER", grouped(event.value)], 3.5, 7, true);
          break;
        case "extraBallLit":
          say(["EXTRA BALL", "IS LIT AT THE BLACK HOLE"], 2.4, 3);
          break;
        case "extraBall":
          sound("extraLife");
          say(["EXTRA BALL"], 2.4, 5, true);
          break;
        case "ballSaved":
          sound("pbSaved");
          say(["BALL SAVED"], 2, 4, true);
          break;
        case "tiltWarning":
          sound("pbWarning");
          say(["DANGER"], 1.2, 6, true);
          break;
        case "tilt":
          sound("pbTilt");
          say(["TILT"], 4, 8, true);
          break;
        case "drain":
          if (current.balls.length === 0 && current.autoLaunches === 0) sound("pbDrain");
          break;
        case "ballOver":
          say(event.tilted ? ["TILTED", "NO BONUS"] : ["BONUS", `${grouped(event.bonus / event.multiplier)} X ${event.multiplier}`], 2.5, 7);
          break;
        case "newBall":
          say(event.shootAgain ? ["SHOOT AGAIN"] : [`BALL ${event.number}`], 2, 7, event.shootAgain);
          break;
        case "gameOver": {
          sound("lose");
          say(["GAME OVER", grouped(event.score)], 60, 9);
          const newBest = submitScore("pinball", "score", event.score);
          setBest(myBest("pinball", "score") ?? event.score);
          if (newBest) window.setTimeout(() => playSound("win"), 700);
          overTimer.current = window.setTimeout(() => {
            setFinal({ score: event.score, best: newBest });
            setPhase("over");
          }, 1600);
          break;
        }
        default:
      }
    }
  }

  function watchFrameRate(elapsed: number) {
    const times = frameTimes.current;
    times.push(elapsed);
    if (times.length < 90) return;
    const sorted = times.slice().sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length * 0.6)];
    frameTimes.current = [];
    const view = scene.current;
    if (!view) return;
    if (typical > 21 && quality.current > 0) {
      quality.current = (quality.current - 1) as Quality;
      view.setQuality(quality.current);
    } else if (typical < 12 && quality.current < 3 && !raised.current && window.devicePixelRatio > 1.5) {
      raised.current = true;
      quality.current = (quality.current + 1) as Quality;
      view.setQuality(quality.current);
    }
    if (fpsText.current) fpsText.current.textContent = `${Math.round(1000 / Math.max(1, typical))} fps · ${QUALITY_NAMES[quality.current]}`;
  }

  function currentScreen(): DmdScreen {
    const current = game.current;
    if (message.current && message.current.until > clock.current) return message.current.screen;
    if (!current || phase === "ready") {
      const page = Math.floor(clock.current / 3) % 3;
      if (page === 0) return { lines: ["PINBALL", "GALAXY"] };
      if (page === 1) return { lines: ["HIGH SCORE", grouped(best)] };
      return { lines: ["PRESS ENTER", "TO START"] };
    }
    const info = missionInfo(current.mission);
    const footer = Math.floor(clock.current / 4) % 2 === 0 ? `BALL ${current.ballNumber}` : `${info.name.toUpperCase()} ${current.missionProgress}/${info.goal}`;
    return { lines: [grouped(current.score), footer] };
  }

  useAnimationLoop((elapsed) => {
    const view = scene.current;
    if (!view) return;
    const seconds = elapsed / 1000;
    if (!paused) clock.current += seconds;
    const events: GameEvent[] = [];
    const current = game.current;
    if (current && phase === "playing" && !paused) {
      spare.current += seconds;
      let steps = 0;
      while (spare.current >= STEP && steps < MAX_STEPS) {
        const input: Input = { ...held.current, nudge: nudge.current };
        nudge.current = false;
        step(current, input);
        events.push(...current.events);
        spare.current -= STEP;
        steps += 1;
      }
      if (steps === MAX_STEPS) spare.current = 0;
      react(events);
      watchFrameRate(elapsed);
      const info = missionInfo(current.mission);
      const next = {
        ball: current.ballNumber,
        extra: current.extraBalls,
        mission: info.name,
        task: info.task,
        progress: Math.min(current.missionProgress, info.goal),
        goal: info.goal,
        done: current.missionsDone.length,
        multiball: current.multiball,
      };
      if (JSON.stringify(next) !== JSON.stringify(hud)) setHud(next);
    }
    view.render(phase === "ready" ? null : current, paused ? 0 : seconds, events);
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";
    if (dmd.current && dmdCanvas.current) dmd.current.draw(dmdCanvas.current, currentScreen(), clock.current);
  });

  const ballsLeft = Math.max(0, BALLS_PER_GAME - hud.ball) + hud.extra;

  return (
    <div className={`pb pb--${skin === "nova" ? "nova" : "galaxy"}`} data-phase={paused ? "paused" : phase}>
      <div className="pb__stage" onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={pointerUp}>
        <canvas ref={canvas} className="pb__table" data-drawn="no" aria-label="Pinball table" />
      </div>

      <aside className="pb__side pb__side--left">
        <div className="pb__dmd-frame">
          <canvas ref={dmdCanvas} className="pb__dmd" aria-label="Score display" />
        </div>
        {phase === "playing" && (
          <>
            <div className="pb__card">
              <p className="pb__label">Ball</p>
              <p className="pb__big">
                {hud.ball} <span>of {BALLS_PER_GAME}</span>
              </p>
              <p className="pb__note">{ballsLeft === 0 ? "Last ball" : `${ballsLeft} more to come`}{hud.extra > 0 ? " (extra ball)" : ""}</p>
            </div>
            <div className="pb__card">
              <p className="pb__label">{hud.multiball ? "Multiball" : `Mission ${hud.done + 1}`}</p>
              <p className="pb__mission">{hud.multiball ? "Jackpots!" : hud.mission}</p>
              <p className="pb__note">{hud.multiball ? "Orbit = jackpot, black hole = super jackpot" : hud.task}</p>
              {!hud.multiball && (
                <div className="pb__meter">
                  <span style={{ width: `${(hud.progress / hud.goal) * 100}%` }} />
                </div>
              )}
            </div>
          </>
        )}
      </aside>

      <aside className="pb__side pb__side--right">
        <div className="pb__card">
          <p className="pb__label">High score</p>
          <p className="pb__big pb__big--small">{grouped(best)}</p>
        </div>
        <div className="pb__card pb__keys">
          <p><kbd>←</kbd><kbd>Z</kbd> Left flipper</p>
          <p><kbd>→</kbd><kbd>/</kbd> Right flipper</p>
          <p><kbd>Space</kbd> Hold, let go to launch</p>
          <p><kbd>↑</kbd> Bump the table</p>
          <p><kbd>Esc</kbd> Pause</p>
        </div>
        {showFps && (
          <p className="pb__fps">
            <span ref={fpsText}>measuring…</span>
          </p>
        )}
      </aside>

      {phase === "ready" && (
        <div className="pb__overlay">
          <div className="pb__panel">
            <p className="pb__title">Pinball Galaxy</p>
            <p className="pb__note">Three balls. Finish missions, lock two balls in the black hole for multiball, and chase the jackpots.</p>
            <button type="button" className="pb__button" onClick={start}>
              Start game <kbd>Enter</kbd>
            </button>
          </div>
        </div>
      )}
      {paused && phase === "playing" && (
        <div className="pb__overlay">
          <div className="pb__panel">
            <p className="pb__title">Paused</p>
            <button type="button" className="pb__button" onClick={() => setPaused(false)}>
              Resume <kbd>Esc</kbd>
            </button>
          </div>
        </div>
      )}
      {phase === "over" && final && (
        <div className="pb__overlay">
          <div className="pb__panel">
            <p className="pb__title">{final.best ? "New high score!" : "Game over"}</p>
            <p className="pb__score">{grouped(final.score)}</p>
            <button type="button" className="pb__button" onClick={start}>
              Play again <kbd>Enter</kbd>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
