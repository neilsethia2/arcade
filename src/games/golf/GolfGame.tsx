import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import "@fontsource/fredoka/latin-700.css";
import { countPlay, myBest, myCreations, saveMyCreations, submitScore } from "../../services/actions";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useSkin } from "../shared";
import { cleanDesign, designProblem, designToHole, emptyDesign, type Design } from "./builder";
import { CourseBuilder } from "./CourseBuilder";
import { NearbyGolf } from "./NearbyGolf";
import { nearby } from "../../services/nearby";
import { useLeaveNearbyOnExit } from "../nearby";
import { ADVENTURE, HOLES, newRound, nextHole, shoot, step, totals, type GolfState } from "./engine";
import type { Hole } from "./holes";
import { GolfScene, type GolfLook } from "./scene";
import "./golf.css";

/**
 * Mini Golf: drag back from the ball (like pulling a slingshot) and let go
 * to putt; the further you pull, the harder. Or aim with ← → and set the
 * strength with ↑ ↓, then press Space. Two nine-hole courses (Classic and
 * the harder Adventure), the holes you build yourself, and the Course
 * Builder to make them.
 */

const NAMES: Record<number, string> = { [-3]: "Albatross", [-2]: "Eagle", [-1]: "Birdie", 0: "Par", 1: "Bogey", 2: "Double bogey", 3: "Triple bogey" };

function scoreName(strokes: number, par: number): string {
  if (strokes === 1) return "Hole in one!";
  return NAMES[strokes - par] ?? `${strokes - par > 0 ? "+" : ""}${strokes - par}`;
}

type Mode = "menu" | "play" | "build" | "nearby";
type Course = "classic" | "adventure" | "mine" | "test";

const COURSE_INFO: Record<"classic" | "adventure", { name: string; note: string; board: string; holes: Hole[] }> = {
  classic: { name: "Classic", note: "Nine friendly holes: a dogleg, a windmill, sand, water and bumpers.", board: "round", holes: HOLES },
  adventure: { name: "Adventure", note: "Nine harder holes: pipes, humps and dips, boost pads, twin windmills and a drawbridge.", board: "adventure", holes: ADVENTURE },
};

/** The player's saved holes, checked as they load. */
function loadDesigns(): Design[] {
  const saved = myCreations("golf") as { designs?: unknown[] } | undefined;
  return (saved?.designs ?? []).map(cleanDesign).filter((design): design is Design => design !== null);
}

