import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { addToTally, countPlay, myBest, myGameValue, saveGameValue, submitScore } from "../../services/actions";
import { useCurrentProfile } from "../../services/appStore";
import { playSound } from "../../services/sound";
import { useAnimationLoop, useEscape, useKeys, useLookAway, useSkin } from "../shared";
import { CARS, type CarDef } from "./cars";
import {
  JUMP_COOLDOWN,
  STEP,
  coinsFor,
  computerDrive,
  newBrain,
  newWorld,
  randomRivals,
  stepWorld,
  type Brain,
  type DriveInput,
  type World,
} from "./engine";
import { GarageScene, SurvivalScene, type Label, type LookId } from "./scene";
import "./survival.css";

/**
 * The Survival Race screen: a garage to pick (and buy) a car, then a round
 * on the crumbling hexagon arena against seven computer cars. The 3D
 * drawing is in scene.ts and the rules in engine.ts.
 */

type Phase = "garage" | "countdown" | "racing" | "out" | "results";

const RIVALS = 7;
const COUNTDOWN = 3;
const STARTING_COINS = 0;

interface Result {
  place: number;
  knockouts: number;
  coins: number;
  won: boolean;
  pickedUp: number;
}

function ownedMask(): number {
  return (myGameValue("survival", "owned") ?? 1) | 1;
}

function ordinal(place: number): string {
  const suffix = place === 1 ? "st" : place === 2 ? "nd" : place === 3 ? "rd" : "th";
  return `${place}${suffix}`;
}

