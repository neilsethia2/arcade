import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myBest, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useSkin } from "../shared";
import { HOLES, newRound, nextHole, shoot, step, totals, type GolfState } from "./engine";
import { GolfScene, type GolfLook } from "./scene";
import "./golf.css";

/**
 * Mini Golf: drag back from the ball (like pulling a slingshot) and let go
 * to putt; the further you pull, the harder. Or aim with ← → and set the
 * strength with ↑ ↓, then press Space. Nine holes with a scorecard.
 */

const NAMES: Record<number, string> = { [-3]: "Albatross", [-2]: "Eagle", [-1]: "Birdie", 0: "Par", 1: "Bogey", 2: "Double bogey", 3: "Triple bogey" };

function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return "Hole in one!";
  return NAMES[strokes - par] ?? `${strokes - par > 0 ? "+" : ""}${strokes - par}`;
}

export function GolfGame() {
  const chosen = useSkin("golf");
  const look: GolfLook = chosen === "night" ? "night" : "summer";
  const [round, setRound] = useState<GolfState>(() => newRound());
  const [, redraw] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  const [card, setCard] = useState(false);
  const [done, setDone] = useState<{ strokes: number; diff: number; best: boolean } | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<GolfScene | null>(null);
  const aim = useRef({ angle: 0, power: 0.4 });
  const dragging = useRef(false);
  const keys = useRef({ left: false, right: false, up: false, down: false });
  const started = useRef(false);

  useEffect(() => {
    if (!canvas.current) return;
    const element = canvas.current;
    const view = new GolfScene(element, look);
    view.setHole(HOLES[round.hole]);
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
    // The hole is set again separately when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look]);

  const pointAim = useCallback(() => {
    const hole = HOLES[round.hole];
    aim.current.angle = Math.atan2(hole.cup.y - round.ball.y, hole.cup.x - round.ball.x);
  }, [round]);

  useEffect(() => {
    scene.current?.setHole(HOLES[round.hole]);
    pointAim();
    // Only when the hole changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round.hole]);

  const take = useCallback(() => {
    if (round.moving || round.sunk || round.finished) return;
    if (!started.current) {
      started.current = true;
      countPlay("golf");
    }
    shoot(round, aim.current.angle, aim.current.power);
    playSound("pongPaddle");
    redraw((n) => n + 1);
  }, [round]);

  const carryOn = useCallback(() => {
    if (!round.sunk) return;
    setBanner(null);
    if (!nextHole(round)) {
      const total = totals(round);
      const best = submitScore("golf", "round", total.strokes);
      setDone({ strokes: total.strokes, diff: total.diff, best });
      setCard(true);
      playSound(best ? "win" : "levelUp");
      return;
    }
    setCard(false);
    redraw((n) => n + 1);
  }, [round]);

  const restart = useCallback(() => {
    const fresh = newRound();
    started.current = false;
    setRound(fresh);
    setDone(null);
    setCard(false);
    setBanner(null);
    scene.current?.setHole(HOLES[0]);
  }, []);

  useEscape(
    useCallback(() => {
      if (card && !done) {
        setCard(false);
        return true;
      }
      return false;
    }, [card, done]),
  );

  useKeys(
    (event) => {
      const key = event.key;
      if (key === "ArrowLeft") keys.current.left = true;
      else if (key === "ArrowRight") keys.current.right = true;
      else if (key === "ArrowUp") keys.current.up = true;
      else if (key === "ArrowDown") keys.current.down = true;
      if (event.repeat) return;
      if (key === " " || key === "Enter") {
        if (done) restart();
        else if (round.sunk) carryOn();
        else take();
      } else if (key === "c" || key === "C") setCard((value) => !value);
    },
    (event) => {
      const key = event.key;
      if (key === "ArrowLeft") keys.current.left = false;
      if (key === "ArrowRight") keys.current.right = false;
      if (key === "ArrowUp") keys.current.up = false;
      if (key === "ArrowDown") keys.current.down = false;
    },
  );

  const toCourse = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return scene.current?.pick(((event.clientX - rect.left) / rect.width) * 2 - 1, -(((event.clientY - rect.top) / rect.height) * 2 - 1)) ?? null;
  };
  const pointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (round.moving || round.sunk) return;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    const point = toCourse(event);
    if (!point) return;
    // Pull back from the ball: the shot goes the opposite way.
    const dx = round.ball.x - point.x;
    const dy = round.ball.y - point.y;
    aim.current.angle = Math.atan2(dy, dx);
    aim.current.power = Math.min(1, Math.hypot(dx, dy) / 6);
  };
  const pointerUp = () => {
    if (!dragging.current) return;
    dragging.current = false;
    if (aim.current.power > 0.03) take();
  };

  useAnimationLoop((elapsed) => {
    const view = scene.current;
    if (!view) return;
    const dt = Math.min(0.05, elapsed / 1000);
    const k = keys.current;
    if (k.left) aim.current.angle += dt * 1.6;
    if (k.right) aim.current.angle -= dt * 1.6;
    if (k.up) aim.current.power = Math.min(1, aim.current.power + dt * 0.6);
    if (k.down) aim.current.power = Math.max(0.02, aim.current.power - dt * 0.6);
    const wasMoving = round.moving;
    for (const event of step(round, dt)) {
      if (event.kind === "wall") playSound("pongWall");
      else if (event.kind === "bumper") playSound("pbBumper");
      else if (event.kind === "water") {
        playSound("drop");
        setBanner("Splash! One stroke penalty");
        window.setTimeout(() => setBanner(null), 1600);
      } else if (event.kind === "lip") playSound("pbRubber");
      else if (event.kind === "sunk") {
        playSound(event.strokes <= event.par ? "bigClear" : "clear");
        setBanner(scoreName(event.strokes, event.par));
        window.setTimeout(() => setCard(true), 1300);
      } else if (event.kind === "pickup") {
        setBanner("Picked up after 8");
        window.setTimeout(() => setCard(true), 1300);
      }
    }
    if (wasMoving && !round.moving && !round.sunk) {
      pointAim();
      redraw((n) => n + 1);
    }
    view.render(round, dt, round.moving || round.sunk ? null : aim.current);
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";
  });

  const hole = HOLES[round.hole];
  const total = totals(round);

  return (
    <div className="golf">
      <div className="golf__frame" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}>
        <canvas ref={canvas} className="golf__canvas" data-drawn="no" aria-label="Mini Golf" />
        <div className="golf__hud">
          <span className="golf__hole">Hole {round.hole + 1}</span>
          <span className="golf__name">{hole.name}</span>
          <span className="golf__par">Par {hole.par}</span>
        </div>
        <div className="golf__strokes">
          <span>Strokes</span>
          <b>{round.strokes}</b>
        </div>
        {banner && <p className="golf__banner">{banner}</p>}
        {(card || done) && (
          <div className="golf__card" onPointerDown={(event) => event.stopPropagation()}>
            <p className="golf__card-title">{done ? (done.best ? "New best round!" : "Round complete") : "Scorecard"}</p>
            <table>
              <thead>
                <tr>
                  <th>Hole</th>
                  {HOLES.map((_, i) => (
                    <th key={i}>{i + 1}</th>
                  ))}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Par</td>
                  {HOLES.map((h, i) => (
                    <td key={i}>{h.par}</td>
                  ))}
                  <td>{HOLES.reduce((sum, h) => sum + h.par, 0)}</td>
                </tr>
                <tr>
                  <td>You</td>
                  {HOLES.map((h, i) => (
                    <td key={i} className={round.card[i] === undefined ? "" : round.card[i] < h.par ? "golf__under" : round.card[i] > h.par ? "golf__over" : ""}>
                      {round.card[i] ?? ""}
                    </td>
                  ))}
                  <td>{total.strokes || ""}</td>
                </tr>
              </tbody>
            </table>
            {done ? (
              <>
                <p className="golf__note">
                  {done.strokes} strokes, {done.diff === 0 ? "level par" : done.diff > 0 ? `${done.diff} over par` : `${-done.diff} under par`}. Best round: {myBest("golf", "round") ?? done.strokes}.
                </p>
                <button type="button" className="gbtn gbtn--primary" onClick={restart}>
                  Play again <kbd>Space</kbd>
                </button>
              </>
            ) : round.sunk ? (
              <button type="button" className="gbtn gbtn--primary" onClick={carryOn}>
                Next hole <kbd>Space</kbd>
              </button>
            ) : (
              <button type="button" className="gbtn" onClick={() => setCard(false)}>
                Back <kbd>C</kbd>
              </button>
            )}
          </div>
        )}
      </div>
      <p className="golf__hint">Drag back from the ball and let go to putt. Or aim with ← →, set the strength with ↑ ↓ and press Space. C shows the scorecard.</p>
    </div>
  );
}
