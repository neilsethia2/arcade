import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Segmented } from "../../components/Segmented";
import { countPlay } from "../../services/actions";
import { seededRandom, useNearbyState } from "../../services/nearby";
import { playSound } from "../../services/sound";
import { NearbyBar, NearbyLobby, useLockstep } from "../nearby";
import { useAnimationLoop, useKeys } from "../shared";
import { ADVENTURE, HOLES, newRound, nextHole, shoot, step, totals, type GolfState } from "./engine";
import { GolfScene, type GolfLook } from "./scene";

/**
 * Mini Golf with two to four players, each on their own Mac, taking turns
 * on each hole: the first player putts until the ball drops, then the next.
 * Every Mac watches each shot roll (they all work it out from the same
 * starting point in small fixed steps), and when the ball stops, the
 * player's Mac sends where it came to rest so every Mac agrees exactly.
 */

type Move =
  | { type: "shot"; angle: number; power: number; time: number; x: number; y: number }
  | { type: "rest"; x: number; y: number; strokes: number; sunk: boolean; card: number | null }
  | { type: "again" };

const SLICE = 1 / 240;
const COURSES = [
  { value: "classic", label: "Classic" },
  { value: "adventure", label: "Adventure" },
];

const NAMES: Record<number, string> = { [-3]: "Albatross", [-2]: "Eagle", [-1]: "Birdie", 0: "Par", 1: "Bogey", 2: "Double bogey", 3: "Triple bogey" };
const scoreName = (strokes: number, par: number) => (strokes === 1 ? "Hole in one!" : (NAMES[strokes - par] ?? `${strokes - par > 0 ? "+" : ""}${strokes - par}`));