export function SurvivalGame() {
  const skin = useSkin("survival") as LookId;
  const profile = useCurrentProfile();
  const [phase, setPhase] = useState<Phase>("garage");
  const [coins, setCoins] = useState(() => myGameValue("survival", "coins") ?? STARTING_COINS);
  const [owned, setOwned] = useState(ownedMask);
  const [chosen, setChosen] = useState(() => Math.min(CARS.length - 1, myGameValue("survival", "car") ?? 0));
  const [browsing, setBrowsing] = useState(chosen);
  const [count, setCount] = useState(COUNTDOWN);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState({ left: RIVALS + 1, knockouts: 0, coins: 0, ready: true });
  const jumpFill = useRef<HTMLSpanElement | null>(null);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);
  const bannerPlan = useRef<Array<{ at: number; text: string }>>([]);
  const labelLayer = useRef<HTMLDivElement | null>(null);
  const labelNodes = useRef(new Map<number, HTMLElement>());

  const canvas = useRef<HTMLCanvasElement | null>(null);
  const garageCanvas = useRef<HTMLCanvasElement | null>(null);
  const scene = useRef<SurvivalScene | null>(null);
  const garage = useRef<GarageScene | null>(null);
  const world = useRef<World | null>(null);
  const brains = useRef<Brain[]>([]);
  const held = useRef({ left: false, right: false, jump: false });
  const spare = useRef(0);
  const countClock = useRef(0);
  const fastForward = useRef(false);

  // ---------- The 3D views ----------

  const arena = phase !== "garage";
  const resultTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(resultTimer.current), []);

  // The arena view lives while a round is on screen, and is rebuilt if the look changes.
  useEffect(() => {
    if (!arena || !canvas.current) return;
    const element = canvas.current;
    const view = new SurvivalScene(element, skin === "night" ? "night" : "sunny");
    scene.current = view;
    if (world.current) view.setWorld(world.current);
    const fit = () => view.resize(element.clientWidth, element.clientHeight);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
      view.dispose();
      scene.current = null;
    };
  }, [arena, skin]);

  useEffect(() => {
    if (phase !== "garage" || !garageCanvas.current) return;
    const view = new GarageScene(garageCanvas.current, skin === "night" ? "night" : "sunny");
    garage.current = view;
    const element = garageCanvas.current;
    const fit = () => view.resize(element.clientWidth, element.clientHeight);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      observer.disconnect();
      view.dispose();
      garage.current = null;
    };
  }, [phase, skin]);

  useEffect(() => {
    const car = CARS[browsing];
    garage.current?.show(car.style, car.paint, car.trim);
  }, [browsing, phase, skin]);

  // ---------- Starting and finishing ----------

  const startRound = useCallback(() => {
    const car: CarDef = CARS[chosen];
    const next = newWorld(car, randomRivals(RIVALS), Math.random, profile?.name ?? "You");
    world.current = next;
    scene.current?.setWorld(next);
    window.clearTimeout(resultTimer.current);
    resultTimer.current = 0;
    brains.current = next.cars.map(() => newBrain());
    held.current = { left: false, right: false, jump: false };
    spare.current = 0;
    countClock.current = 0;
    fastForward.current = false;
    bannerPlan.current = [];
    setBanner(null);
    for (const tag of labelNodes.current.values()) tag.remove();
    labelNodes.current.clear();
    setCount(COUNTDOWN);
    setResult(null);
    setPaused(false);
    setHud({ left: next.cars.length, knockouts: 0, coins: 0, ready: true });
    setPhase("countdown");
    countPlay("survival");
    playSound("tap");
  }, [chosen, profile?.name]);

  const finish = useCallback(() => {
    const current = world.current;
    if (!current) return;
    const me = current.cars[0];
    const place = me.place ?? current.cars.length;
    const won = current.winner === me.id;
    // Coins picked up on the arena count too.
    const earned = coinsFor(place, me.knockouts) + me.coins;
    const total = (myGameValue("survival", "coins") ?? STARTING_COINS) + earned;
    saveGameValue("survival", "coins", total);
    setCoins(total);
    if (won) addToTally("survival", "crowns");
    if (me.knockouts > 0) submitScore("survival", "knockouts", me.knockouts);
    setResult({ place, knockouts: me.knockouts, coins: earned, won, pickedUp: me.coins });
    setPhase("results");
    fastForward.current = false;
    playSound(won ? "win" : "draw");
  }, []);

  // ---------- The game loop ----------

  useAnimationLoop((elapsed) => {
    if (phase === "garage") {
      if (garage.current) {
        garage.current.render(elapsed / 1000);
        // Tell the Mac launch test the 3D preview has drawn.
        if (garageCanvas.current && garageCanvas.current.dataset.drawn !== "yes") garageCanvas.current.dataset.drawn = "yes";
      }
      return;
    }
    const current = world.current;
    const view = scene.current;
    if (!current || !view) return;
    const me = current.cars[0];
    if (canvas.current && canvas.current.dataset.drawn !== "yes") canvas.current.dataset.drawn = "yes";

    if (phase === "countdown") {
      if (!paused) countClock.current += elapsed / 1000;
      const left = COUNTDOWN - Math.floor(countClock.current);
      if (left !== count) {
        setCount(left);
        playSound(left > 0 ? "tap" : "levelUp");
      }
      if (left <= 0) {
        setPhase("racing");
        showBanner("Collect coins!");
        bannerPlan.current = [
          { at: 7, text: "Press Space twice to fly!" },
          { at: 16, text: "Jump over the pits!" },
        ];
      }
      view.update(current, elapsed / 1000, me);
      drawLabels(view.labels(current, me));
      return;
    }

    let dt = elapsed / 1000;
    if (paused && phase === "racing") dt = 0;
    spare.current += dt * (fastForward.current ? 8 : 1);
    let steps = 0;
    const limit = fastForward.current ? 80 : 6;
    while (spare.current >= STEP && steps < limit && current.winner === null) {
      const inputs = new Map<number, DriveInput>();
      const keys = held.current;
      inputs.set(0, { steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), jump: keys.jump });
      for (const car of current.cars) if (!car.isPlayer) inputs.set(car.id, computerDrive(current, car, brains.current[car.id]));
      stepWorld(current, inputs);
      handleEvents(current);
      spare.current -= STEP;
      steps += 1;
    }
    if (steps === limit) spare.current = 0;

    const standing = current.cars.filter((car) => car.alive && !car.falling).length;
    // Only re-draw the page when a number changes; the jump bar is moved directly every frame.
    const ready = me.jumpCooldown === 0;
    if (standing !== hud.left || me.knockouts !== hud.knockouts || me.coins !== hud.coins || ready !== hud.ready) {
      setHud({ left: standing, knockouts: me.knockouts, coins: me.coins, ready });
    }
    if (jumpFill.current) jumpFill.current.style.transform = `scaleX(${(1 - me.jumpCooldown / JUMP_COOLDOWN).toFixed(3)})`;
    if (phase === "racing" && me.falling) setPhase("out");
    if (current.winner !== null && (phase === "racing" || phase === "out") && !resultTimer.current) {
      resultTimer.current = window.setTimeout(() => {
        resultTimer.current = 0;
        finish();
      }, fastForward.current ? 300 : 2200);
    }
    const followed = me.alive && !me.falling ? me : me.falling && me.y > -12 ? me : null;
    view.update(current, dt, followed);
    drawLabels(phase === "results" ? [] : view.labels(current, me.alive && !me.falling ? me : null));
    const next = bannerPlan.current[0];
    if (next && current.time >= next.at && phase === "racing") {
      bannerPlan.current.shift();
      showBanner(next.text);
    }
  });

  /** Moves the rivals' name tags and edge arrows without re-rendering the page. */
  function drawLabels(labels: Label[]) {
    const layer = labelLayer.current;
    if (!layer) return;
    const seen = new Set<number>();
    for (const label of labels) {
      seen.add(label.id);
      let tag = labelNodes.current.get(label.id);
      if (!tag) {
        tag = document.createElement("div");
        tag.className = "sr__tag";
        tag.innerHTML = `<span class="sr__tag-name"></span><span class="sr__tag-arrow"></span>`;
        layer.appendChild(tag);
        labelNodes.current.set(label.id, tag);
      }
      tag.style.setProperty("--tag", label.paint);
      (tag.firstChild as HTMLElement).textContent = label.name;
      if (label.onScreen) {
        // Names shrink with distance, and far-away cars show just a small tag.
        const scale = Math.max(0.55, Math.min(1, 26 / Math.max(1, label.distance)));
        tag.dataset.mode = "name";
        tag.style.transform = `translate(${label.x * layer.clientWidth}px, ${label.y * layer.clientHeight}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      } else {
        // Pin an arrow to the edge of the view, pointing at the car.
        const w = layer.clientWidth;
        const h = layer.clientHeight;
        const cx = w / 2;
        const cy = h / 2;
        const dx = Math.cos(label.angle);
        const dy = Math.sin(label.angle);
        const reach = Math.min((w / 2 - 26) / Math.max(0.001, Math.abs(dx)), (h / 2 - 26) / Math.max(0.001, Math.abs(dy)));
        tag.dataset.mode = "arrow";
        tag.style.transform = `translate(${cx + dx * reach}px, ${cy + dy * reach}px) translate(-50%, -50%) rotate(${label.angle}rad)`;
      }
    }
    for (const [id, tag] of labelNodes.current) {
      if (!seen.has(id)) {
        tag.remove();
        labelNodes.current.delete(id);
      }
    }
  }

  function showBanner(text: string) {
    const id = Date.now() + Math.random();
    setBanner({ id, text });
    window.setTimeout(() => setBanner((current) => (current?.id === id ? null : current)), 2400);
  }
  function handleEvents(current: World) {
    for (const event of current.events) {
      if (event.kind === "ram" && (event.a === 0 || event.b === 0)) playSound("crash");
      else if (event.kind === "ram") playSound("drop");
      if (event.kind === "jump" && event.car === 0) playSound("jump");
      if (event.kind === "glide" && event.car === 0) playSound("power");
      if (event.kind === "coin" && event.car === 0) playSound("eat");
      if (event.kind === "shrink") showBanner("Arena is shrinking!");
      if (event.kind === "fall") {
        if (event.car === 0) {
          playSound("boom");
        } else if (event.by === 0) {
          playSound("claim");
          showToast(`Knockout! ${current.cars[event.car].name} is out`);
        } else {
          playSound("flag");
        }
      }
    }
  }

  function showToast(text: string) {
    const id = Date.now() + Math.random();
    setToast({ id, text });
    window.setTimeout(() => setToast((current) => (current?.id === id ? null : current)), 1800);
  }

  // ---------- Controls ----------

  const pause = useCallback(() => {
    if (phase === "racing" || phase === "countdown") setPaused(true);
  }, [phase]);
  useLookAway(pause);
  useEscape(
    useCallback(() => {
      if ((phase === "racing" || phase === "countdown") && !paused) {
        setPaused(true);
        return true;
      }
      return false;
    }, [phase, paused]),
  );

  const setKey = (key: string, down: boolean): boolean => {
    const keys = held.current;
    if (key === "ArrowLeft" || key === "a" || key === "A") keys.left = down;
    else if (key === "ArrowRight" || key === "d" || key === "D") keys.right = down;
    else if (key === " " || key === "ArrowUp" || key === "w" || key === "W") keys.jump = down;
    else return false;
    return true;
  };

  useKeys(
    (event) => {
      if (phase === "racing" || phase === "countdown") {
        if (setKey(event.key, true)) {
          event.preventDefault();
          if (paused && event.key === " ") setPaused(false);
          return;
        }
        if (event.key === "p" || event.key === "P") setPaused((value) => !value);
        return;
      }
      if (event.repeat) return;
      if (phase === "garage") {
        if (event.key === "ArrowLeft") setBrowsing((index) => (index + CARS.length - 1) % CARS.length);
        if (event.key === "ArrowRight") setBrowsing((index) => (index + 1) % CARS.length);
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (owned & (1 << browsing)) {
            choose(browsing);
            startRound();
          }
        }
      } else if (phase === "results" && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        startRound();
      } else if (phase === "out" && event.key === "Enter") {
        fastForward.current = true;
      }
    },
    (event) => {
      setKey(event.key, false);
    },
  );

  // ---------- The garage ----------

  function choose(index: number) {
    setChosen(index);
    saveGameValue("survival", "car", index);
  }

  function buy(index: number) {
    const car = CARS[index];
    if (coins < car.price || owned & (1 << index)) return;
    const mask = owned | (1 << index);
    const left = coins - car.price;
    saveGameValue("survival", "owned", mask);
    saveGameValue("survival", "coins", left);
    setOwned(mask);
    setCoins(left);
    choose(index);
    playSound("chip");
  }

  const crowns = myBest("survival", "crowns") ?? 0;

  if (phase === "garage") {
    const car = CARS[browsing];
    const isOwned = (owned & (1 << browsing)) !== 0;
    const stat = (value: number, low: number, high: number) => Math.round(((value - low) / (high - low)) * 100);
    return (
      <div className="sr sr--garage">
        <div className="sr-garage">
          <div className="sr-garage__stage">
            <canvas ref={garageCanvas} className="sr-garage__canvas" data-drawn="no" />
            <button type="button" className="sr-garage__arrow sr-garage__arrow--left" aria-label="Previous car" onClick={() => setBrowsing((browsing + CARS.length - 1) % CARS.length)}>
              ‹
            </button>
            <button type="button" className="sr-garage__arrow sr-garage__arrow--right" aria-label="Next car" onClick={() => setBrowsing((browsing + 1) % CARS.length)}>
              ›
            </button>
          </div>
          <div className="sr-garage__panel">
            <div className="sr-garage__wallet">
              <span className="sr-coin" aria-hidden="true" />
              <strong data-stat="coins">{coins.toLocaleString("en-US")}</strong>
              <span className="sr-garage__crowns">👑 {crowns}</span>
            </div>
            <h2 className="sr-garage__name">{car.name}</h2>
            <dl className="sr-garage__stats">
              {[
                ["Speed", stat(car.speed, 8, 11.2)],
                ["Handling", stat(car.turn, 2, 3.3)],
                ["Weight", stat(car.mass, 0.7, 2)],
              ].map(([label, value]) => (
                <div key={label as string} className="sr-garage__stat">
                  <dt>{label}</dt>
                  <dd>
                    <span style={{ width: `${Math.max(8, value as number)}%` }} />
                  </dd>
                </div>
              ))}
            </dl>
            <div className="sr-garage__actions">
              {isOwned ? (
                <button
                  type="button"
                  className="gbtn gbtn--primary sr-garage__go"
                  onClick={() => {
                    choose(browsing);
                    startRound();
                  }}
                >
                  Race <kbd>Space</kbd>
                </button>
              ) : (
                <button type="button" className="gbtn gbtn--primary sr-garage__go" disabled={coins < car.price} onClick={() => buy(browsing)}>
                  Buy for <span className="sr-coin sr-coin--small" aria-hidden="true" /> {car.price.toLocaleString("en-US")}
                </button>
              )}
            </div>
            <div className="sr-garage__strip" role="list">
              {CARS.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className={`sr-garage__chip${index === browsing ? " sr-garage__chip--on" : ""}${owned & (1 << index) ? "" : " sr-garage__chip--locked"}`}
                  style={{ "--chip": item.paint } as CSSProperties}
                  onClick={() => setBrowsing(index)}
                  aria-label={item.name}
                  title={item.name}
                >
                  {owned & (1 << index) ? (index === chosen ? "✓" : "") : "🔒"}
                </button>
              ))}
            </div>
            <p className="sr-garage__help">
              Steer with ← → or A D. Jump with Space. Tiles drop away behind every car, so keep moving, ram the others off and be the last one
              standing.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="sr" data-phase={phase}>
      <canvas ref={canvas} className="sr__canvas" data-drawn="no" />
      <div className="sr__labels" ref={labelLayer} aria-hidden="true" />
      {banner && (
        <div className="sr__banner-top" key={banner.id}>
          {banner.text}
        </div>
      )}
      <div className="sr__hud">
        <div className="sr__pill" data-stat="left">
          <span className="sr__pill-icon">🚗</span> {hud.left} left
        </div>
        <div className="sr__pill">
          <span className="sr__pill-icon">💥</span> {hud.knockouts} {hud.knockouts === 1 ? "knockout" : "knockouts"}
        </div>
        <div className="sr__pill sr__pill--coins">
          <span className="sr-coin sr-coin--small" aria-hidden="true" /> {(coins + (phase === "results" ? 0 : hud.coins)).toLocaleString("en-US")}
        </div>
      </div>
      {(phase === "racing" || phase === "countdown") && (
        <div className="sr__jump" data-ready={hud.ready || undefined}>
          <span className="sr__jump-fill" ref={jumpFill} />
          <span className="sr__jump-label">{hud.ready ? "Jump ready · Space" : "Jump charging"}</span>
        </div>
      )}
      {phase === "countdown" && !paused && (
        <div className="sr__count" key={count}>
          {count > 0 ? count : "GO!"}
        </div>
      )}
      {toast && (
        <div className="sr__toast" key={toast.id}>
          {toast.text}
        </div>
      )}
      {(phase === "racing" || phase === "countdown") && paused && (
        <div className="sr__banner">
          <strong>Paused</strong>
          <span>Press Space or P to carry on</span>
        </div>
      )}
      {phase === "out" && world.current && (
        <div className="sr__banner sr__banner--out">
          <strong>You're out! {world.current.cars[0].place ? `${ordinal(world.current.cars[0].place)} place` : ""}</strong>
          <span>Watching the rest of the round.</span>
          <button type="button" className="gbtn gbtn--primary" onClick={() => (fastForward.current = true)}>
            Skip to the end <kbd>Enter</kbd>
          </button>
        </div>
      )}
      {phase === "results" && result && (
        <div className="sr__results">
          <div className="sr__results-panel">
            <p className="sr__results-place">{result.won ? "👑" : ordinal(result.place)}</p>
            <h2 className="sr__results-title">{result.won ? "Arena King!" : result.place <= 3 ? "So close!" : "Knocked out"}</h2>
            <dl className="sr__results-stats">
              <div>
                <dt>Place</dt>
                <dd>{ordinal(result.place)}</dd>
              </div>
              <div>
                <dt>Knockouts</dt>
                <dd>{result.knockouts}</dd>
              </div>
              <div>
                <dt>Coins</dt>
                <dd>+{result.coins}</dd>
              </div>
            </dl>
            <div className="sr__results-actions">
              <button type="button" className="gbtn gbtn--primary" onClick={startRound}>
                Race again <kbd>Space</kbd>
              </button>
              <button type="button" className="gbtn" onClick={() => setPhase("garage")}>
                Garage
              </button>
            </div>
          </div>
        </div>
      )}
      <p className="sr__hint">← → steer · Space jump · Space again to fly · Esc pause</p>
    </div>
  );
}