export function GolfGame() {
  const chosen = useSkin("golf");
  const look: GolfLook = chosen === "night" ? "night" : "summer";
  const [mode, setMode] = useState<Mode>("menu");
  const [course, setCourse] = useState<Course>("classic");
  const [round, setRound] = useState<GolfState>(() => newRound());
  const [designs, setDesigns] = useState<Design[]>(loadDesigns);
  const [testId, setTestId] = useState<string | undefined>(undefined);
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
  const holes = round.course;
  useLeaveNearbyOnExit();

  useEffect(() => {
    if (!canvas.current || mode === "build" || mode === "nearby") return;
    const element = canvas.current;
    const view = new GolfScene(element, look);
    view.setHole(round.course[round.hole]);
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
  }, [look, mode === "build" || mode === "nearby"]);

  const pointAim = useCallback(() => {
    const hole = round.course[round.hole];
    aim.current.angle = Math.atan2(hole.cup.y - round.ball.y, hole.cup.x - round.ball.x);
  }, [round]);

  useEffect(() => {
    scene.current?.setHole(round.course[round.hole]);
    pointAim();
    // Only when the hole or course changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, round.hole]);

  /** Starts a round on a course. */
  const play = useCallback((which: Course, course: Hole[]) => {
    started.current = false;
    setCourse(which);
    setRound(newRound(Math.random, course));
    setDone(null);
    setCard(false);
    setBanner(null);
    setMode("play");
  }, []);

  const saveDesigns = useCallback((next: Design[]) => {
    setDesigns(next);
    saveMyCreations("golf", { designs: next });
  }, []);

  const openBuilder = useCallback(() => {
    if (designs.length === 0) saveDesigns([emptyDesign(`h${Date.now().toString(36)}`, "My hole 1")]);
    setMode("build");
  }, [designs.length, saveDesigns]);

  const take = useCallback(() => {
    if (round.moving || round.sunk || round.finished || mode !== "play") return;
    if (!started.current) {
      started.current = true;
      countPlay("golf");
    }
    shoot(round, aim.current.angle, aim.current.power);
    playSound("pongPaddle");
    redraw((n) => n + 1);
  }, [round, mode]);

  const carryOn = useCallback(() => {
    if (!round.sunk) return;
    setBanner(null);
    if (!nextHole(round)) {
      const total = totals(round);
      // Only the two built-in courses have score tables.
      const board = course === "classic" || course === "adventure" ? COURSE_INFO[course].board : null;
      const best = board ? submitScore("golf", board, total.strokes) : false;
      setDone({ strokes: total.strokes, diff: total.diff, best });
      setCard(true);
      playSound(best ? "win" : "levelUp");
      return;
    }
    setCard(false);
    redraw((n) => n + 1);
  }, [round, course]);

  const restart = useCallback(() => {
    if (course === "test") {
      setMode("build");
      return;
    }
    play(course, round.course);
  }, [course, play, round.course]);

  const toMenu = useCallback(() => {
    setMode(course === "test" ? "build" : "menu");
    setCard(false);
    setDone(null);
    setBanner(null);
  }, [course]);

  useEscape(
    useCallback(() => {
      if (mode === "play" && card && !done) {
        setCard(false);
        return true;
      }
      if (mode === "play") {
        toMenu();
        return true;
      }
      if (mode === "nearby") {
        nearby.leave();
        setMode("menu");
        return true;
      }
      return false;
    }, [card, done, mode, toMenu]),
  );

  useKeys(
    (event) => {
      if (mode !== "play") return;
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
    if (mode !== "play" || round.moving || round.sunk) return;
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
    if (!view || mode === "build" || mode === "nearby") return;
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
      else if (event.kind === "tunnel") playSound("pbHole");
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
    view.render(round, dt, mode === "play" && !round.moving && !round.sunk ? aim.current : null);
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";
  });

  if (mode === "nearby") {
    return (
      <div className="golf golf--nearby">
        <NearbyGolf look={look} />
        <button
          type="button"
          className="gbtn golf__back"
          onClick={() => {
            nearby.leave();
            setMode("menu");
          }}
        >
          Back to courses
        </button>
      </div>
    );
  }

  if (mode === "build") {
    return (
      <div className="golf golf--build">
        <CourseBuilder
          designs={designs}
          startId={testId}
          onChange={saveDesigns}
          onPlay={(design) => {
            setTestId(design.id);
            play("test", [designToHole(design)]);
          }}
          onPlayAll={() => play("mine", designs.filter((design) => !designProblem(design)).map(designToHole))}
          onExit={() => setMode("menu")}
        />
      </div>
    );
  }

  const hole = holes[round.hole];
  const total = totals(round);
  const playable = designs.filter((design) => !designProblem(design));

  return (
    <div className="golf">
      <div className="golf__frame" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}>
        <canvas ref={canvas} className="golf__canvas" data-drawn="no" aria-label="Mini Golf" />
        {mode === "play" && (
          <>
            <div className="golf__hud">
              <span className="golf__hole">Hole {round.hole + 1}</span>
              <span className="golf__name">{hole.name}</span>
              <span className="golf__par">Par {hole.par}</span>
            </div>
            <div className="golf__strokes">
              <span>Strokes</span>
              <b>{round.strokes}</b>
            </div>
          </>
        )}
        {banner && <p className="golf__banner">{banner}</p>}
        {mode === "menu" && (
          <div className="golf__menu" onPointerDown={(event) => event.stopPropagation()}>
            <p className="golf__menu-title">Mini Golf</p>
            <div className="golf__courses">
              {(["classic", "adventure"] as const).map((id) => (
                <button key={id} type="button" className="golf__course" onClick={() => play(id, COURSE_INFO[id].holes)}>
                  <b>{COURSE_INFO[id].name}</b>
                  <span>{COURSE_INFO[id].note}</span>
                  <small>
                    Par {COURSE_INFO[id].holes.reduce((sum, h) => sum + h.par, 0)} · Best {myBest("golf", COURSE_INFO[id].board) ?? "none yet"}
                  </small>
                </button>
              ))}
              <button type="button" className="golf__course" disabled={playable.length === 0} onClick={() => play("mine", playable.map(designToHole))}>
                <b>My holes</b>
                <span>{playable.length ? `Play the ${playable.length} hole${playable.length === 1 ? "" : "s"} you've built.` : "Build a hole first, then play it here."}</span>
                <small>{playable.length ? `Par ${playable.reduce((sum, d) => sum + d.par, 0)}` : " "}</small>
              </button>
              <button type="button" className="golf__course" onClick={() => setMode("nearby")}>
                <b>Play nearby</b>
                <span>Two to four players, each on their own Mac in the same room, taking turns on each hole.</span>
                <small>Like AirDrop: no Wi‑Fi needed</small>
              </button>
              <button type="button" className="golf__course golf__course--build" onClick={openBuilder}>
                <b>Course Builder</b>
                <span>Draw your own holes with carpet, sand, water, slopes, bricks, bumpers and windmills.</span>
                <small>{designs.length ? `${designs.length} saved` : "New"}</small>
              </button>
            </div>
          </div>
        )}
        {mode === "play" && (card || done) && (
          <div className="golf__card" onPointerDown={(event) => event.stopPropagation()}>
            <p className="golf__card-title">{done ? (done.best ? "New best round!" : course === "test" ? "Hole played" : "Round complete") : "Scorecard"}</p>
            <div className="golf__table">
              <table>
                <thead>
                  <tr>
                    <th>Hole</th>
                    {holes.map((_, i) => (
                      <th key={i}>{i + 1}</th>
                    ))}
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Par</td>
                    {holes.map((h, i) => (
                      <td key={i}>{h.par}</td>
                    ))}
                    <td>{holes.reduce((sum, h) => sum + h.par, 0)}</td>
                  </tr>
                  <tr>
                    <td>You</td>
                    {holes.map((h, i) => (
                      <td key={i} className={round.card[i] === undefined ? "" : round.card[i] < h.par ? "golf__under" : round.card[i] > h.par ? "golf__over" : ""}>
                        {round.card[i] ?? ""}
                      </td>
                    ))}
                    <td>{total.strokes || ""}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {done ? (
              <>
                <p className="golf__note">
                  {done.strokes} strokes, {done.diff === 0 ? "level par" : done.diff > 0 ? `${done.diff} over par` : `${-done.diff} under par`}.
                  {course === "classic" || course === "adventure" ? ` Best round: ${myBest("golf", COURSE_INFO[course].board) ?? done.strokes}.` : ""}
                </p>
                <div className="golf__buttons">
                  <button type="button" className="gbtn gbtn--primary" onClick={restart}>
                    {course === "test" ? "Back to the builder" : "Play again"} <kbd>Space</kbd>
                  </button>
                  {course !== "test" && (
                    <button type="button" className="gbtn" onClick={toMenu}>
                      Courses
                    </button>
                  )}
                </div>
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
      <p className="golf__hint">
        {mode === "menu"
          ? "Pick a course, or build your own."
          : "Drag back from the ball and let go to putt. Or aim with ← →, set the strength with ↑ ↓ and press Space. C shows the scorecard, Esc goes back."}
      </p>
    </div>
  );
}