export function NearbyGolf({ look }: { look: GolfLook }) {
  const link = useNearbyState();
  const online = link.phase === "playing" && link.game === "golf";
  const [choice, setChoice] = useState("classic");
  const rounds = useRef<GolfState[]>([]);
  const [turn, setTurn] = useState(0);
  const [over, setOver] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [card, setCard] = useState(false);
  const [, redraw] = useState(0);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<GolfScene | null>(null);
  const aim = useRef({ angle: 0, power: 0.4 });
  const dragging = useRef(false);
  const keys = useRef({ left: false, right: false, up: false, down: false });
  const spare = useRef(0);
  /** Set on the shooter's Mac while its shot rolls, so it knows to report where the ball stopped. */
  const reporting = useRef(false);
  const seats = [...link.seats].sort((a, b) => a.seat - b.seat);
  const me = link.mySeat;
  const round = rounds.current[turn];
  const myTurn = online && !over && seats[turn]?.seat === me;

  useEffect(() => {
    if (!online) return;
    const random = seededRandom(link.seed);
    const holes = link.options.course === "adventure" ? ADVENTURE : HOLES;
    rounds.current = seats.map(() => newRound(random, holes));
    // Everyone plays with the windmills in the same place.
    const time = rounds.current[0].time;
    rounds.current.forEach((r) => (r.time = time));
    setTurn(0);
    setOver(false);
    setCard(false);
    setBanner(null);
    countPlay("golf");
    redraw((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, link.seed]);

  // The 3D course.
  useEffect(() => {
    if (!online || !canvas.current) return undefined;
    const element = canvas.current;
    const view = new GolfScene(element, look);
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
  }, [online, look]);

  const holeIndex = round?.hole ?? 0;
  useEffect(() => {
    if (!round) return;
    scene.current?.setHole(round.course[round.hole]);
    const hole = round.course[round.hole];
    aim.current.angle = Math.atan2(hole.cup.y - round.ball.y, hole.cup.x - round.ball.x);
  }, [round, holeIndex, turn]);

  /** After a player holes out: the next player on this hole, or everyone on to the next hole. */
  const advance = useCallback(() => {
    const all = rounds.current;
    const next = all.findIndex((r) => !r.sunk);
    if (next >= 0) {
      setTurn(next);
      return;
    }
    // Everyone has holed out: all move to the next hole together.
    const more = all.map((r) => nextHole(r)).every(Boolean);
    if (!more) {
      setOver(true);
      setCard(true);
      playSound("levelUp");
      return;
    }
    setTurn(0);
  }, []);

  const act = useLockstep<Move>(online, (move, seat) => {
    const all = rounds.current;
    const current = all[turn];
    if (move.type === "again") {
      if (seat !== 0) return;
      const random = seededRandom(link.seed + all[0].card.length + 1);
      const holes = all[0].course;
      rounds.current = all.map(() => newRound(random, holes));
      const time = rounds.current[0].time;
      rounds.current.forEach((r) => (r.time = time));
      setTurn(0);
      setOver(false);
      setCard(false);
      redraw((n) => n + 1);
      return;
    }
    if (!current || seats[turn]?.seat !== seat) return;
    if (move.type === "shot") {
      if (current.moving || current.sunk) return;
      // Start every Mac's copy of the shot from exactly the same place and moment.
      current.ball.x = move.x;
      current.ball.y = move.y;
      current.time = move.time;
      spare.current = 0;
      shoot(current, move.angle, move.power);
      if (seat === me) reporting.current = true;
      playSound("pongPaddle");
    } else {
      // Where the shooter's ball came to rest: everyone takes this as the truth.
      current.ball.x = move.x;
      current.ball.y = move.y;
      current.ball.vx = 0;
      current.ball.vy = 0;
      current.moving = false;
      current.strokes = move.strokes;
      current.sunk = move.sunk;
      current.safe = { x: move.x, y: move.y };
      if (move.card !== null) current.card[current.hole] = move.card;
      if (move.sunk) {
        const par = current.course[current.hole].par;
        const picked = move.strokes >= 8 && move.card === 8;
        setBanner(`${seats[turn]?.name ?? ""}: ${picked ? "picked up after 8" : scoreName(move.strokes, par)}`);
        window.setTimeout(() => setBanner(null), 1800);
        advance();
      }
    }
    redraw((n) => n + 1);
  });

  const take = () => {
    if (!myTurn || !round || round.moving || round.sunk) return;
    act({ type: "shot", angle: aim.current.angle, power: aim.current.power, time: round.time, x: round.ball.x, y: round.ball.y });
  };

  useKeys(
    (event) => {
      if (!online) return;
      const key = event.key;
      if (key === "ArrowLeft") keys.current.left = true;
      else if (key === "ArrowRight") keys.current.right = true;
      else if (key === "ArrowUp") keys.current.up = true;
      else if (key === "ArrowDown") keys.current.down = true;
      if (event.repeat) return;
      if (key === " " || key === "Enter") {
        if (over && link.isHost) act({ type: "again" });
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

  useAnimationLoop((elapsed) => {
    const view = scene.current;
    if (!view || !round) return;
    const dt = Math.min(0.05, elapsed / 1000);
    if (myTurn) {
      const k = keys.current;
      if (k.left) aim.current.angle += dt * 1.6;
      if (k.right) aim.current.angle -= dt * 1.6;
      if (k.up) aim.current.power = Math.min(1, aim.current.power + dt * 0.6);
      if (k.down) aim.current.power = Math.max(0.02, aim.current.power - dt * 0.6);
    }
    if (round.moving) {
      // Fixed small steps, so every Mac rolls the ball the same way.
      spare.current += dt;
      while (spare.current >= SLICE && round.moving) {
        spare.current -= SLICE;
        for (const event of step(round, SLICE)) {
          if (event.kind === "wall") playSound("pongWall");
          else if (event.kind === "bumper") playSound("pbBumper");
          else if (event.kind === "tunnel") playSound("pbHole");
          else if (event.kind === "water") {
            playSound("drop");
            setBanner("Splash! One stroke penalty");
            window.setTimeout(() => setBanner(null), 1600);
          } else if (event.kind === "lip") playSound("pbRubber");
          else if (event.kind === "sunk") playSound(event.strokes <= event.par ? "bigClear" : "clear");
        }
      }
      if (!round.moving && reporting.current) {
        // This Mac hit the shot: tell everyone where it ended up.
        reporting.current = false;
        act({ type: "rest", x: round.ball.x, y: round.ball.y, strokes: round.strokes, sunk: round.sunk, card: round.card[round.hole] ?? null });
      }
    } else {
      // Between shots the windmills keep turning.
      for (const r of rounds.current) r.time += dt;
    }
    view.render(round, dt, myTurn && !round.moving && !round.sunk ? aim.current : null);
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";
  });

  if (!online)
    return (
      <NearbyLobby
        game="golf"
        max={4}
        settings={<Segmented label="Course" value={choice} options={COURSES} onChange={setChoice} />}
        options={() => ({ course: choice })}
      />
    );

  const holes = round?.course ?? HOLES;
  const hole = holes[holeIndex];
  const standings = seats.map((s, i) => ({ name: s.name, seat: s.seat, total: rounds.current[i] ? totals(rounds.current[i]) : { strokes: 0, par: 0, diff: 0 } }));
  const best = Math.min(...standings.map((s) => s.total.strokes));

  return (
    <>
      <NearbyBar state={link} />
      <div className="golf">
        <div
          className="golf__frame"
          onPointerDown={(event) => {
            if (!myTurn || !round || round.moving || round.sunk) return;
            dragging.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!dragging.current || !round) return;
            const point = toCourse(event);
            if (!point) return;
            const dx = round.ball.x - point.x;
            const dy = round.ball.y - point.y;
            aim.current.angle = Math.atan2(dy, dx);
            aim.current.power = Math.min(1, Math.hypot(dx, dy) / 6);
          }}
          onPointerUp={() => {
            if (!dragging.current) return;
            dragging.current = false;
            if (aim.current.power > 0.03) take();
          }}
        >
          <canvas ref={canvas} className="golf__canvas" data-drawn="no" aria-label="Mini Golf" />
          {hole && (
            <>
              <div className="golf__hud">
                <span className="golf__hole">Hole {holeIndex + 1}</span>
                <span className="golf__name">{hole.name}</span>
                <span className="golf__par">Par {hole.par}</span>
              </div>
              <div className="golf__strokes">
                <span>{myTurn ? "Your shot" : `${seats[turn]?.name ?? ""}'s shot`}</span>
                <b>{round?.strokes ?? 0}</b>
              </div>
            </>
          )}
          {banner && <p className="golf__banner">{banner}</p>}
          {card && (
            <div className="golf__card" onPointerDown={(event) => event.stopPropagation()}>
              <p className="golf__card-title">{over ? (standings.filter((s) => s.total.strokes === best).length > 1 ? "A tie!" : `${standings.find((s) => s.total.strokes === best)?.name} wins!`) : "Scorecard"}</p>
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
                    {seats.map((s, i) => (
                      <tr key={s.seat}>
                        <td>{s.seat === me ? `${s.name} (you)` : s.name}</td>
                        {holes.map((h, j) => {
                          const value = rounds.current[i]?.card[j];
                          return (
                            <td key={j} className={value === undefined ? "" : value < h.par ? "golf__under" : value > h.par ? "golf__over" : ""}>
                              {value ?? ""}
                            </td>
                          );
                        })}
                        <td>{standings[i].total.strokes || ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {over ? (
                link.isHost ? (
                  <button type="button" className="gbtn gbtn--primary" onClick={() => act({ type: "again" })}>
                    Play again <kbd>Space</kbd>
                  </button>
                ) : (
                  <p className="golf__note">Waiting for the host to start another round.</p>
                )
              ) : (
                <button type="button" className="gbtn" onClick={() => setCard(false)}>
                  Back <kbd>C</kbd>
                </button>
              )}
            </div>
          )}
        </div>
        <p className="golf__hint">
          {myTurn ? "Your turn: drag back from the ball and let go, or aim with ← →, set the strength with ↑ ↓ and press Space." : `Watching ${seats[turn]?.name ?? "the next player"} putt.`} C shows the scorecard.
        </p>
      </div>
    </>
  );
}
