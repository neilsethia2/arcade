import { useCallback, useEffect, useRef, useState } from "react";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import { ZONE_NAMES, hop, newGame, step, type HopperState } from "./engine";
import { HopperScene, type HopperLook } from "./scene";
import "./hopper.css";

/** Road Hopper: arrow keys (or WASD) to hop; swipe-free, one square at a time. */

type Phase = "ready" | "playing" | "over";

const CAUSES: Record<string, string> = {
  car: "Flattened by a car",
  train: "Hit by a train",
  water: "Fell in the river",
  drift: "Carried away down the river",
  hawk: "Snatched by the hawk",
};

export function HopperGame() {
  const chosen = useSkin("hopper");
  const look: HopperLook = chosen === "night" ? "night" : "day";
  const [phase, setPhase] = useState<Phase>("ready");
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState({ score: 0, coins: 0 });
  const [zone, setZone] = useState<{ name: string; key: number } | null>(null);
  const [final, setFinal] = useState<{ score: number; cause: string; best: boolean } | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<HopperScene | null>(null);
  const state = useRef<HopperState>(newGame());

  useEffect(() => {
    if (!canvas.current) return;
    const element = canvas.current;
    const view = new HopperScene(element, look);
    scene.current = view;
    const fit = () => view.resize(element.clientWidth, element.clientHeight);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
      view.dispose();
      scene.current = null;
    };
  }, [look]);

  const begin = useCallback(() => {
    state.current = newGame();
    scene.current?.reset();
    setHud({ score: 0, coins: 0 });
    setZone(null);
    setFinal(null);
    setPaused(false);
    setPhase("playing");
    countPlay("hopper");
  }, []);

  useEscape(
    useCallback(() => {
      if (phase === "playing") {
        setPaused((value) => !value);
        return true;
      }
      return false;
    }, [phase]),
  );
  useLookAway(() => phase === "playing" && setPaused(true));

  useKeys((event) => {
    const key = event.key;
    if (phase !== "playing") {
      if (!event.repeat && (key === " " || key === "Enter" || key.startsWith("Arrow"))) begin();
      return;
    }
    if (key === "p" || key === "P") {
      setPaused((value) => !value);
      return;
    }
    if (paused) {
      if (key === " ") setPaused(false);
      return;
    }
    const direction =
      key === "ArrowUp" || key === "w" || key === "W" || key === " " ? "up" :
      key === "ArrowDown" || key === "s" || key === "S" ? "down" :
      key === "ArrowLeft" || key === "a" || key === "A" ? "left" :
      key === "ArrowRight" || key === "d" || key === "D" ? "right" : null;
    if (direction && hop(state.current, direction).length) playSound("jump");
  });

  useAnimationLoop((elapsed) => {
    const view = scene.current;
    if (!view) return;
    const dt = Math.min(0.05, elapsed / 1000);
    const current = state.current;
    if (phase === "playing" && !paused) {
      for (const event of step(current, dt)) {
        if (event.kind === "coin") playSound("eat");
        else if (event.kind === "warning") playSound("pbWarning");
        else if (event.kind === "train") playSound("pbTilt");
        else if (event.kind === "score") setHud({ score: current.best, coins: current.coins });
        else if (event.kind === "zone") {
          playSound("milestone");
          setZone({ name: ZONE_NAMES[event.zone], key: current.time });
        }
        else if (event.kind === "dead") {
          playSound(event.cause === "water" || event.cause === "drift" ? "drop" : "crash");
          const best = submitScore("hopper", "score", current.best);
          window.setTimeout(() => {
            setFinal({ score: current.best, cause: CAUSES[event.cause] ?? "", best });
            setPhase("over");
            playSound(best ? "win" : "lose");
          }, 1100);
        }
      }
      if (current.coins !== hud.coins) setHud({ score: current.best, coins: current.coins });
    } else if (phase === "over") step(current, 0);
    view.render(current, paused ? 0 : dt);
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";
  });

  return (
    <div className="hopper" data-phase={paused ? "paused" : phase}>
      <div className="hopper__frame">
        <canvas ref={canvas} className="hopper__canvas" data-drawn="no" aria-label="Road Hopper" />
        <div className="hopper__hud">
          <span className="hopper__score">{hud.score}</span>
          <span className="hopper__coins">● {hud.coins}</span>
        </div>
        <span className="hopper__best">Top {myBest("hopper", "score") ?? 0}</span>
        {zone && phase === "playing" && (
          <span key={zone.key} className="hopper__zone">
            {zone.name}
          </span>
        )}
        {phase === "ready" && (
          <div className="hopper__card">
            <p className="hopper__title">Road Hopper</p>
            <p className="hopper__note">Hop with the arrow keys. Dodge cars, lorries and racers, cross rivers on logs, lily pads, ice and diving turtles, and watch the train signals. The land changes as you go: town, swamp, snow, desert. Don't dawdle, or the hawk comes.</p>
            <p className="hopper__go">Press an arrow to start</p>
          </div>
        )}
        {paused && phase === "playing" && (
          <div className="hopper__card">
            <p className="hopper__title">Paused</p>
            <p className="hopper__go">Space to carry on</p>
          </div>
        )}
        {phase === "over" && final && (
          <div className="hopper__card">
            <p className="hopper__title">{final.best ? "New top score!" : final.cause}</p>
            <p className="hopper__big">{final.score}</p>
            {final.best && <p className="hopper__note">{final.cause}</p>}
            <p className="hopper__go">Press an arrow to go again</p>
          </div>
        )}
      </div>
    </div>
  );
}
